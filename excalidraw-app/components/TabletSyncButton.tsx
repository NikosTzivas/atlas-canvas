/**
 * Floating buttons of the tablet: canvases, read-only lock, ⟳ (take the Mac's changes) and Merge
 * (send what was written here). Writing and merging both ask twice.
 */
import { useEffect, useState } from "react";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { tr, useLang } from "../data/i18n";
import { clientPending, clientProgress, clientState, tabletSync } from "../data/sync/client";
import { confirmTwice, isTablet, setTabletWrite, useTabletWrite } from "../data/sync/tablet";

import "./SyncDialog.scss";

export const TabletSyncButton = ({ excalidrawAPI }: { excalidrawAPI: ExcalidrawImperativeAPI | null }) => {
  useLang();
  const [, setTick] = useState(0);
  const writing = useTabletWrite();
  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener("atlas-sync-state", on);
    window.addEventListener("atlas-sync-settings", on);
    const first = window.setTimeout(on, 500);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("atlas-sync-state", on);
      window.removeEventListener("atlas-sync-settings", on);
    };
  }, []);
  if (!isTablet() && !tabletSync) {
    return null;
  }
  const state = clientState();
  const pending = clientPending();
  const { done, total } = clientProgress();
  const syncText = !tabletSync
    ? tr("Connect")
    : total
    ? `🖼 ${done}/${total}`
    : {
        off: "Sync",
        offline: tr("Offline"),
        waiting: tr("No canvas on Mac"),
        syncing: tr("Syncing…"),
        synced: "Sync",
        live: "Live",
        badcode: tr("Wrong code"),
      }[state];

  const toggleWrite = () => {
    if (writing) {
      setTabletWrite(false);
    } else if (
      confirmTwice(
        tr("Turn on writing on this tablet?"),
        tr("Are you sure? Changes stay only on this tablet until you press Merge."),
      )
    ) {
      setTabletWrite(true);
    }
  };
  const merge = () => {
    if (
      confirmTwice(
        tr("Send {n} changes from this tablet to the Mac?", { n: pending }),
        tr("Confirm the merge. If both devices changed the same element, only the newer change is kept."),
      )
    ) {
      void tabletSync?.merge();
    }
  };

  return (
    <div className="sync-bar">
      <button
        type="button"
        aria-label={tr("Canvases")}
        onClick={() => excalidrawAPI?.toggleSidebar({ name: "default", tab: "projects" })}
      >
        📁
      </button>
      {isTablet() && (
        <button type="button" className={`sync-bar__lock${writing ? " is-writing" : ""}`} onClick={toggleWrite}>
          {writing ? `✏️ ${tr("Writing")}` : `🔒 ${tr("Read only")}`}
        </button>
      )}
      <button
        type="button"
        className="sync-bar__sync"
        disabled={state === "syncing"}
        onClick={() =>
          tabletSync
            ? void tabletSync.syncNow()
            : window.dispatchEvent(new Event("atlas-open-sync"))
        }
      >
        ⟳ {syncText}
      </button>
      {pending > 0 && tabletSync && (
        <button type="button" className="sync-bar__merge" disabled={state === "syncing"} onClick={merge}>
          ⬆ Merge ({pending})
        </button>
      )}
    </div>
  );
};
