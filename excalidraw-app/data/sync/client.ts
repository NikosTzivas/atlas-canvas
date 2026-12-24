/**
 * Tablet side of sync. Keeps its own copy of every canvas it has seen (IndexedDB) so it works
 * without the Mac, and merges both ways when the Mac shows that canvas again.
 */
import { CaptureUpdateAction, reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { createStore, get, set } from "idb-keyval";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { mergeSnapshot } from "./merge";

const SETTINGS_KEY = "atlas-sync-client";
const TICK_MS = 150;
const SAVE_MS = 1000;

export type ClientSettings = { url: string; code: string; max: number };
export type ClientState = "off" | "offline" | "waiting" | "live" | "badcode";

export const readClientSettings = (): ClientSettings | null => {
  try {
    const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    return v?.url && v?.code ? v : null;
  } catch {
    return null;
  }
};
export const writeClientSettings = (v: ClientSettings | null) => {
  if (v) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(v));
  } else {
    localStorage.removeItem(SETTINGS_KEY);
  }
  window.dispatchEvent(new Event("atlas-sync-settings"));
};

let state: ClientState = "off";
export const clientState = () => state;
const setState = (next: ClientState) => {
  if (next !== state) {
    state = next;
    window.dispatchEvent(new Event("atlas-sync-state"));
  }
};

type Saved = { elements: any[] };

