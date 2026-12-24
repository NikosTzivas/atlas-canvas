/**
 * "Workspace" = one or more folders on disk that hold your .excalidraw canvases.
 * The folder handles are kept in IndexedDB, so they survive restarts (the browser
 * only asks to re-confirm access once per session). Every folder is scanned
 * (a few levels deep) and all .excalidraw files found are listed.
 */
import { createStore, del, get, set } from "idb-keyval";

import { desktopFs, fileMeta, scanDesktopRoot } from "./desktopFs";

const store = createStore("atlas-workspace-db", "atlas-workspace-store");
const DIRS_KEY = "workspaceDirs";
const OLD_DIR_KEY = "workspaceDir"; // v1: a single folder

const MAX_DEPTH = 4;
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "__pycache__"]);

export type ProjectEntry = {
  /** unique: "<root index>/<path>" */
  key: string;
  name: string;
  /** folders between the root and the file, e.g. "uni/maths" ("" = directly in the root) */
  subPath: string;
  size: number;
  lastModified: number;
  handle: FileSystemFileHandle;
  /** folder that contains the file (journal files live here) */
  parent: FileSystemDirectoryHandle;
};

export type WorkspacePermission = "granted" | "prompt" | "denied";

export const isWorkspaceSupported = () =>
  typeof window !== "undefined" && (!!window.atlas?.fs || "showDirectoryPicker" in window);

export const loadWorkspaces = async (): Promise<FileSystemDirectoryHandle[]> => {
  const desktop = desktopFs();
  if (desktop) {
    return (await desktop.roots()) as unknown as FileSystemDirectoryHandle[];
  }
  const dirs = (await get<FileSystemDirectoryHandle[]>(DIRS_KEY, store)) ?? [];
  if (!dirs.length) {
    const old = await get<FileSystemDirectoryHandle>(OLD_DIR_KEY, store);
    if (old) {
      await set(DIRS_KEY, [old], store);
      await del(OLD_DIR_KEY, store);
      return [old];
    }
  }
  return dirs;
};

let picking = false;

/** Opens the folder picker. Ignores clicks while a picker is already open. */
export const addWorkspace = async (): Promise<FileSystemDirectoryHandle | null> => {
  const desktop = desktopFs();
  if (desktop) {
    // native folder dialog opened by the main process
    return (await desktop.pick()) as unknown as FileSystemDirectoryHandle | null;
  }
  if (picking) {
    return null;
  }
  picking = true;
  try {
    const dir: FileSystemDirectoryHandle = await (
      window as any
    ).showDirectoryPicker({ id: "atlas-workspace", mode: "readwrite" });
    const dirs = await loadWorkspaces();
    for (const d of dirs) {
      if (await d.isSameEntry(dir)) {
        return d; // already added
      }
    }
    await set(DIRS_KEY, [...dirs, dir], store);
    return dir;
  } finally {
    picking = false;
  }
};

export const removeWorkspace = async (dir: FileSystemDirectoryHandle) => {
  const desktop = desktopFs();
  if (desktop) {
    await desktop.removeRoot(dir as any);
    return;
  }
  const dirs = await loadWorkspaces();
  const keep: FileSystemDirectoryHandle[] = [];
  for (const d of dirs) {
    if (!(await d.isSameEntry(dir))) {
      keep.push(d);
    }
  }
  await set(DIRS_KEY, keep, store);
};

export const queryWorkspacePermission = async (
  dir: FileSystemDirectoryHandle,
): Promise<WorkspacePermission> =>
  (await (dir as any).queryPermission({ mode: "readwrite" })) as WorkspacePermission;

/** must be called from a user gesture (a click) */
export const requestWorkspacePermission = async (
  dir: FileSystemDirectoryHandle,
): Promise<WorkspacePermission> =>
  (await (dir as any).requestPermission({ mode: "readwrite" })) as WorkspacePermission;

/** All .excalidraw files in the folder, including subfolders. */
export const listProjects = async (
  root: FileSystemDirectoryHandle,
  rootIndex: number,
): Promise<ProjectEntry[]> => {
  const entries: ProjectEntry[] = [];
  // desktop: the main process lists everything in one go and skips unreadable folders
  const fast = await scanDesktopRoot(root, MAX_DEPTH, [...SKIP_DIRS]);
  if (fast) {
    return fast
      .map((f) => ({
        key: `${rootIndex}/${f.subPath ? `${f.subPath}/` : ""}${f.name}`,
        name: f.name,
        subPath: f.subPath,
        size: f.size,
        lastModified: f.lastModified,
        handle: f.handle as unknown as FileSystemFileHandle,
        parent: f.parent,
      }))
      .sort((a, b) => b.lastModified - a.lastModified);
  }
  const walk = async (
    dir: FileSystemDirectoryHandle,
    subPath: string,
    depth: number,
  ) => {
    for await (const [name, handle] of (dir as any).entries() as AsyncIterable<
      [string, FileSystemHandle]
    >) {
      if (handle.kind === "directory") {
        if (depth < MAX_DEPTH && !name.startsWith(".") && !SKIP_DIRS.has(name)) {
          await walk(
            handle as FileSystemDirectoryHandle,
            subPath ? `${subPath}/${name}` : name,
            depth + 1,
          );
        }
        continue;
      }
      if (!/\.excalidraw$/i.test(name)) {
        continue;
      }
      const file = await fileMeta(handle as FileSystemFileHandle);
      entries.push({
        key: `${rootIndex}/${subPath ? `${subPath}/` : ""}${name}`,
        name,
        subPath,
        size: file.size,
        lastModified: file.lastModified,
        handle: handle as FileSystemFileHandle,
        parent: dir,
      });
    }
  };
  await walk(root, "", 0);
  return entries.sort((a, b) => b.lastModified - a.lastModified);
};

/**
 * "Open this canvas" requests from other parts of the app (the project galaxy). The Projects panel
 * may not be mounted yet, so the request waits here until it has its list.
 */
let pendingOpen: string | null = null;
export const requestOpenProject = (key: string) => {
  pendingOpen = key;
  window.dispatchEvent(new Event("atlas-open-request"));
};
export const peekOpenRequest = () => pendingOpen;
export const clearOpenRequest = () => {
  pendingOpen = null;
};

/** The canvas that is open right now and the folder it lives in (set by the Projects panel). */
export const activeProject: {
  name: string | null;
  parent: FileSystemDirectoryHandle | null;
  root: FileSystemDirectoryHandle | null;
  /** unique id of the open canvas and the file handle it was opened with (used by sync) */
  key: string | null;
  handle: unknown;
} = { name: null, parent: null, root: null, key: null, handle: null };
