/**
 * Tablet side of sync. Keeps its own copy of every canvas it has seen (IndexedDB) so it works
 * without the Mac, and merges both ways when the Mac shows that canvas again.
 */
import { CaptureUpdateAction, reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { createStore, get, set } from "idb-keyval";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { isNewer, mergeSnapshot } from "./merge";

const SETTINGS_KEY = "atlas-sync-client";
const TICK_MS = 150;
const SAVE_MS = 1000;

export type ClientSettings = { url: string; code: string; max: number; live?: boolean };
export type ClientState = "off" | "offline" | "waiting" | "syncing" | "synced" | "live" | "badcode";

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

/** host = element versions the Mac had at the last exchange; what differs is still only here */
type Saved = { elements: any[]; host?: [string, number][] };

let pending = 0;
export const clientPending = () => pending;
const setPending = (n: number) => {
  if (n !== pending) {
    pending = n;
    window.dispatchEvent(new Event("atlas-sync-state"));
  }
};

/** images on their way, for the progress counter */
let progress = { done: 0, total: 0 };
export const clientProgress = () => progress;
const setProgress = (done: number, total: number) => {
  progress = { done, total };
  window.dispatchEvent(new Event("atlas-sync-state"));
};

/** what the UI can ask of a running client */
export type TabletSync = {
  /** takes the Mac's changes; sends nothing */
  syncNow(): Promise<unknown>;
  /** sends what was written here to the Mac, then takes its changes */
  merge(): Promise<unknown>;
  list(): Promise<{ canvases: (SyncProject & { saved: boolean })[]; online: boolean }>;
  open(key: string): Promise<unknown>;
  current(): string | null;
};
export let tabletSync: TabletSync | null = null;

const LOADERS = 4;

export const startSyncClient = (api: ExcalidrawImperativeAPI, settings: ClientSettings) => {
  const store = createStore("atlas-sync-db", "kv");
  const me = Math.random().toString(36).slice(2, 10);
  const url = settings.url.replace(/\/+$/, "");
  let canvasId: string | null = null; // canvas on screen here
  let hostId: string | null = null; // canvas the Mac is sharing
  let host = new Map<string, number>();
  const sentFiles = new Set<string>();
  const stashed = new Set<string>();
  let loading = false;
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
      signal: AbortSignal.timeout(90000),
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
      if (id && files[id] && !sentFiles.has(id) && !stashed.has(id)) {
        stashed.add(id);
        if (!(await get(`file:${id}`, store))) {
          await set(`file:${id}`, { ...files[id], pending: true }, store);
        }
      }
    }
    await set(`canvas:${canvasId}`, { elements, host: [...host] }, store);
    await set("last", canvasId, store);
  };

  const show = (elements: any[]) => {
    api.updateScene({
      elements: restoreElements(elements, null),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  };

  /** image ids still missing, the ones nearest to the middle of the screen first */
  const missingImages = () => {
    const have = api.getFiles() as any;
    const s = api.getAppState();
    const cx = s.width / 2 / s.zoom.value - s.scrollX;
    const cy = s.height / 2 / s.zoom.value - s.scrollY;
    const distance = (el: any) => Math.hypot(el.x + el.width / 2 - cx, el.y + el.height / 2 - cy);
    const ids = (api.getSceneElements() as any[])
      .filter((el) => el.type === "image" && el.fileId && !have[el.fileId])
      .sort((a, b) => distance(a) - distance(b))
      .map((el) => el.fileId as string);
    return [...new Set(ids)];
  };

  /**
   * images: from the tablet's storage first, then from the Mac. A few at a time, and handed to the
   * canvas in batches: one by one every image would redraw the whole scene.
   */
  const loadImages = async () => {
    if (loading) {
      return;
    }
    loading = true;
    const canvas = canvasId;
    const ids = missingImages();
    let next = 0;
    let done = 0;
    let batch: any[] = [];
    let flushed = Date.now();
    const flush = () => {
      if (batch.length) {
        api.addFiles(batch);
        batch = [];
      }
      flushed = Date.now();
    };
    const worker = async () => {
      while (next < ids.length && canvas === canvasId && !stopped) {
        const id = ids[next++];
        try {
          let file: any = await get(`file:${id}`, store);
          if (!file) {
            file = await call(`/v1/file/${encodeURIComponent(id)}?max=${settings.max}`);
            await set(`file:${id}`, file, store);
          }
          if (!file.pending) {
            sentFiles.add(id);
          }
          batch.push(file);
        } catch {
          // left missing: the next sync asks again
        }
        setProgress(++done, ids.length);
        if (batch.length >= 24 || Date.now() - flushed > 1500) {
          flush();
        }
      }
    };
    if (ids.length) {
      setProgress(0, ids.length);
    }
    await Promise.all(Array.from({ length: LOADERS }, worker));
    if (canvas === canvasId) {
      flush();
    }
    setProgress(0, 0);
    loading = false;
    if (canvas !== canvasId && !stopped) {
      void loadImages();
    }
  };

  /** written here and not on the Mac yet */
  const unsent = () =>
    (api.getSceneElementsIncludingDeleted() as readonly any[]).filter(
      (el) => host.get(el.id) !== el.version && !(el.isDeleted && !host.has(el.id)),
    );
  const countUnsent = () => setPending(canvasId ? unsent().length : 0);
  /**
   * after applying the Mac's changes: the editor may renumber elements on its own (two devices adding
   * on top at once), so everything that was not written here counts as equal to the Mac
   */
  const adopt = (written: Set<string>) => {
    for (const el of api.getSceneElementsIncludingDeleted()) {
      if (!written.has(el.id)) {
        host.set(el.id, el.version);
      }
    }
    countUnsent();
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
      host.set(el.id, el.version);
    }
    dirty = true;
  };

  /** shows another canvas, from the tablet's own copy of it (what we have now is saved first) */
  const switchTo = async (id: string) => {
    await save();
    const saved = await get<Saved>(`canvas:${id}`, store);
    canvasId = id;
    sentFiles.clear();
    stashed.clear();
    api.updateScene({ elements: [], captureUpdate: CaptureUpdateAction.NEVER });
    api.history.clear();
    host = new Map(saved?.host ?? (saved?.elements ?? []).map((el) => [el.id, el.version]));
    show(saved?.elements ?? []);
    await set("last", id, store);
    return saved?.elements ?? [];
  };

  /**
   * takes everything the Mac has. What was written here stays here, unless `send` is true (Merge).
   */
  const join = async (send = false) => {
    const snap = await call("/v1/snapshot");
    hostId = snap.canvasId;
    if (!hostId) {
      setState("waiting");
      return;
    }
    const local: any[] =
      hostId === canvasId ? [...api.getSceneElementsIncludingDeleted()] : await switchTo(hostId);
    const written = new Set<string>(unsent().map((el) => el.id));
    const mine = new Map(local.map((el) => [el.id, el]));
    for (const el of snap.elements) {
      if (written.has(el.id) && isNewer(el, mine.get(el.id))) {
        written.delete(el.id);
      }
    }
    const { elements } = mergeSnapshot<any>(local, snap.elements);
    host = new Map(snap.elements.map((el: any) => [el.id, el.version]));
    show(elements);
    adopt(written);
    if (send) {
      await push(unsent());
    }
    await save();
    countUnsent();
    setState(settings.live ? "live" : "synced");
    void loadImages();
  };

  /** asks the Mac to show a canvas and waits for it (a big one takes a while) */
  const openOnMac = async (key: string) => {
    if ((await call("/v1/snapshot")).canvasId === key) {
      return true;
    }
    await call("/v1/open", { key });
    for (let i = 0; i < 90; i++) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      if ((await call("/v1/snapshot")).canvasId === key) {
        return true;
      }
    }
    return false;
  };

  /** runs one exchange with the Mac and shows the offline state if it cannot be reached */
  const exchange = (job: () => Promise<unknown>) =>
    serial(async () => {
      setState("syncing");
      try {
        await job();
      } catch (error) {
        hostId = null;
        if (clientState() !== "badcode") {
          setState("offline");
        }
        throw error;
      }
    });

  const syncNow = () => exchange(() => join());

  const merge = () =>
    exchange(async () => {
      // merge the canvas that is on the tablet, not whatever the Mac happens to show
      if (canvasId && !(await openOnMac(canvasId))) {
        setState("waiting");
        return;
      }
      await join(true);
    });

  // live mode: the Mac tells us about every change. Manual mode: nothing moves until Sync is pressed
  const events = settings.live
    ? new EventSource(`${url}/v1/events?code=${encodeURIComponent(settings.code)}&client=${me}`)
    : null;
  if (events) {
    events.onerror = () => {
      hostId = null;
      if (clientState() !== "badcode") {
        setState("offline");
      }
    };
    events.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      void serial(async () => {
        if (msg.type === "scene") {
          await join();
        } else if (msg.type === "elements" && msg.canvasId === canvasId) {
          const written = new Set<string>(unsent().map((el) => el.id));
          const mine = new Map(api.getSceneElementsIncludingDeleted().map((el) => [el.id, el]));
          for (const el of msg.elements) {
            if (written.has(el.id) && isNewer(el, mine.get(el.id) as any)) {
              written.delete(el.id);
            }
          }
          const remote = restoreElements(msg.elements, null);
          const merged = reconcileElements(
            api.getSceneElementsIncludingDeleted(),
            remote as any,
            api.getAppState(),
          );
          for (const el of msg.elements) {
            host.set(el.id, el.version);
          }
          api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
          adopt(written);
          dirty = true;
          void loadImages();
        }
      });
    };
  }

  tabletSync = {
    syncNow,
    merge,
    current: () => canvasId,
    list: async () => {
      let canvases = await get<SyncProject[]>("projects", store);
      let online = false;
      try {
        canvases = await call("/v1/projects");
        await set("projects", canvases, store);
        online = true;
      } catch {
        // the last list we saw
      }
      const out = [];
      for (const c of canvases ?? []) {
        out.push({ ...c, saved: !!(await get(`canvas:${c.key}`, store)) });
      }
      return { canvases: out, online };
    },
    open: (key) =>
      serial(async () => {
        setState("syncing");
        try {
          if (await openOnMac(key)) {
            await join();
          } else {
            setState("waiting");
          }
        } catch {
          // no Mac: show the copy kept here, if there is one
          hostId = null;
          if (await get(`canvas:${key}`, store)) {
            await switchTo(key);
            countUnsent();
            void loadImages();
          }
          setState("offline");
        }
      }),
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
      host = new Map(saved.host ?? saved.elements.map((el) => [el.id, el.version]));
      show(saved.elements);
      countUnsent();
      void loadImages();
    }
  });
  if (!settings.live) {
    void syncNow();
  }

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
        countUnsent();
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
    events?.close();
    tabletSync = null;
    setPending(0);
    void serial(save);
    setState("off");
  };
};
