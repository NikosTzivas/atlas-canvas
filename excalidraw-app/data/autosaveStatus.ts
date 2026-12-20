import { useSyncExternalStore } from "react";

/** none: no canvas file open · saved · pending: change waiting for the debounce · saving · journal: safe in the
 *  journal (big canvas, merged into the file when idle) · error */
export type AutosaveState = "none" | "saved" | "pending" | "saving" | "journal" | "error" | "off" | "unsaved";

let state = "none" as AutosaveState;
let detail = "";
let savedAt = 0;
const listeners = new Set<() => void>();
let snapshot = { state, detail, savedAt };

export const setAutosave = (s: AutosaveState, d = "") => {
  if (s === state && d === detail && s !== "saved") {
    return;
  }
  if (s === "saved" || s === "journal") {
    savedAt = Date.now();
  }
  state = s;
  detail = d;
  snapshot = { state, detail, savedAt };
  listeners.forEach((l) => l());
};

export const useAutosave = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );

/** plain (non-React) subscription */
export const subscribeAutosave = (fn: (s: AutosaveState) => void) => {
  const l = () => fn(state);
  listeners.add(l);
  return () => listeners.delete(l);
};
