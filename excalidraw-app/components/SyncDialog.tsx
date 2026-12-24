import { useEffect, useState } from "react";

import { clientState, readClientSettings, writeClientSettings } from "../data/sync/client";

import "./SyncDialog.scss";

const STATE_TEXT = {
  off: "Sync is off",
  offline: "Mac not reachable – working offline",
  waiting: "Connected – open a canvas on the Mac",
  syncing: "Syncing…",
  synced: "Synced",
  live: "Live",
  badcode: "Wrong code",
} as const;

/** Mac: switch sharing on and show the address + code. */
const HostPanel = () => {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => {
    const refresh = () => void window.atlas!.sync.status().then(setStatus);
    refresh();
    const timer = window.setInterval(refresh, 1500);
    return () => window.clearInterval(timer);
  }, []);
  if (!status) {
    return null;
  }
  return (
    <>
      <label className="sync-row">
        <input
          type="checkbox"
          checked={status.enabled}
          onChange={(e) => void window.atlas!.sync.setEnabled(e.target.checked).then(setStatus)}
        />
        Share the open canvas with my tablet
      </label>
      {status.error && <p className="sync-error">{status.error}</p>}
      {status.enabled && (
        <>
          <p>On the tablet, type one of these addresses and the code:</p>
          <ul>
            {status.addresses.map((a) => (
              <li key={a.url}>
                <code>{a.url}</code> <small>{a.label}</small>
              </li>
            ))}
          </ul>
          <p>
            Code: <code>{status.code}</code>
          </p>
          <p>Devices connected: {status.clients}</p>
          <button type="button" onClick={() => void window.atlas!.sync.resetCode().then(setStatus)}>
            New code
          </button>
        </>
      )}
    </>
  );
};

/** Tablet: address + code of the Mac. */
const ClientPanel = () => {
  const saved = readClientSettings();
  const [url, setUrl] = useState(saved?.url ?? "http://");
  const [code, setCode] = useState(saved?.code ?? "");
  const [max, setMax] = useState(saved?.max ?? 1280);
  const [live, setLive] = useState(saved?.live === true);
  const [state, setState] = useState(clientState());
  useEffect(() => {
    const onState = () => setState(clientState());
    window.addEventListener("atlas-sync-state", onState);
    return () => window.removeEventListener("atlas-sync-state", onState);
  }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        writeClientSettings({ url: url.trim(), code: code.trim(), max, live });
      }}
    >
      <p className="sync-state">{STATE_TEXT[state]}</p>
      <label>
        Mac address
        <input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" />
      </label>
      <label>
        Code
        <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" />
      </label>
      <label>
        When to sync
        <select value={live ? "live" : "manual"} onChange={(e) => setLive(e.target.value === "live")}>
          <option value="manual">When I press ⟳ Sync (faster)</option>
          <option value="live">Show the Mac's changes live</option>
        </select>
      </label>
      <label>
        Image quality
        <select value={max} onChange={(e) => setMax(Number(e.target.value))}>
          <option value={1280}>Light (1280 px, faster)</option>
          <option value={2048}>Sharp (2048 px)</option>
          <option value={0}>Original (needs a lot of memory)</option>
        </select>
      </label>
      <div className="sync-row">
        <button type="submit">Connect</button>
        <button type="button" onClick={() => writeClientSettings(null)}>
          Disconnect
        </button>
      </div>
    </form>
  );
};

export const SyncDialog = ({ onClose }: { onClose: () => void }) => (
  <div className="sync-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="sync-dialog" role="dialog" aria-label="Sync" onKeyDown={(e) => e.stopPropagation()}>
      <header>
        <h3>Sync</h3>
        <button type="button" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </header>
      {window.atlas ? <HostPanel /> : <ClientPanel />}
    </div>
  </div>
);
