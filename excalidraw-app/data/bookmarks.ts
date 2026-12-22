/**
 * Bookmarks = saved views (position + zoom) of a canvas. They live in the canvas file itself
 * (appState.atlasBookmarks), so they follow the file when it is moved or backed up.
 */
import { markSceneDirty } from "@excalidraw/excalidraw/data/json";

import { getSettings } from "./settings";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

export type Bookmark = {
  id: string;
  name: string;
  scrollX: number;
  scrollY: number;
  zoom: number;
};

const rid = () => Math.random().toString(36).slice(2, 10);

export const readBookmarks = (api: ExcalidrawImperativeAPI): Bookmark[] =>
  api.getAppState().atlasBookmarks ?? [];

let saveTimer = 0;
const write = (api: ExcalidrawImperativeAPI, next: Bookmark[]) => {
  api.updateScene({ appState: { atlasBookmarks: next } });
  // the file only changes in its appState: tell the "unsaved" tracking, then save soon
  markSceneDirty();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (getSettings().autosave && api.getAppState().fileHandle) {
      void api.saveToActiveFile();
    }
  }, 2500);
};

/** bookmark of what is on screen now */
export const addBookmark = (api: ExcalidrawImperativeAPI, name: string): Bookmark => {
  const s = api.getAppState();
  const list = readBookmarks(api);
  const bm: Bookmark = {
    id: rid(),
    name: name.trim().slice(0, 80) || `View ${list.length + 1}`,
    scrollX: s.scrollX,
    scrollY: s.scrollY,
    zoom: s.zoom.value,
  };
  write(api, [...list, bm]);
  return bm;
};

export const renameBookmark = (api: ExcalidrawImperativeAPI, id: string, name: string) =>
  write(
    api,
    readBookmarks(api).map((b) => (b.id === id ? { ...b, name: name.trim().slice(0, 80) || b.name } : b)),
  );

/** keeps the name, moves the bookmark to what is on screen now */
export const updateBookmarkView = (api: ExcalidrawImperativeAPI, id: string) => {
  const s = api.getAppState();
  write(
    api,
    readBookmarks(api).map((b) =>
      b.id === id ? { ...b, scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value } : b,
    ),
  );
};

export const removeBookmark = (api: ExcalidrawImperativeAPI, id: string) =>
  write(api, readBookmarks(api).filter((b) => b.id !== id));

let flight = 0;
/** glides to a bookmark (a straight jump when motion is off) */
export const goToBookmark = (api: ExcalidrawImperativeAPI, b: Bookmark) => {
  const from = api.getAppState();
  const x0 = from.scrollX;
  const y0 = from.scrollY;
  const z0 = from.zoom.value;
  const apply = (x: number, y: number, z: number) =>
    api.updateScene({
      appState: { scrollX: x, scrollY: y, zoom: { value: z as any } },
    });
  const id = ++flight;
  if (getSettings().motionLevel === "off") {
    apply(b.scrollX, b.scrollY, b.zoom);
    return;
  }
  const t0 = performance.now();
  const dur = 420;
  const step = (now: number) => {
    if (id !== flight) {
      return; // a newer jump took over
    }
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    // zoom is multiplicative: blend it in log space so it feels even
    const z = Math.exp(Math.log(z0) + (Math.log(b.zoom) - Math.log(z0)) * e);
    apply(x0 + (b.scrollX - x0) * e, y0 + (b.scrollY - y0) * e, k === 1 ? b.zoom : z);
    if (k < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
};
