import { useEffect } from "react";

import { isSceneDirty } from "@excalidraw/excalidraw/data/json";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { fileMeta } from "../data/desktopFs";
import { tr } from "../data/i18n";
import { setAutosave } from "../data/autosaveStatus";
import { getSettings, subscribeSettings } from "../data/settings";
import {
  getWorkspaceDirFor,
  removeJournal,
  writeJournal,
} from "../data/journal";

const DEBOUNCE_MS = (window as any).__ATLAS_DEBOUNCE_MS ?? 500; // after the last change
const MAX_WAIT_MS = 3000; // while you keep drawing
const BIG_FILE_BYTES = 20 * 1024 * 1024; // above this: journal + merge when idle
const idleMergeMs = (): number => (window as any).__ATLAS_IDLE_MS ?? 60000;

/**
 * Autosave on every change (renders nothing).
 *  - small canvas: the real .excalidraw file is rewritten shortly after each change
 *  - big canvas (images): a small journal file is written (fast); merged into the real file when idle
 * Progress is shown by <AutosaveButton/> through autosaveStatus.
 */
export const AutosaveJournal = ({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI;
}) => {
  useEffect(() => {
    let debounce: number | undefined;
    let maxWait: number | undefined;
    let idle: number | undefined;
    let running = false;
    let again = false;
    let journalFor: string | null = null;

    const clearTimers = () => {
      window.clearTimeout(debounce);
      window.clearTimeout(maxWait);
      debounce = maxWait = undefined;
    };

    const mergeNow = async (name: string) => {
      const dir = await getWorkspaceDirFor(name);
      setAutosave("saving", tr("merging into the file…"));
      if (await excalidrawAPI.saveToActiveFile()) {
        if (dir) {
          await removeJournal(dir, name);
        }
        journalFor = null;
        setAutosave(getSettings().autosave ? "saved" : "off");
      } else {
        setAutosave("error", tr("Saving to the file failed"));
      }
    };

    const flush = async () => {
      clearTimers();
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const handle = excalidrawAPI.getAppState().fileHandle;
        if (!handle) {
          setAutosave("none");
          return;
        }
        const name = handle.name;
        const elements = excalidrawAPI.getSceneElementsIncludingDeleted();
        if (!isSceneDirty(elements)) {
          setAutosave(journalFor === name ? "journal" : "saved");
          return;
        }
        setAutosave("saving");
        const size = (await fileMeta(handle)).size;
        if (size <= BIG_FILE_BYTES) {
          if (await excalidrawAPI.saveToActiveFile()) {
            setAutosave("saved");
          } else {
            setAutosave("error", tr("Saving failed"));
          }
          return;
        }
        const dir = await getWorkspaceDirFor(name);
        if (!dir) {
          setAutosave("error", tr("No access to the folder (use Restore access in Projects)"));
          return;
        }
        await writeJournal(dir, name, elements, excalidrawAPI.getFiles());
        journalFor = name;
        setAutosave("journal");
        window.clearTimeout(idle);
        idle = window.setTimeout(() => {
          const still = excalidrawAPI.getAppState().fileHandle?.name;
          if (still === name && isSceneDirty(excalidrawAPI.getSceneElementsIncludingDeleted())) {
            mergeNow(name).catch(() => setAutosave("error", tr("Merging failed")));
          }
        }, idleMergeMs());
      } catch (error) {
        console.warn("autosave failed", error);
        setAutosave("error", String((error as Error)?.message || error));
      } finally {
        running = false;
        if (again) {
          again = false;
          schedule();
        }
      }
    };

    const schedule = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(flush, DEBOUNCE_MS);
      if (maxWait === undefined) {
        maxWait = window.setTimeout(flush, MAX_WAIT_MS);
      }
    };

    let lastDirty = false;
    const unsubscribe = excalidrawAPI.onChange((elements) => {
      const handle = excalidrawAPI.getAppState().fileHandle;
      if (!handle) {
        setAutosave("none");
        return;
      }
      const dirty = isSceneDirty(elements);
      if (!getSettings().autosave) {
        clearTimers();
        setAutosave(dirty ? "unsaved" : "off");
      } else if (dirty) {
        setAutosave("pending");
        schedule();
      } else if (lastDirty) {
        // saved elsewhere (Ctrl+S / switching canvas)
        setAutosave(getSettings().autosave ? "saved" : "off");
      }
      lastDirty = dirty;
    });

    // Ctrl/Cmd+S or the button: save right now
    const onSaveNow = () => {
      const name = excalidrawAPI.getAppState().fileHandle?.name;
      if (name) {
        clearTimers();
        mergeNow(name).catch(() => setAutosave("error", tr("Saving failed")));
      }
    };
    window.addEventListener("atlas-save-now", onSaveNow);

    // switching autosave on or off while a canvas is open
    let wasOn = getSettings().autosave;
    const unsubSettings = subscribeSettings(() => {
      const on = getSettings().autosave;
      if (on === wasOn) {
        return;
      }
      wasOn = on;
      if (!excalidrawAPI.getAppState().fileHandle) {
        return;
      }
      if (on) {
        if (isSceneDirty(excalidrawAPI.getSceneElementsIncludingDeleted())) {
          setAutosave("pending");
          schedule();
        } else {
          setAutosave("saved");
        }
      } else {
        clearTimers();
        window.clearTimeout(idle);
        setAutosave(isSceneDirty(excalidrawAPI.getSceneElementsIncludingDeleted()) ? "unsaved" : "off");
      }
    });

    return () => {
      unsubSettings();
      unsubscribe();
      window.removeEventListener("atlas-save-now", onSaveNow);
      clearTimers();
      window.clearTimeout(idle);
    };
  }, [excalidrawAPI]);

  return null;
};
