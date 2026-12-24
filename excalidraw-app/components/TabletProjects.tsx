/** Projects tab of the tablet: the canvases of the Mac instead of a folder picker. */
import { useCallback, useEffect, useState } from "react";

import { clientState, tabletSync } from "../data/sync/client";

import type { TabletSync } from "../data/sync/client";

import "./SyncDialog.scss";

type List = Awaited<ReturnType<TabletSync["list"]>>;

export const TabletProjects = () => {
  const [list, setList] = useState<List | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");

  const refresh = useCallback(() => {
    void tabletSync?.list().then(setList);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(refresh, 300);
    window.addEventListener("atlas-sync-settings", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("atlas-sync-settings", refresh);
    };
  }, [refresh]);

  const open = async (key: string, saved: boolean) => {
    setBusy(key);
    setMessage("");
    await tabletSync?.open(key);
    if (clientState() === "offline" && !saved) {
      setMessage("Not on this tablet yet. Connect to the Mac once to get it.");
    }
    setBusy(null);
    refresh();
  };

  const settings = (
    <button type="button" onClick={() => window.dispatchEvent(new Event("atlas-open-sync"))}>
      Sync settings
    </button>
  );
  if (!tabletSync) {
    return (
      <div className="tablet-projects">
        <p>Connect to your Mac to see its canvases here.</p>
        {settings}
      </div>
    );
  }
  const shown = (list?.canvases ?? []).filter((c) =>
    `${c.folder}/${c.name}`.toLowerCase().includes(filter.toLowerCase()),
  );
  const folders = [...new Set(shown.map((c) => c.folder))].sort();
  return (
    <div className="tablet-projects">
      <div className="tablet-projects__bar">
        <button type="button" onClick={refresh}>
          ↻ Refresh
        </button>
        {settings}
      </div>
      <input placeholder="Search" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {list && !list.online && <p>Mac not reachable: showing the last list.</p>}
      {message && <p className="sync-error">{message}</p>}
      {folders.map((folder) => (
        <section key={folder}>
          <h4>📁 {folder}</h4>
          {shown
            .filter((c) => c.folder === folder)
            .map((c) => (
              <button
                type="button"
                key={c.key}
                className={`tablet-projects__row${tabletSync?.current() === c.key ? " is-open" : ""}`}
                disabled={busy !== null}
                onClick={() => void open(c.key, c.saved)}
              >
                <span>{c.name.replace(/\.excalidraw$/i, "")}</span>
                <small>
                  {busy === c.key ? "Opening…" : `${Math.max(1, Math.round(c.size / 1048576))} MB`}
                  {c.saved ? " · on tablet" : ""}
                </small>
              </button>
            ))}
        </section>
      ))}
    </div>
  );
};
