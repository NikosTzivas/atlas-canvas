import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  CaptureUpdateAction,
  Excalidraw,
  ExcalidrawAPIProvider,
  convertToExcalidrawElements,
  exportScene,
  serializeAsJSON,
  useExcalidrawAPI,
} from "@excalidraw/excalidraw";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";

import {
  DEFAULT_BOARD_NAME,
  collectReminders,
  contentOf,
  countReminders,
  getReminder,
  isBoardDeleted,
  loadBoard,
  loadIndex,
  markBoardDeleted,
  newBoardId,
  removeBoard,
  saveBoard,
  saveIndex,
  SPACED_DAYS,
  spacedNext,
  syncReminders,
  targetOf,
  textOf,
} from "../data/reminderStore";

import type { BoardIndex, BoardMeta } from "../data/reminderStore";

import { TelegramSettings } from "./TelegramSettings";
import { WashLayer } from "./WashLayer";

import logoUrl from "./atlas-logo.png";
import { dateLocale, getLang, tr, useLang } from "../data/i18n";

import "./ReminderBoard.scss";

const REMINDER_COLOR = "#e8590c";
const DEFAULT_COLOR = "#1e1e1e";

const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fmt = (ms: number) =>
  new Date(ms).toLocaleString(dateLocale(getLang()), { dateStyle: "short", timeStyle: "short" });

const relative = (ms: number) => {
  const diff = ms - Date.now();
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60000);
  const text =
    min < 1
      ? tr("now")
      : min < 60
      ? tr("{n} minutes", { n: min })
      : min < 60 * 24
      ? tr("{n} hours", { n: Math.round(min / 60) })
      : tr("{n} days", { n: Math.round(min / 1440) });
  return min < 1 ? text : diff > 0 ? tr("in {t}", { t: text }) : tr("{t} ago", { t: text });
};

const atTime = (daysAhead: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};

const toBase64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

// Pictures are drawn at up to 4x and about 3600 px on the long side (never below the
// real size), so small text stays sharp. If the PNG is still huge, draw it smaller once.
const PIC_LONG_SIDE = 3600;
const PIC_MAX_BYTES = 30_000_000;
const renderPng = async (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
  const draw = (longSide: number) =>
    exportScene({
      type: "png",
      data: { elements: elements as any, appState: appState as any, files },
      config: {
        padding: 24,
        canvasBackgroundColor: "#ffffff",
        scale: (w: number, h: number) => Math.max(1, Math.min(4, longSide / Math.max(w, h, 1))),
      },
    });
  const blob = await draw(PIC_LONG_SIDE);
  return blob.size > PIC_MAX_BYTES ? draw(PIC_LONG_SIDE / 2) : blob;
};

const bump = <T extends ExcalidrawElement>(el: T, patch: Partial<ExcalidrawElement>): T =>
  ({
    ...el,
    ...patch,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 2 ** 31),
    updated: Date.now(),
  } as T);

