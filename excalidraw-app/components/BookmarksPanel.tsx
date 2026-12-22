import { useExcalidrawAPI } from "@excalidraw/excalidraw";
import { useUIAppState } from "@excalidraw/excalidraw/context/ui-appState";
import { useState } from "react";

import {
  addBookmark,
  goToBookmark,
  removeBookmark,
  renameBookmark,
  updateBookmarkView,
} from "../data/bookmarks";
import { tr, useLang } from "../data/i18n";

import "./BookmarksPanel.scss";

export const BookmarksPanel = () => {
  useLang();
  const api = useExcalidrawAPI();
  const { atlasBookmarks } = useUIAppState();
  const [naming, setNaming] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const list = atlasBookmarks ?? [];

  if (!api) {
    return null;
  }

  const create = () => {
    addBookmark(api, naming ?? "");
    setNaming(null);
  };

  return (
    <div className="bookmarks-panel">
      <div className="bookmarks-header">
        <div className="bookmarks-title">
          {tr("Bookmarks")}
          {list.length > 0 && <span className="bookmarks-count">{list.length}</span>}
        </div>
      </div>

      {naming === null ? (
        <button type="button" className="bookmarks-add" onClick={() => setNaming("")}>
          ＋ {tr("Bookmark this view")}
        </button>
      ) : (
        <div className="bookmarks-name">
          <input
            autoFocus
            value={naming}
            placeholder={tr("Name (optional)")}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                create();
              } else if (e.key === "Escape") {
                setNaming(null);
              }
            }}
          />
          <button type="button" className="bookmarks-save" onClick={create}>
            {tr("Save")}
          </button>
        </div>
      )}

      {list.length === 0 && <p className="bookmarks-empty">{tr("Move to the part of the canvas you want to return to, then bookmark it. Alt+1 … Alt+9 jump to a bookmark.")}</p>}

      <ul className="bookmarks-list">
        {list.map((b, i) => (
          <li key={b.id}>
            {editing?.id === b.id ? (
              <input
                className="bookmarks-edit"
                autoFocus
                value={editing.name}
                onChange={(e) => setEditing({ id: b.id, name: e.target.value })}
                onBlur={() => {
                  renameBookmark(api, b.id, editing.name);
                  setEditing(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === "Escape") {
                    setEditing(null);
                  }
                }}
              />
            ) : (
              <button type="button" className="bookmarks-item" onClick={() => goToBookmark(api, b)} onDoubleClick={() => setEditing({ id: b.id, name: b.name })} title={tr("Click to go there · double-click to rename")}>
                <span className="bookmarks-key">{i < 9 ? i + 1 : "·"}</span>
                <span className="bookmarks-name-text">{b.name}</span>
                <span className="bookmarks-zoom">{Math.round(b.zoom * 100)}%</span>
              </button>
            )}
            <button type="button" className="bookmarks-mini" title={tr("Set to the current view")} onClick={() => updateBookmarkView(api, b.id)}>
              ⌖
            </button>
            <button
              type="button"
              className={`bookmarks-mini${confirm === b.id ? " is-danger" : ""}`}
              title={confirm === b.id ? tr("Click again to delete") : tr("Delete")}
              onClick={() => {
                if (confirm === b.id) {
                  removeBookmark(api, b.id);
                  setConfirm(null);
                } else {
                  setConfirm(b.id);
                  window.setTimeout(() => setConfirm((c) => (c === b.id ? null : c)), 2500);
                }
              }}
            >
              {confirm === b.id ? "✓" : "✕"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
