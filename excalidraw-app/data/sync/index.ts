/** Starts the right half of sync: host inside the desktop app, client on a tablet. */
import { useEffect } from "react";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { readClientSettings, startSyncClient } from "./client";
import { startSyncHost } from "./host";

export const useAtlasSync = (api: ExcalidrawImperativeAPI | null) => {
  useEffect(() => {
    if (!api) {
      return;
    }
    if (window.atlas) {
      return startSyncHost(api);
    }
    let stop: (() => void) | undefined;
    const restart = () => {
      stop?.();
      const settings = readClientSettings();
      stop = settings ? startSyncClient(api, settings) : undefined;
    };
    restart();
    window.addEventListener("atlas-sync-settings", restart);
    return () => {
      window.removeEventListener("atlas-sync-settings", restart);
      stop?.();
    };
  }, [api]);
};
