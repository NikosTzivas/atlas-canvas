import { useEffect, useRef, useState } from "react";

import { getSceneVersion } from "@excalidraw/element";
import { serializeAsJSON } from "@excalidraw/excalidraw";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { setAutosave } from "../data/autosaveStatus";
import { tr, useLang } from "../data/i18n";
import { getSettings, updateSettings } from "../data/settings";
import {
  activeProject,
  addWorkspace,
  loadWorkspaces,
  requestWorkspacePermission,
} from "../data/workspace";

import "./AutosaveReminder.scss";

const EDITS_BETWEEN_REMINDERS = 5;
const QUIET_MS = 700;

type Kind = "off" | "nofile";

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `Canvas ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
};

/**
 * Two reminders, both repeated after every 5 edits (an "edit" is a burst of changes followed by a short pause):
 *  - "off": a canvas from a folder is open but autosave is switched off
 *  - "nofile": the canvas has never been saved to a file (it only lives in the app), so nothing is protected
 * The "off" reminder also appears when a canvas is opened.
 */
export const AutosaveReminder = ({ excalidrawAPI }: { excalidrawAPI: ExcalidrawImperativeAPI }) => {
  useLang();
  const [kind, setKind] = useState<Kind | null>(null);
  const edits = useRef(0);

  useEffect(() => {
    let name: string | null = null;
    let lastVersion = -1;
    let timer: number | undefined;
    let changed = false;

    const unsub = excalidrawAPI.onChange((elements) => {
      const handle = excalidrawAPI.getAppState().fileHandle;
      const current = handle?.name ?? null;
      if (current !== name) {
        name = current;
        edits.current = 0;
        lastVersion = getSceneVersion(elements);
        changed = false;
        if (current && !getSettings().autosave) {
          setKind("off");
        } else if (current) {
          setKind(null);
        }
        return;
      }
      if (current && getSettings().autosave) {
        return;
      }
      const v = getSceneVersion(elements);
      if (v === lastVersion) {
        return;
      }
      lastVersion = v;
      changed = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!changed) {
          return;
        }
        changed = false;
        const hasContent = excalidrawAPI.getSceneElements().length > 0;
        if (!current && !hasContent) {
          return;
        }
        edits.current += 1;
        if (edits.current >= EDITS_BETWEEN_REMINDERS) {
          edits.current = 0;
          setKind(current ? "off" : "nofile");
        }
      }, QUIET_MS);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [excalidrawAPI]);

  if (!kind) {
    return null;
  }
  if (kind === "off") {
    return (
      <div className="atlas-reminder" role="alertdialog" aria-label={tr("Autosave is off")}>
        <div className="atlas-reminder__title">{tr("Autosave is off")}</div>
        <div className="atlas-reminder__text">
          {tr("Changes to this canvas are not being written to the file. Turn autosave on?")}
        </div>
        <div className="atlas-reminder__actions">
          <button
            type="button"
            className="is-primary"
            onClick={() => {
              updateSettings({ autosave: true });
              setKind(null);
            }}
          >
            {tr("Turn on")}
          </button>
          <button type="button" onClick={() => setKind(null)}>
            {tr("Not now")}
          </button>
        </div>
      </div>
    );
  }
  return <SaveAsProject excalidrawAPI={excalidrawAPI} onClose={() => setKind(null)} />;
};

const SaveAsProject = ({
  excalidrawAPI,
  onClose,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI;
  onClose: () => void;
}) => {
  const [roots, setRoots] = useState<FileSystemDirectoryHandle[]>([]);
  const [sel, setSel] = useState(0);
  const [name, setName] = useState(stamp);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    loadWorkspaces().then(setRoots).catch(() => setRoots([]));
  }, []);

  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      let dir = roots[sel];
      if (!dir) {
        const added = await addWorkspace();
        if (!added) {
          return;
        }
        dir = added;
        setRoots([added]);
      }
      if ((await requestWorkspacePermission(dir)) !== "granted") {
        throw new Error(tr("No access to the folder"));
      }
      const clean = name.trim().replace(/[\\/:*?"<>|]+/g, "-") || stamp();
      const fileName = clean.endsWith(".excalidraw") ? clean : `${clean}.excalidraw`;
      const handle = await dir.getFileHandle(fileName, { create: true });
      const writable = await (handle as any).createWritable();
      await writable.write(
        serializeAsJSON(
          excalidrawAPI.getSceneElementsIncludingDeleted(),
          excalidrawAPI.getAppState(),
          excalidrawAPI.getFiles(),
          "local",
        ),
      );
      await writable.close();
      await excalidrawAPI.openFile(await handle.getFile(), handle as any);
      activeProject.name = fileName;
      activeProject.parent = dir;
      activeProject.root = dir;
      setAutosave(getSettings().autosave ? "saved" : "off");
      window.dispatchEvent(new Event("atlas-projects-refresh"));
      onClose();
    } catch (e) {
      setErr(String((e as Error)?.message || e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="atlas-reminder atlas-reminder--wide" role="alertdialog" aria-label={tr("This canvas is not saved")}>
      <div className="atlas-reminder__title">{tr("This canvas is not saved")}</div>
      <div className="atlas-reminder__text">
        {tr("It only lives inside the app. Save it into a project folder so every change is kept.")}
      </div>
      <label className="atlas-reminder__field">
        <span>{tr("Name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} spellCheck={false} />
      </label>
      {roots.length > 0 && (
        <label className="atlas-reminder__field">
          <span>{tr("Folder")}</span>
          <select value={sel} onChange={(e) => setSel(Number(e.target.value))}>
            {roots.map((r, i) => (
              <option key={r.name + i} value={i}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {err && <div className="atlas-reminder__err">{err}</div>}
      <div className="atlas-reminder__actions">
        <button type="button" className="is-primary" disabled={busy} onClick={save}>
          {roots.length ? tr("Save to project") : tr("Choose a folder and save")}
        </button>
        <button type="button" onClick={onClose}>
          {tr("Not now")}
        </button>
      </div>
    </div>
  );
};
