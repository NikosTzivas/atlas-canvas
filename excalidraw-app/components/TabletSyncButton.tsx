/** Floating ⟳ Sync button of the tablet, with the state and the image counter. */
import { useEffect, useState } from "react";

import { clientProgress, clientState, tabletSync } from "../data/sync/client";

import "./SyncDialog.scss";

export const TabletSyncButton = () => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener("atlas-sync-state", on);
    window.addEventListener("atlas-sync-settings", on);
    return () => {
      window.removeEventListener("atlas-sync-state", on);
      window.removeEventListener("atlas-sync-settings", on);
    };
  }, []);
  const state = clientState();
  if (!tabletSync || state === "off") {
    return null;
  }
  const { done, total } = clientProgress();
  const text = total
    ? `🖼 ${done}/${total}`
    : {
        offline: "Offline · Sync",
        waiting: "No canvas on Mac · Sync",
        syncing: "Syncing…",
        synced: "Sync",
        live: "Live",
        badcode: "Wrong code",
      }[state];
  return (
    <button
      type="button"
      className="sync-fab"
      disabled={state === "syncing"}
      onClick={() => void tabletSync?.syncNow()}
    >
      ⟳ {text}
    </button>
  );
};
