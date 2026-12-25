/**
 * Desktop: closing the window frees its memory. Before the main process closes it, the page saves
 * the canvas and remembers it; the next window opens the same file again.
 */
import { useEffect } from "react";

import { isSceneDirty } from "@excalidraw/excalidraw/data/json";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { removeJournal } from "./journal";
import { getSettings } from "./settings";
import { activeProject, requestOpenProject } from "./workspace";

const KEY = "atlas-reopen";
const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** true only when closing the window cannot lose anything */
const prepareClose = async (api: ExcalidrawImperativeAPI) => {
  const state = api.getAppState();
  if (state.isLoading) {
    return false;
  }
  const handle = state.fileHandle;
  if (!handle) {
    // a canvas that was never saved to a file stays in memory
    localStorage.removeItem(KEY);
    return api.getSceneElements().length === 0;
  }
  // only a canvas of the Projects list can be opened again without asking
  const { key, parent, name } = activeProject;
  if (!key || handle !== activeProject.handle) {
    return false;
  }
  if (isSceneDirty(api.getSceneElementsIncludingDeleted())) {
    if (!getSettings().autosave || !(await api.saveToActiveFile())) {
      return false;
    }
    if (parent && name) {
      await removeJournal(parent, name);
    }
  }
  const { scrollX, scrollY, zoom, openSidebar } = api.getAppState();
  localStorage.setItem(KEY, JSON.stringify({ key, scrollX, scrollY, zoom, sidebar: !!openSidebar }));
  return true;
};

const reopen = async (api: ExcalidrawImperativeAPI) => {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (!saved?.key) {
    return;
  }
  localStorage.removeItem(KEY);
  // wait until the app has put up its own start-up scene, or that would overwrite ours
  do {
    await sleep(300);
  } while (api.getAppState().isLoading);
  requestOpenProject(saved.key);
  api.toggleSidebar({ name: "default", tab: "projects", force: true });
  for (let i = 0; i < 200 && activeProject.key !== saved.key; i++) {
    await sleep(300);
  }
  if (activeProject.key === saved.key) {
    const { scrollX, scrollY, zoom } = saved;
    api.updateScene({ appState: { scrollX, scrollY, zoom } });
    if (!saved.sidebar) {
      api.updateScene({ appState: { openSidebar: null } });
    }
  }
};

export const useBackgroundClose = (api: ExcalidrawImperativeAPI | null) => {
  useEffect(() => {
    if (!window.atlas || !api) {
      return;
    }
    (window as any).__atlasPrepareClose = () => prepareClose(api).catch(() => false);
    reopen(api).catch((error) => console.warn("reopen failed", error));
    return () => {
      delete (window as any).__atlasPrepareClose;
    };
  }, [api]);
};
