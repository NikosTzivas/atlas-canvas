/**
 * Mac side of sync: publishes the open canvas to the hub in the main process, applies what tablets
 * send, and hands over images one at a time (scaled down, read from disk when the canvas is lazy).
 */
import { CaptureUpdateAction, reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { getLazyFile, readLazyBase64 } from "@excalidraw/element";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { activeProject, listProjects, loadWorkspaces, requestOpenProject } from "../workspace";

const TICK_MS = 150;

const fileData = async (api: ExcalidrawImperativeAPI, id: string): Promise<SyncFile | null> => {
  const file = (api.getFiles() as any)[id];
  if (!file) {
    return null;
  }
  let dataURL: string = file.dataURL;
  let mimeType: string = file.mimeType;
  if (!dataURL) {
    const base64 = await readLazyBase64(id as any);
    if (!base64) {
      return null;
    }
    mimeType = getLazyFile(id as any)?.mimeType || mimeType;
    dataURL = `data:${mimeType};base64,${base64}`;
  }
  return { id, mimeType, dataURL, created: file.created || Date.now() };
};

/** smaller copy for the tablet; cropped images keep their size, the crop is in source pixels */
const shrink = async (api: ExcalidrawImperativeAPI, file: SyncFile, max: number): Promise<SyncFile> => {
  const cropped = api
    .getSceneElements()
    .some((el: any) => el.type === "image" && el.fileId === file.id && el.crop);
  if (!max || cropped || file.mimeType === "image/svg+xml" || file.mimeType === "image/gif") {
    return file;
  }
  // decoding and encoding happen off the main thread, so the Mac does not stutter while the
  // tablet loads hundreds of images
  const blob = await (await fetch(file.dataURL)).blob();
  const full = await createImageBitmap(blob);
  const k = max / Math.max(full.width, full.height);
  if (k >= 1) {
    full.close();
    return file;
  }
  const canvas = new OffscreenCanvas(Math.round(full.width * k), Math.round(full.height * k));
  canvas.getContext("2d")!.drawImage(full, 0, 0, canvas.width, canvas.height);
  full.close();
  const small = await canvas.convertToBlob({ type: "image/webp", quality: 0.8 });
  const dataURL = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(small);
  });
  return { ...file, mimeType: "image/webp", dataURL };
};

/** every canvas in the folders of the Projects panel */
const listCanvases = async (): Promise<SyncProject[]> => {
  const out: SyncProject[] = [];
  const dirs = await loadWorkspaces();
  for (let i = 0; i < dirs.length; i++) {
    for (const p of await listProjects(dirs[i], i)) {
      out.push({
        key: p.key,
        name: p.name,
        folder: p.subPath ? `${dirs[i].name}/${p.subPath}` : dirs[i].name,
        size: p.size,
        lastModified: p.lastModified,
      });
    }
  }
  return out;
};

/** one copy per canvas and session, before a tablet can change anything */
const backupOnce = new Set<string>();
const backupCanvas = async () => {
  const { key, name, parent } = activeProject;
  if (!key || !name || !parent || backupOnce.has(key)) {
    return;
  }
  const file = await (await parent.getFileHandle(name)).getFile();
  const dir = await parent.getDirectoryHandle(".sync-backup", { create: true });
  const today = `${new Date().toISOString().slice(0, 10)} ${name}`;
  // one per day, never overwritten: a bad day cannot replace a good copy
  const exists = await dir.getFileHandle(today).then(
    () => true,
    () => false,
  );
  if (!exists) {
    const out = await (await dir.getFileHandle(today, { create: true })).createWritable();
    await out.write(file);
    await out.close();
  }
  backupOnce.add(key);
};

export const startSyncHost = (api: ExcalidrawImperativeAPI) => {
  const bridge = window.atlas!.sync;
  let canvasId: string | null = null;
  let sent = new Map<string, number>();
  let busy = false;
  let enabled = false;
  let checked = 0;

  const openCanvas = () => {
    const handle = api.getAppState().fileHandle;
    // while another canvas is loading the file handle does not match: share nothing
    return handle && handle === activeProject.handle ? activeProject.key : null;
  };

  const tick = async () => {
    if (busy) {
      return;
    }
    busy = true;
    try {
      if (Date.now() - checked > 1000) {
        checked = Date.now();
        enabled = (await bridge.status()).enabled;
      }
      const id = enabled ? openCanvas() : null;
      if (!id) {
        if (canvasId) {
          canvasId = null;
          await bridge.unpublish();
        }
        return;
      }
      if (id !== canvasId) {
        await backupCanvas(); // throws -> this canvas is not shared
        sent = new Map();
      }
      // read the scene and the id together, after every await above
      if (openCanvas() !== id) {
        return;
      }
      const changed = api
        .getSceneElementsIncludingDeleted()
        .filter((el) => sent.get(el.id) !== el.version);
      if (id !== canvasId || changed.length) {
        await bridge.publish({ canvasId: id, name: activeProject.name || "", elements: changed, reset: id !== canvasId });
        for (const el of changed) {
          sent.set(el.id, el.version);
        }
        canvasId = id;
      }
    } catch (error) {
      console.warn("sync host:", error);
    } finally {
      busy = false;
    }
  };

  const offRemote = bridge.onRemote((msg) => {
    if (msg.canvasId !== openCanvas() || msg.canvasId !== canvasId) {
      return;
    }
    if (msg.file) {
      if (!(api.getFiles() as any)[msg.file.id]) {
        api.addFiles([msg.file as any]);
      }
      return;
    }
    const local = api.getSceneElementsIncludingDeleted();
    const remote = restoreElements(msg.elements as any, null);
    const merged = reconcileElements(local, remote as any, api.getAppState());
    api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
  });

  const offNeed = bridge.onNeedFile(async ({ reqId, id, max, list, open }) => {
    if (open) {
      requestOpenProject(open);
      api.toggleSidebar({ name: "default", tab: "projects", force: true });
      return;
    }
    let out: SyncFile | SyncProject[] | null = null;
    try {
      if (list) {
        out = await listCanvases();
      } else {
        const file = await fileData(api, id);
        out = file && (await shrink(api, file, max));
      }
    } catch (error) {
      console.warn("sync file:", error);
    }
    await bridge.fileReply(reqId, out);
  });

  const timer = window.setInterval(tick, TICK_MS);
  return () => {
    window.clearInterval(timer);
    offRemote();
    offNeed();
  };
};
