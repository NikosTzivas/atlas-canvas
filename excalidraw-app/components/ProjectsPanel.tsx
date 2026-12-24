import { setAutosave } from "../data/autosaveStatus";
import { beginBusy, endBusy } from "../data/motion";
import { getSettings } from "../data/settings";
import { dateLocale, getLang, tr, useLang } from "../data/i18n";
import { useCallback, useEffect, useRef, useState } from "react";

import { restoreElements } from "@excalidraw/excalidraw/data/restore";
import { isSceneDirty, markSceneSaved } from "@excalidraw/excalidraw/data/json";

import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import { readJournal, removeJournal } from "../data/journal";

import {
  activeProject,
  addWorkspace,
  clearOpenRequest,
  isWorkspaceSupported,
  listProjects,
  loadWorkspaces,
  peekOpenRequest,
  queryWorkspacePermission,
  removeWorkspace,
  requestWorkspacePermission,
} from "../data/workspace";

import type { ProjectEntry } from "../data/workspace";

import "./ProjectsPanel.scss";

const formatSize = (bytes: number) =>
  bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(1)} GB`
    : bytes >= 1e6
    ? `${Math.round(bytes / 1e6)} MB`
    : `${Math.max(1, Math.round(bytes / 1e3))} KB`;

const formatAgo = (ts: number) => {
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) {
    return tr("now");
  }
  if (mins < 60) {
    return tr("{n} min ago", { n: mins });
  }
  const hours = Math.round(mins / 60);
  if (hours < 24) {
    return tr("{n} h ago", { n: hours });
  }
  return tr("{n} d ago", { n: Math.round(hours / 24) });
};

type RootState = {
  dir: FileSystemDirectoryHandle;
  access: "granted" | "needs-permission";
  projects: ProjectEntry[];
  error?: string;
};

export const ProjectsPanel = ({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI;
}) => {
  useLang();
  const [roots, setRoots] = useState<RootState[] | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const busyRef = useRef(false);
  const rootsRef = useRef<RootState[] | null>(null);
  rootsRef.current = roots;

  const scan = useCallback(
    async (dir: FileSystemDirectoryHandle, index: number): Promise<RootState> => {
      if ((await queryWorkspacePermission(dir)) !== "granted") {
        return { dir, access: "needs-permission", projects: [] };
      }
      try {
        return { dir, access: "granted", projects: await listProjects(dir, index) };
      } catch (e: any) {
        return { dir, access: "granted", projects: [], error: e?.message || tr("The folder could not be read") };
      }
    },
    [],
  );

  const [refreshing, setRefreshing] = useState(false);
  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
    const dirs = await loadWorkspaces();
    setRoots(await Promise.all(dirs.map((d, i) => scan(d, i))));
  }, [scan]);

  useEffect(() => {
    refreshAll().catch(() => setRoots([]));
  }, [refreshAll]);

  const chooseFolder = async () => {
    setError(null);
    try {
      if (await addWorkspace()) {
        await refreshAll();
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        setError(e?.message || tr("No folder was chosen"));
      }
    }
  };

  const restoreAccess = async (r: RootState) => {
    if ((await requestWorkspacePermission(r.dir)) === "granted") {
      await refreshAll();
    }
  };

  const forget = async (r: RootState) => {
    await removeWorkspace(r.dir);
    await refreshAll();
  };

  useEffect(() => {
    const onRefresh = () => {
      refreshAll();
    };
    window.addEventListener("atlas-projects-refresh", onRefresh);
    return () => window.removeEventListener("atlas-projects-refresh", onRefresh);
  });

  const openProject = async (entry: ProjectEntry, root: FileSystemDirectoryHandle) => {
    if (busyRef.current || entry.key === activeKey) {
      return;
    }
    busyRef.current = true;
    beginBusy();
    setError(null);
    // show "opening" on the clicked row right away, also while the current canvas is saved
    setBusyKey(entry.key);
    let reload = false;
    let prevBookmarks: ReturnType<ExcalidrawImperativeAPI["getAppState"]>["atlasBookmarks"] | null = null;
    try {
      const elements = excalidrawAPI.getSceneElementsIncludingDeleted();
      const currentName = excalidrawAPI.getAppState().fileHandle?.name;
      if (currentName && isSceneDirty(elements)) {
        // autosave normally already did this; make sure before switching
        if (!(await excalidrawAPI.saveToActiveFile())) {
          setError(tr("Saving the current canvas failed. Nothing was changed."));
          return;
        }
      }
      const before = excalidrawAPI.getAppState();
      const wasOpen = before.openSidebar;
      const wasDocked = before.defaultSidebarDockedPreference;
      const file = await entry.handle.getFile();
      // a file without bookmarks must not inherit the ones of the canvas we are leaving
      prevBookmarks = excalidrawAPI.getAppState().atlasBookmarks;
      excalidrawAPI.updateScene({ appState: { atlasBookmarks: [] } });
      await excalidrawAPI.openFile(file, entry.handle);
      prevBookmarks = null; // opened: the new file brought its own
      // loading a scene resets appState: put the sidebar back exactly as it was
      excalidrawAPI.updateScene({
        appState: { defaultSidebarDockedPreference: wasDocked },
      });
      if (wasOpen) {
        excalidrawAPI.toggleSidebar({ name: "default", tab: "projects", force: true });
      }
      markSceneSaved(excalidrawAPI.getSceneElementsIncludingDeleted());
      activeProject.name = entry.name;
      activeProject.parent = entry.parent;
      activeProject.root = root;
      activeProject.key = entry.key;
      activeProject.handle = entry.handle; // the app state updates later than this line
      setActiveKey(entry.key);
      setAutosave(getSettings().autosave ? "saved" : "off");

      // unsaved work from a previous session (crash / closed tab)?
      const journal = await readJournal(entry.parent, entry.name);
      if (journal) {
        if (journal.savedAt > file.lastModified) {
          const when = new Date(journal.savedAt).toLocaleString(dateLocale(getLang()));
          if (
            window.confirm(
              tr("Unsaved changes were found for “{name}” ({when}).\n\nOK = restore\nCancel = discard", { name: entry.name, when }),
            )
          ) {
            const files = Object.values(journal.newFiles ?? {});
            if (files.length) {
              excalidrawAPI.addFiles(files);
            }
            excalidrawAPI.updateScene({
              elements: restoreElements(journal.elements, null),
            });
          } else {
            await removeJournal(entry.parent, entry.name);
          }
        } else {
          await removeJournal(entry.parent, entry.name); // already merged
        }
      }
      reload = true;
    } catch (e: any) {
      if (prevBookmarks) {
        // opening failed: the current canvas stays open and keeps its bookmarks
        excalidrawAPI.updateScene({ appState: { atlasBookmarks: prevBookmarks } });
      }
      setError(e?.message || tr("The file could not be opened"));
    } finally {
      endBusy();
      setBusyKey(null);
      busyRef.current = false;
      if (reload) {
        // the canvas is open: refresh the list in the background, it must not keep the rows disabled
        void refreshAll();
      }
    }
  };

  // "open this canvas" asked by the project galaxy (or waiting for this panel to load its list)
  const [openTick, setOpenTick] = useState(0);
  useEffect(() => {
    const on = () => setOpenTick((n) => n + 1);
    window.addEventListener("atlas-open-request", on);
    return () => window.removeEventListener("atlas-open-request", on);
  }, []);
  useEffect(() => {
    const key = peekOpenRequest();
    if (!key || !roots || busyRef.current) {
      return;
    }
    for (const r of roots) {
      const hit = r.projects.find((p) => p.key === key);
      if (hit) {
        clearOpenRequest();
        void openProject(hit, r.dir);
        return;
      }
    }
    // the list is loaded and the canvas is not in it (moved or deleted): drop the request
    clearOpenRequest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roots, openTick]);

  if (!isWorkspaceSupported()) {
    return (
      <div className="projects-panel">
        <p className="projects-empty">
          {tr("This browser cannot pick folders. Use Chrome or Edge.")}
        </p>
      </div>
    );
  }

  const q = filter.trim().toLowerCase();
  const total = roots?.reduce((n, r) => n + r.projects.length, 0) ?? 0;

  return (
    <div className="projects-panel">
      <div className="projects-header">
        <div className="projects-title">
          Projects{roots && total > 0 && <span className="projects-count">{total}</span>}
        </div>
        <div className="projects-header-actions">
          {!!roots?.length && (
            <button type="button" className={`projects-icon-btn${refreshing ? " is-spinning" : ""}`} title={tr("Refresh list")} onClick={() => refreshAll()}>
              ↻
            </button>
          )}
          <button type="button" className="projects-icon-btn" title={tr("Add a folder")} onClick={chooseFolder}>
            {tr("＋ Folder")}
          </button>
        </div>
      </div>

      {roots === null && (
        <div className="projects-skeleton" aria-label={tr("Loading")}>
          {[0, 1, 2, 3].map((i) => (
            <div className="projects-skeleton-row" key={i} style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
      )}

      {roots?.length === 0 && (
        <div className="projects-empty">
          <p>{tr("Pick one or more folders. All .excalidraw files inside them (and in sub-folders) are found automatically.")}</p>
          <button type="button" className="projects-primary" onClick={chooseFolder}>
            {tr("Open folder")}
          </button>
        </div>
      )}

      {total > 8 && (
        <input
          className="projects-filter"
          placeholder={tr("Search canvases…")}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}

      {roots?.map((r, i) => {
        const items = r.projects.filter(
          (p) => !q || `${p.subPath}/${p.name}`.toLowerCase().includes(q),
        );
        return (
          <section className="projects-root" key={i}>
            <div className="projects-folder">
              <span className="projects-folder-name">📁 {r.dir.name}</span>
              <button type="button" className="projects-icon-btn" title={tr("Remove folder from the list (no files are deleted)")} onClick={() => forget(r)}>
                ✕
              </button>
            </div>
            {r.access === "needs-permission" && (
              <div className="projects-empty">
                <p>{tr("Access needs to be confirmed (once per session).")}</p>
                <button type="button" className="projects-primary" onClick={() => restoreAccess(r)}>
                  {tr("Restore access")}
                </button>
              </div>
            )}
            {r.error && <div className="projects-error">{r.error}</div>}
            {r.access === "granted" && !r.error && r.projects.length === 0 && (
              <p className="projects-empty">{tr("No .excalidraw files found.")}</p>
            )}
            <ul className="projects-list">
              {items.map((p, i) => (
                <li key={p.key} style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}>
                  <button
                    type="button"
                    className={`projects-item${p.key === activeKey ? " is-active" : ""}${busyKey === p.key ? " is-busy" : ""}`}
                    onClick={() => openProject(p, r.dir)}
                    disabled={busyKey !== null}
                  >
                    <span className="projects-item-name">{p.name.replace(/\.excalidraw$/i, "")}</span>
                    <span className="projects-item-meta">
                      {busyKey === p.key
                        ? tr("opening…")
                        : `${p.subPath ? `${p.subPath} · ` : ""}${formatSize(p.size)} · ${formatAgo(p.lastModified)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {error && <div className="projects-error">{error}</div>}
    </div>
  );
};