export const startSyncClient = (api: ExcalidrawImperativeAPI, settings: ClientSettings) => {
  const store = createStore("atlas-sync-db", "kv");
  const me = Math.random().toString(36).slice(2, 10);
  const url = settings.url.replace(/\/+$/, "");
  let canvasId: string | null = null; // canvas on screen here
  let hostId: string | null = null; // canvas the Mac is sharing
  let pushed = new Map<string, number>();
  const sentFiles = new Set<string>();
  const askedFiles = new Set<string>();
  let dirty = false;
  let lastSave = 0;
  let stopped = false;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = (job: () => Promise<unknown>) => {
    queue = queue.then(job).catch((error) => console.warn("sync client:", error));
    return queue;
  };

  const call = async (path: string, body?: unknown) => {
    const res = await fetch(`${url}${path}${path.includes("?") ? "&" : "?"}client=${me}`, {
      method: body ? "POST" : "GET",
      headers: { "x-atlas-code": settings.code, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      setState("badcode");
    }
    if (!res.ok) {
      throw new Error(`${res.status} ${path}`);
    }
    return res.json();
  };

  const save = async () => {
    if (!canvasId) {
      return;
    }
    dirty = false;
    lastSave = Date.now();
    const elements = [...api.getSceneElementsIncludingDeleted()];
    // images drawn here are kept until the Mac has them
    const files = api.getFiles() as any;
    for (const el of elements as any[]) {
      const id = el.type === "image" && !el.isDeleted ? el.fileId : null;
      if (id && files[id] && !sentFiles.has(id) && !(await get(`file:${id}`, store))) {
        await set(`file:${id}`, { ...files[id], pending: true }, store);
      }
    }
    await set(`canvas:${canvasId}`, { elements }, store);
    await set("last", canvasId, store);
  };

  const show = (elements: any[]) => {
    api.updateScene({
      elements: restoreElements(elements, null),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };

  /** images: from the tablet's cache first, then from the Mac, one at a time */
  const loadImages = async () => {
    const have = api.getFiles() as any;
    for (const el of api.getSceneElements() as any[]) {
      const id = el.type === "image" ? el.fileId : null;
      if (!id || have[id] || askedFiles.has(id) || stopped) {
        continue;
      }
      askedFiles.add(id);
      try {
        let file: any = await get(`file:${id}`, store);
        if (!file) {
          file = await call(`/v1/file/${encodeURIComponent(id)}?max=${settings.max}`);
          await set(`file:${id}`, file, store);
        }
        if (!file.pending) {
          sentFiles.add(id);
        }
        api.addFiles([file]);
      } catch {
        askedFiles.delete(id); // try again later
        return;
      }
    }
  };

  const push = async (elements: readonly any[]) => {
    if (!elements.length || !hostId || hostId !== canvasId) {
      return;
    }
    const files = api.getFiles() as any;
    // an image drawn here goes up before the element that shows it
    for (const el of elements) {
      if (el.type !== "image" || el.isDeleted || !el.fileId || sentFiles.has(el.fileId)) {
        continue;
      }
      const cached: any = await get(`file:${el.fileId}`, store);
      const file = cached ?? files[el.fileId];
      if (file && (!cached || cached.pending)) {
        const { pending, ...data } = file;
        await call("/v1/file", { canvasId, ...data });
        await set(`file:${el.fileId}`, data, store);
        sentFiles.add(el.fileId);
      }
    }
    await call("/v1/elements", { canvasId, elements });
    for (const el of elements) {
      pushed.set(el.id, el.version);
    }
    dirty = true;
  };

  /** the Mac shows a canvas: switch to it (keeping what we have) and merge both ways */
  const join = async () => {
    const snap = await call("/v1/snapshot");
    hostId = snap.canvasId;
    if (!hostId) {
      setState("waiting");
      return;
    }
    let local: any[];
    if (hostId === canvasId) {
      local = [...api.getSceneElementsIncludingDeleted()];
    } else {
      await save();
      const saved = await get<Saved>(`canvas:${hostId}`, store);
      local = saved?.elements ?? [];
      canvasId = hostId;
      askedFiles.clear();
      sentFiles.clear();
      api.updateScene({ elements: [], captureUpdate: CaptureUpdateAction.NEVER });
      api.history.clear();
    }
    const { elements, toPush } = mergeSnapshot<any>(local, snap.elements);
    pushed = new Map(snap.elements.map((el: any) => [el.id, el.version]));
    show(elements);
    setState("live");
    await push(toPush);
    await save();
    void loadImages();
  };

  const events = new EventSource(`${url}/v1/events?code=${encodeURIComponent(settings.code)}&client=${me}`);
  events.onerror = () => {
    hostId = null;
    if (state !== "badcode") {
      setState("offline");
    }
  };
  events.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    void serial(async () => {
      if (msg.type === "scene") {
        await join();
      } else if (msg.type === "elements" && msg.canvasId === canvasId) {
        const remote = restoreElements(msg.elements, null);
        const merged = reconcileElements(
          api.getSceneElementsIncludingDeleted(),
          remote as any,
          api.getAppState(),
        );
        for (const el of msg.elements) {
          pushed.set(el.id, el.version);
        }
        api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
        dirty = true;
        void loadImages();
      }
    });
  };

  // offline start: show the last canvas right away. First wait until the app has finished loading
  // its own start-up scene, or that would overwrite ours.
  void serial(async () => {
    setState("offline");
    do {
      await new Promise((resolve) => window.setTimeout(resolve, 600));
    } while (api.getAppState().isLoading && !stopped);
    const last = await get<string>("last", store);
    const saved = last ? await get<Saved>(`canvas:${last}`, store) : undefined;
    if (last && saved && !canvasId) {
      canvasId = last;
      show(saved.elements);
      void loadImages();
    }
  });

  let versions = 0;
  let ticking = false;
  const timer = window.setInterval(() => {
    if (ticking) {
      return;
    }
    ticking = true;
    void serial(async () => {
      const elements = api.getSceneElementsIncludingDeleted();
      const sum = elements.reduce((acc, el) => acc + el.version, 0);
      if (sum !== versions) {
        versions = sum;
        dirty = true;
      }
      if (hostId && hostId === canvasId) {
        await push(elements.filter((el) => pushed.get(el.id) !== el.version));
      }
      if (dirty && Date.now() - lastSave > SAVE_MS) {
        await save();
      }
    }).finally(() => {
      ticking = false;
    });
  }, TICK_MS);

  const onHide = () => {
    if (document.hidden) {
      void serial(save);
    }
  };
  document.addEventListener("visibilitychange", onHide);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onHide);
    events.close();
    void serial(save);
    setState("off");
  };
};