const Controls = ({ onClose }: { onClose: () => void }) => {
  const api = useExcalidrawAPI();
  const [elements, setElements] = useState<readonly ExcalidrawElement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showTelegram, setShowTelegram] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [when, setWhen] = useState("");
  const [repeat, setRepeat] = useState<ReminderRepeat>("none");
  const [withImage, setWithImage] = useState(false);
  const [original, setOriginal] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tg, setTg] = useState<{ configured: boolean; botName: string } | null>(null);
  const refreshTg = useCallback(() => {
    window.atlas?.telegram.status().then(setTg, () => setTg(null));
  }, []);
  useEffect(refreshTg, [refreshTg]);

  // follow the board (the page's own onChange is attached by the parent through window events)
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail as { elements: readonly ExcalidrawElement[]; selected: string | null };
      setElements(d.elements);
      setSelectedId(d.selected);
    };
    window.addEventListener("atlas-board-change", handler);
    return () => window.removeEventListener("atlas-board-change", handler);
  }, []);

  // a bound text counts as its box
  const selected = useMemo(() => {
    const el = elements.find((e) => e.id === selectedId && !e.isDeleted);
    return el ? targetOf(el, elements) : null;
  }, [elements, selectedId]);
  useEffect(() => {
    const r = selected && getReminder(selected);
    setWhen(toLocalInput(r ? r.at : Date.now() + 60 * 60 * 1000));
    setRepeat(r ? r.repeat : "none");
    setWithImage(r ? r.withImage : false);
    setOriginal(r ? r.original : true);
    setTitle(r ? r.title : "");
    setBody(r ? r.body : "");
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const reminders = useMemo(() => collectReminders(elements), [elements]);

  const patchSelected = (customReminder: object | null, color: string) => {
    if (!api || !selected) {
      return;
    }
    const customData = { ...(selected.customData || {}) } as any;
    if (customReminder) {
      customData.reminder = customReminder;
    } else {
      delete customData.reminder;
    }
    api.updateScene({
      elements: api
        .getSceneElementsIncludingDeleted()
        .map((el) => (el.id === selected.id ? bump(el, { customData, strokeColor: color }) : el)),
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const goTo = (id: string) => {
    if (!api) {
      return;
    }
    const el = api.getSceneElements().find((e) => e.id === id);
    if (el) {
      const st = api.getAppState();
      api.updateScene({
        appState: {
          selectedElementIds: { [id]: true },
          scrollX: st.width / (2 * st.zoom.value) - (el.x + el.width / 2),
          scrollY: st.height / (2 * st.zoom.value) - (el.y + el.height / 2),
        } as Pick<AppState, "selectedElementIds" | "scrollX" | "scrollY">,
      });
    }
  };

  const setReminder = () => {
    const at = new Date(when).getTime();
    if (!Number.isFinite(at)) {
      setNote({ ok: false, text: tr("Pick a date and time.") });
      return;
    }
    patchSelected({ at, repeat, withImage, original, title: title.trim(), body: body.trim() }, REMINDER_COLOR);
    setNote({ ok: true, text: `Reminder: ${fmt(at)}` });
  };

  const addBox = () => {
    if (!api) {
      return;
    }
    const s = api.getAppState();
    const cx = (-s.scrollX + s.width / 2) / s.zoom.value;
    const cy = (-s.scrollY + s.height / 2) / s.zoom.value;
    const created = convertToExcalidrawElements([
      {
        type: "rectangle",
        x: cx - 130,
        y: cy - 35,
        width: 260,
        height: 70,
        strokeColor: DEFAULT_COLOR,
        backgroundColor: "#fff3bf",
        fillStyle: "solid",
        roundness: { type: 3 },
        label: { text: tr("☐ New task"), fontSize: 20 },
      },
    ]);
    const rect = created.find((e) => e.type === "rectangle");
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...created],
      appState: { selectedElementIds: rect ? { [rect.id]: true } : {} } as Pick<AppState, "selectedElementIds">,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  const sendToTelegram = async () => {
    if (!api) {
      return;
    }
    if (!window.atlas) {
      setNote({ ok: false, text: tr("Telegram only works inside the desktop app.") });
      return;
    }
    const all = api.getSceneElements();
    const sel = api.getAppState().selectedElementIds;
    const chosen = Object.keys(sel).length
      ? all.filter((e) => sel[e.id] || (e.type === "text" && e.containerId && sel[e.containerId]))
      : all;
    if (!chosen.length) {
      setNote({ ok: false, text: tr("The canvas is empty.") });
      return;
    }
    setNote({ ok: true, text: tr("Sending…") });
    try {
      const blob = await renderPng(chosen, api.getAppState(), api.getFiles());
      await window.atlas.telegram.sendImage(await blob.arrayBuffer(), "", true);
      setNote({ ok: true, text: tr("✓ Sent to Telegram") });
    } catch (e: any) {
      const text = String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
      setNote({ ok: false, text });
    }
  };

  const chips: [string, () => number][] = [
    [tr("+15 minutes"), () => Date.now() + 15 * 60000],
    [tr("+1 hour"), () => Date.now() + 60 * 60000],
    [tr("Tonight 21:00"), () => atTime(0, 21)],
    [tr("Tomorrow 09:00"), () => atTime(1, 9)],
  ];
  const current = selected ? getReminder(selected) : null;

  return (
    <>
      <div className="rb-header">
        <div className="rb-brand">
          <img className="rb-logo" src={logoUrl} alt="" />
          <div>
            <div className="rb-title">Reminders</div>
            <div className="rb-sub">
              <span className={`rb-mark ${reminders.some((r) => r.at > Date.now() || r.repeat !== "none") ? "ok" : ""}`} />
              {reminders.length ? tr("{n} scheduled", { n: reminders.length }) : tr("No reminders")}
              <span className={`rb-chip ${tg?.configured ? "ok" : window.atlas ? "warn" : ""}`}>
                {tg?.configured ? `Telegram ${tg.botName}` : window.atlas ? tr("Telegram: not set up") : tr("desktop app only")}
              </span>
            </div>
          </div>
        </div>
        <div className="rb-actions">
          <button type="button" className="rb-btn" onClick={addBox}>
            <svg className="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg> {tr("Box")}
          </button>
          <button type="button" className="rb-btn" onClick={() => setShowTelegram(true)}>
            <svg className="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.4-2.7a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.5c.1-.4.2-.8.2-1.2z" /></svg> Telegram
          </button>
          <button type="button" className="rb-btn primary" onClick={sendToTelegram}>
            <svg className="i" viewBox="0 0 24 24"><path d="M7 17L17 7" /><path d="M9 7h8v8" /></svg> Send to Telegram
          </button>
          <button type="button" className="rb-btn icon" title={tr("Close")} onClick={onClose}>
            <svg className="i" viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
          </button>
        </div>
      </div>

      <div className="rb-panel">
        <div className="rb-card">
          {selected ? (
            <>
              <div className="rb-card-title">
                <span className={`rb-dot ${current ? "on" : ""}`} />
                <span className="rb-name">{textOf(selected, elements).slice(0, 36) || tr("Box")}</span>
              </div>
              <label className="rb-field">
                <span>{tr("Title")}</span>
                <input
                  type="text"
                  value={title}
                  maxLength={200}
                  placeholder={textOf(selected, elements).replace(/\s+/g, " ").trim().slice(0, 60)}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="rb-field">
                <span>{tr("Message")}</span>
                <textarea
                  rows={3}
                  value={body}
                  maxLength={3000}
                  placeholder={tr("Optional text under the title")}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <label className="rb-field">
                <span>{tr("When")}</span>
                <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </label>
              <div className="rb-chips">
                {chips.map(([label, f]) => (
                  <button type="button" className="rb-pill" key={label} onClick={() => setWhen(toLocalInput(f()))}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="rb-field">
                <span>{tr("Repeat")}</span>
                <select value={repeat} onChange={(e) => setRepeat(e.target.value as ReminderRepeat)}>
                  <option value="none">{tr("once")}</option>
                  <option value="daily">{tr("every day")}</option>
                  <option value="weekly">{tr("every week")}</option>
                  <option value="spaced">{tr("spaced review (days 1, 3, 7, 21)")}</option>
                </select>
              </label>
              <label className="rb-check">
                <input type="checkbox" checked={withImage} onChange={(e) => setWithImage(e.target.checked)} />
                <span>
                  {tr("Also send the picture of the box")}
                  <small>{tr("whatever you drew inside it")}</small>
                </span>
              </label>
              {withImage && (
                <label className="rb-check">
                  <input type="checkbox" checked={original} onChange={(e) => setOriginal(e.target.checked)} />
                  <span>
                    {tr("Full quality")}
                    <small>{tr("sent as a file, Telegram does not shrink it")}</small>
                  </span>
                </label>
              )}
              <div className="rb-row">
                <button type="button" className="rb-btn primary" onClick={setReminder}>
                  {current ? tr("Update") : tr("Set reminder")}
                </button>
                {current && (
                  <button type="button" className="rb-btn" onClick={() => (patchSelected(null, DEFAULT_COLOR), setNote(null))}>
                    {tr("Remove")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="rb-empty">
              <div className="rb-empty-icon"><svg className="i" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M9 12h6M12 9v6" /></svg></div>
              {tr("Click a box (or create one with “Box”) to set its time.")}
            </div>
          )}
        </div>

        <div className="rb-card">
          <div className="rb-card-title">{tr("Scheduled")} ({reminders.length})</div>
          {reminders.length === 0 && <div className="rb-hint">{tr("None yet.")}</div>}
          <ul className="rb-list">
            {reminders.map((r) => {
              const sp = r.repeat === "spaced" ? spacedNext(r.at) : null;
              const past = r.repeat === "spaced" ? !sp : r.at < Date.now() && r.repeat === "none";
              const dueAt = sp ? sp.at : r.at;
              return (
                <li key={r.id} className={past ? "is-past" : ""}>
                  <button type="button" className="rb-item" onClick={() => goTo(r.id)}>
                    <span className="rb-text">{r.text}</span>
                    <span className="rb-when">
                      {fmt(dueAt)} · {past ? tr("sent") : relative(dueAt)}
                      {r.repeat === "spaced"
                        ? ` · 🔁 ${sp ? sp.n : SPACED_DAYS.length}/${SPACED_DAYS.length}`
                        : r.repeat !== "none"
                        ? r.repeat === "daily" ? ` · ↻ ${tr("day")}` : ` · ↻ ${tr("wk")}`
                        : ""}
                      {r.withImage ? ` · ${tr("img")}` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {note && <div className={`rb-toast ${note.ok ? "rb-ok" : "rb-err"}`}>{note.text}</div>}
      </div>

      {showTelegram && (
        <div className="rb-modal" onMouseDown={(e) => e.target === e.currentTarget && setShowTelegram(false)}>
          <TelegramSettings onClose={() => (setShowTelegram(false), refreshTg())} />
        </div>
      )}
    </>
  );
};

const Board = ({
  onClose,
  boardId,
  label,
  onCount,
}: {
  onClose: () => void;
  boardId: string;
  label: string;
  onCount: (id: string, n: number) => void;
}) => {
  useLang();
  const [initial, setInitial] = useState<any | null | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef<{ e: readonly ExcalidrawElement[]; a: AppState; f: BinaryFiles } | null>(null);
  const labelRef = useRef(label);
  labelRef.current = label;
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;
  // the list last sent to the scheduler (pictures included), re-sent when the canvas is renamed
  const lastList = useRef<ReminderItem[]>([]);

  useEffect(() => {
    loadBoard(boardId).then((json) => {
      try {
        const d = json ? JSON.parse(json) : null;
        setInitial(
          d
            ? {
                elements: d.elements || [],
                files: d.files || {},
                appState: { viewBackgroundColor: d.appState?.viewBackgroundColor || "#ffffff" },
                scrollToContent: true,
              }
            : null,
        );
      } catch {
        setInitial(null);
      }
    });
  }, []);

  const imageCache = useRef(new Map<string, { key: string; b64: string }>());
  const flush = useCallback(() => {
    const l = latest.current;
    if (!l || isBoardDeleted(boardId)) {
      return;
    }
    latest.current = null;
    saveBoard(serializeAsJSON(l.e, l.a, l.f, "local"), boardId);
    const list = collectReminders(l.e);
    onCountRef.current(boardId, list.length);
    const push = (items: ReminderItem[]) => {
      if (isBoardDeleted(boardId)) {
        return;
      }
      lastList.current = items;
      syncReminders(items, boardId, labelRef.current);
    };
    if (!list.some((r) => r.withImage)) {
      push(list);
      return;
    }
    // reminders with a picture: render the box content, then sync again with the images
    (async () => {
      const withPics = await Promise.all(
        list.map(async (r) => {
          const box = r.withImage ? l.e.find((e) => e.id === r.id) : null;
          if (!box) {
            return r;
          }
          try {
            const content = contentOf(box, l.e);
            const key = content.map((e) => `${e.id}:${e.version}`).join("|");
            const hit = imageCache.current.get(r.id);
            if (hit && hit.key === key) {
              return { ...r, image: hit.b64 };
            }
            const blob = await renderPng(content, l.a, l.f);
            const b64 = await toBase64(blob);
            imageCache.current.set(r.id, { key, b64 });
            return { ...r, image: b64 };
          } catch (e) {
            console.warn("reminder image failed", e);
            return r;
          }
        }),
      );
      push(withPics);
    })();
  }, [boardId]);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
  useEffect(() => {
    if (lastList.current.length) {
      syncReminders(lastList.current, boardId, label);
    }
  }, [label, boardId]);
  useEffect(() => {
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      flush(); // closing the board saves it
    };
  }, [flush]);

  if (initial === undefined) {
    return null;
  }
  return (
    <ExcalidrawAPIProvider>
      <div className="rb-editor">
        <Excalidraw
          theme={document.documentElement.dataset.theme === "dark" ? "dark" : "light"}
          initialData={initial}
          handleKeyboardGlobally={false}
          autoFocus
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false } }}
          onChange={(elements, appState, files) => {
            const ids = Object.keys(appState.selectedElementIds);
            window.dispatchEvent(
              new CustomEvent("atlas-board-change", {
                detail: { elements, selected: ids.length === 1 ? ids[0] : null },
              }),
            );
            latest.current = { e: elements, a: appState, f: files };
            window.clearTimeout(saveTimer.current);
            saveTimer.current = window.setTimeout(flush, 800);
          }}
        />
      </div>
      <Controls onClose={onClose} />
    </ExcalidrawAPIProvider>
  );
};

const shownName = (b: BoardMeta) => (b.name === DEFAULT_BOARD_NAME ? tr("Reminders") : b.name);

const Tabs = ({
  index,
  counts,
  onSwitch,
  onAdd,
  onRename,
  onDelete,
}: {
  index: BoardIndex;
  counts: Record<string, number>;
  onSwitch: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) => {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useEffect(() => {
    if (!confirmId) {
      return;
    }
    const t = window.setTimeout(() => setConfirmId(null), 3000);
    return () => window.clearTimeout(t);
  }, [confirmId]);

  const startEdit = (b: BoardMeta) => {
    setDraft(shownName(b));
    setEditing(b.id);
  };
  const commit = () => {
    const b = index.boards.find((x) => x.id === editing);
    const name = draft.trim().slice(0, 40);
    if (b && name && name !== shownName(b)) {
      onRename(b.id, name);
    }
    setEditing(null);
  };
  const active = index.boards.find((b) => b.id === index.active);

  return (
    <div className="rb-tabs">
      {index.boards.map((b) =>
        editing === b.id ? (
          <input
            key={b.id}
            className="rb-tab-input"
            autoFocus
            value={draft}
            maxLength={40}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commit();
              } else if (e.key === "Escape") {
                setEditing(null);
              }
            }}
          />
        ) : (
          <button
            key={b.id}
            type="button"
            className={`rb-tab ${b.id === index.active ? "active" : ""}`}
            onClick={() => onSwitch(b.id)}
            onDoubleClick={() => startEdit(b)}
            title={tr("Double-click to rename")}
          >
            <span className="rb-tab-name">{shownName(b)}</span>
            {counts[b.id] ? <span className="rb-tab-n">{counts[b.id]}</span> : null}
          </button>
        ),
      )}
      <button type="button" className="rb-tab add" title={tr("New canvas")} onClick={onAdd}>
        <svg className="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
      </button>
      <span className="rb-tabs-gap" />
      {active && (
        <>
          <button type="button" className="rb-tab-act" onClick={() => startEdit(active)}>
            {tr("Rename")}
          </button>
          <button
            type="button"
            className={`rb-tab-act danger ${confirmId === active.id ? "armed" : ""}`}
            onClick={() => (confirmId === active.id ? (setConfirmId(null), onDelete(active.id)) : setConfirmId(active.id))}
          >
            {confirmId === active.id ? tr("Click again to delete") : tr("Delete canvas")}
          </button>
        </>
      )}
    </div>
  );
};

export const ReminderBoard = ({ onClose }: { onClose: () => void }) => {
  useLang();
  const [index, setIndex] = useState<BoardIndex | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let alive = true;
    loadIndex().then(async (idx) => {
      if (!alive) {
        return;
      }
      setIndex(idx);
      const entries = await Promise.all(
        idx.boards.map(async (b) => [b.id, countReminders(await loadBoard(b.id))] as const),
      );
      if (alive) {
        setCounts((c) => ({ ...Object.fromEntries(entries), ...c }));
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const update = (next: BoardIndex) => {
    setIndex(next);
    saveIndex(next);
  };
  const onCount = useCallback((id: string, n: number) => setCounts((c) => (c[id] === n ? c : { ...c, [id]: n })), []);

  if (!index) {
    return (
      <div className="reminder-board">
        <WashLayer />
      </div>
    );
  }
  const active = index.boards.find((b) => b.id === index.active) ?? index.boards[0];

  const add = () => {
    const board: BoardMeta = { id: newBoardId(), name: `${tr("Canvas")} ${index.boards.length + 1}` };
    update({ boards: [...index.boards, board], active: board.id });
  };
  const rename = (id: string, name: string) =>
    update({ ...index, boards: index.boards.map((b) => (b.id === id ? { ...b, name } : b)) });
  const remove = (id: string) => {
    markBoardDeleted(id);
    const at = index.boards.findIndex((b) => b.id === id);
    let boards = index.boards.filter((b) => b.id !== id);
    if (!boards.length) {
      boards = [{ id: newBoardId(), name: DEFAULT_BOARD_NAME }];
    }
    const active = index.active === id ? boards[Math.min(at, boards.length - 1)].id : index.active;
    update({ boards, active });
    removeBoard(id);
    syncReminders([], id);
    setCounts((c) => {
      const { [id]: _gone, ...rest } = c;
      return rest;
    });
  };

  return (
    <div className="reminder-board">
      <WashLayer />
      <Board key={active.id} boardId={active.id} label={active.name} onCount={onCount} onClose={onClose} />
      <Tabs
        index={{ ...index, active: active.id }}
        counts={counts}
        onSwitch={(id) => update({ ...index, active: id })}
        onAdd={add}
        onRename={rename}
        onDelete={remove}
      />
    </div>
  );
};
