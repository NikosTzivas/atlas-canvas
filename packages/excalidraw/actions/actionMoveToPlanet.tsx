import { CaptureUpdateAction } from "@excalidraw/history";
import { deepCopyElement } from "@excalidraw/element";

import { register } from "./register";

import type { BinaryFiles } from "../types";

export const MOVE_TO_PLANET_EVENT = "atlas:move-to-planet";

export type MoveToPlanetDetail = {
  elements: ReturnType<typeof deepCopyElement>[];
  files: BinaryFiles;
};

const planetIcon = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="5" />
    <path d="M3.5 15.5c-1.2-1.6 2.4-5.4 8.2-7.7 5.9-2.3 10.1-2.2 10.8-.3.7 1.8-2.6 4.8-7.6 6.9" />
  </svg>
);

/** Copies the selection to a planet of the Galaxy view (the Galaxy itself lives in the host app). */
export const actionMoveToPlanet = register({
  name: "moveToPlanet",
  label: "labels.moveToPlanet",
  icon: planetIcon,
  trackEvent: false,
  predicate: (elements, appState) =>
    Object.keys(appState.selectedElementIds).length > 0 &&
    typeof window !== "undefined",
  perform: (elements, appState, _, app) => {
    const selected = app.scene.getSelectedElements({
      selectedElementIds: appState.selectedElementIds,
      includeBoundTextElement: true,
      includeElementsInFrames: true,
    });
    if (selected.length) {
      const files: BinaryFiles = {};
      const allFiles = app.files;
      for (const el of selected) {
        if (el.type === "image" && el.fileId && allFiles[el.fileId]) {
          files[el.fileId] = allFiles[el.fileId];
        }
      }
      window.dispatchEvent(
        new CustomEvent<MoveToPlanetDetail>(MOVE_TO_PLANET_EVENT, {
          detail: { elements: selected.map((el) => deepCopyElement(el)), files },
        }),
      );
    }
    return { captureUpdate: CaptureUpdateAction.EVENTUALLY, appState };
  },
});
