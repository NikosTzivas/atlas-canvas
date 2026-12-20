import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";

import { tr } from "../data/i18n";

import { Row, Switch } from "./SettingsDialog";

import "./BackupDialog.scss";

const fmtSize = (n: number) =>
  n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

const fmtEvery = (min: number) =>
  min < 60 ? tr("{n} min", { n: min }) : min < 1440 ? tr("{n} h", { n: min / 60 }) : min === 1440 ? tr("1 day") : tr("{n} days", { n: min / 1440 });

const fmtTime = (t: number) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");

export const BackupButtonIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1 .5 7.97" />
    <path d="M12 21v-9m0 0-3 3m3-3 3 3" />
  </svg>
);

export const BackupDialog = ({ onClose }: { onClose: () => void }) => {
  const api = window.atlas?.backup;
  const [st, setSt] = useState<BackupStatus | null>(null);
  const [err, setErr] = useState("");
  const [closing, setClosing] = useState(false);

  const refresh = useCallback(() => {
    api?.status().then(setSt, (e) => setErr(String(e.message || e)));
  }, [api]);

  useEffect(() => {
    refresh();
    const id = window.setInterval(refresh, 1500);
    return () => window.clearInterval(id);
  }, [refresh]);

  const close = () => {
    setClosing(true);
    window.setTimeout(onClose, 150);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });

  const act = (p: Promise<BackupStatus> | undefined) => {
    setErr("");
    p?.then(setSt, (e) => setErr(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "")));
  };

  const busy = !!st?.running;
  const last = st?.lastResult;

  return (
    <div className={clsx("atlas-settings", closing && "is-closing")} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="atlas-settings__panel bk-panel" role="dialog" aria-label={tr("Backups")}>
        <div className="as-head">
          <h2>{tr("Backups to Telegram")}</h2>
          <button type="button" className="as-x" onClick={close} aria-label={tr("Close")}>
            <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <div className="as-body bk-body">
          {!api && <div className="bk-note">{tr("Backups need the desktop app.")}</div>}
          {api && st && !st.telegramReady && (
            <div className="bk-note is-warn">{tr("Set up Telegram first (Settings, Telegram tab): bot token and chat.")}</div>
          )}

          {api && st && (
            <>
              <Row title={tr("Automatic backups")} hint={st.enabled && st.nextRun ? tr("Next backup: {t}", { t: fmtTime(st.nextRun) }) : tr("Off: only Back up now sends files.")}>
                <Switch on={st.enabled} label={tr("Automatic backups")} onChange={(v) => act(api.config({ enabled: v }))} />
              </Row>
              <Row title={tr("How often")} hint={tr("Only files changed since the last backup are sent.")}>
                <select className="bk-select" value={st.intervalMin} onChange={(e) => act(api.config({ intervalMin: Number(e.target.value) }))}>
                  {st.intervals.map((m) => (
                    <option key={m} value={m}>{tr("Every")} {fmtEvery(m)}</option>
                  ))}
                </select>
              </Row>

              <div className="bk-head">
                <h3>{tr("What to back up")}</h3>
                <button type="button" className="as-btn" onClick={() => act(api.pick())}>{tr("Add files or folders")}</button>
              </div>
              <ul className="bk-list">
                {st.sources.length === 0 && <li className="bk-empty">{tr("Nothing selected yet. Choose .excalidraw files or whole folders.")}</li>}
                {st.sources.map((s) => (
                  <li key={s.path} className={clsx(!s.exists && "is-missing")}>
                    <span className="bk-ico" aria-hidden="true">
                      {s.kind === "folder" ? (
                        <svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                      ) : (
                        <svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M14 3v5h5" /></svg>
                      )}
                    </span>
                    <span className="bk-main">
                      <span className="bk-name">{s.path.split("/").filter(Boolean).pop()}</span>
                      <span className="bk-path" title={s.path}>{s.path}</span>
                    </span>
                    <span className="bk-meta">
                      {s.exists ? `${s.files} ${s.files === 1 ? tr("file") : tr("files")} · ${fmtSize(s.size)}` : tr("Not found")}
                    </span>
                    <button type="button" className="bk-rm" aria-label={tr("Remove")} title={tr("Remove")} onClick={() => act(api.remove(s.path))}>
                      <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="bk-info">
                {tr("Files above 45 MB are compressed and sent in parts (Telegram allows 50 MB per file). To restore a split file: cat name.gz.part* | gunzip > name")}
              </div>

              <div className="bk-foot">
                <div className="bk-status">
                  {busy ? (
                    <>
                      <div className="bk-bar"><span style={{ width: `${st.running!.total ? (st.running!.done / st.running!.total) * 100 : 0}%` }} /></div>
                      <div className="bk-line">{tr("Sending")} {st.running!.file} ({st.running!.done}/{st.running!.total})</div>
                    </>
                  ) : last ? (
                    <div className={clsx("bk-line", last.errors.length && "is-bad")}>
                      {fmtTime(last.at)}: {last.sent} {tr("sent")}, {last.unchanged} {tr("unchanged")}
                      {last.errors.length > 0 && ` · ${last.errors[0]}`}
                    </div>
                  ) : (
                    <div className="bk-line">{tr("No backup yet.")}</div>
                  )}
                  {err && <div className="bk-line is-bad">{err}</div>}
                </div>
                <button
                  type="button"
                  className="as-btn is-primary"
                  disabled={busy || !st.telegramReady || st.sources.length === 0}
                  onClick={() => act(api.run(false))}
                >
                  {tr("Back up now")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
