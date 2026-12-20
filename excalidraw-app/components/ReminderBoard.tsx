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
  collectReminders,
  getReminder,
  loadBoard,
  saveBoard,
  syncReminders,
  targetOf,
  contentOf,
  textOf,
} from "../data/reminderStore";

import { TelegramSettings } from "./TelegramSettings";

import logoUrl from "./atlas-logo.png";

import "./ReminderBoard.scss";

const REMINDER_COLOR = "#e8590c";
const DEFAULT_COLOR = "#1e1e1e";

const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fmt = (ms: number) =>
  new Date(ms).toLocaleString("el-GR", { dateStyle: "short", timeStyle: "short" });

const relative = (ms: number) => {
  const diff = ms - Date.now();
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60000);
  const text =
    min < 1 ? "τώρα" : min < 60 ? `${min} λεπτά` : min < 60 * 24 ? `${Math.round(min / 60)} ώρες` : `${Math.round(min / 1440)} μέρες`;
  return min < 1 ? text : diff > 0 ? `σε ${text}` : `πριν ${text}`;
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
      setNote({ ok: false, text: "Διάλεξε ημερομηνία και ώρα." });
      return;
    }
    patchSelected({ at, repeat, withImage }, REMINDER_COLOR);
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
        label: { text: "☐ Νέα δουλειά", fontSize: 20 },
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
      setNote({ ok: false, text: "Το Telegram δουλεύει μόνο μέσα στην εφαρμογή Mac." });
      return;
    }
    const all = api.getSceneElements();
    const sel = api.getAppState().selectedElementIds;
    const chosen = Object.keys(sel).length
      ? all.filter((e) => sel[e.id] || (e.type === "text" && e.containerId && sel[e.containerId]))
      : all;
    if (!chosen.length) {
      setNote({ ok: false, text: "Ο καμβάς είναι άδειος." });
      return;
    }
    setNote({ ok: true, text: "Αποστολή…" });
    try {
      const blob = await exportScene({
        type: "png",
        data: { elements: chosen, appState: api.getAppState() as any, files: api.getFiles() },
        config: { maxWidthOrHeight: 2400, padding: 24, canvasBackgroundColor: "#ffffff" },
      });
      await window.atlas.telegram.sendImage(await blob.arrayBuffer(), "");
      setNote({ ok: true, text: "✓ Στάλθηκε στο Telegram" });
    } catch (e: any) {
      const text = String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
      setNote({ ok: false, text });
    }
  };

  const chips: [string, () => number][] = [
    ["+15 λεπτά", () => Date.now() + 15 * 60000],
    ["+1 ώρα", () => Date.now() + 60 * 60000],
    ["Απόψε 21:00", () => atTime(0, 21)],
    ["Αύριο 09:00", () => atTime(1, 9)],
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
              {reminders.length ? `${reminders.length} προγραμματισμένα` : "Κανένα reminder"}
              <span className={`rb-chip ${tg?.configured ? "ok" : window.atlas ? "warn" : ""}`}>
                {tg?.configured ? `Telegram ${tg.botName}` : window.atlas ? "Telegram: δεν έχει οριστεί" : "μόνο σε Mac app"}
              </span>
            </div>
          </div>
        </div>
        <div className="rb-actions">
          <button type="button" className="rb-btn" onClick={addBox}>
            <svg className="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg> Κουτάκι
          </button>
          <button type="button" className="rb-btn" onClick={() => setShowTelegram(true)}>
            <svg className="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.4-2.7a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.5c.1-.4.2-.8.2-1.2z" /></svg> Telegram
          </button>
          <button type="button" className="rb-btn primary" onClick={sendToTelegram}>
            <svg className="i" viewBox="0 0 24 24"><path d="M7 17L17 7" /><path d="M9 7h8v8" /></svg> Send to Telegram
          </button>
          <button type="button" className="rb-btn icon" title="Κλείσιμο" onClick={onClose}>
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
                <span className="rb-name">{textOf(selected, elements).slice(0, 36) || "Κουτάκι"}</span>
              </div>
              <label className="rb-field">
                <span>Πότε</span>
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
                <span>Επανάληψη</span>
                <select value={repeat} onChange={(e) => setRepeat(e.target.value as ReminderRepeat)}>
                  <option value="none">μία φορά</option>
                  <option value="daily">κάθε μέρα</option>
                  <option value="weekly">κάθε εβδομάδα</option>
                </select>
              </label>
              <label className="rb-check">
                <input type="checkbox" checked={withImage} onChange={(e) => setWithImage(e.target.checked)} />
                <span>
                  Στείλε και την <b>εικόνα</b> του κουτιού
                  <small>ό,τι έχεις ζωγραφίσει μέσα του</small>
                </span>
              </label>
              <div className="rb-row">
                <button type="button" className="rb-btn primary" onClick={setReminder}>
                  {current ? "Ενημέρωση" : "Βάλε reminder"}
                </button>
                {current && (
                  <button type="button" className="rb-btn" onClick={() => (patchSelected(null, DEFAULT_COLOR), setNote(null))}>
                    Αφαίρεση
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="rb-empty">
              <div className="rb-empty-icon">👆</div>
              Πάτα ένα κουτάκι (ή φτιάξε ένα με «＋ Κουτάκι») για να του βάλεις ώρα.
            </div>
          )}
        </div>

        <div className="rb-card">
          <div className="rb-card-title">Προγραμματισμένα ({reminders.length})</div>
          {reminders.length === 0 && <div className="rb-hint">Κανένα ακόμα.</div>}
          <ul className="rb-list">
            {reminders.map((r) => {
              const past = r.at < Date.now() && r.repeat === "none";
              return (
                <li key={r.id} className={past ? "is-past" : ""}>
                  <button type="button" className="rb-item" onClick={() => goTo(r.id)}>
                    <span className="rb-text">{r.text}</span>
                    <span className="rb-when">
                      {fmt(r.at)} · {past ? "στάλθηκε" : relative(r.at)}
                      {r.repeat !== "none" ? (r.repeat === "daily" ? " · ↻ μέρα" : " · ↻ εβδ.") : ""}
                      {r.withImage ? " · 🖼" : ""}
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

const Board = ({ onClose }: { onClose: () => void }) => {
  const [initial, setInitial] = useState<any | null | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef<{ e: readonly ExcalidrawElement[]; a: AppState; f: BinaryFiles } | null>(null);

  useEffect(() => {
    loadBoard().then((json) => {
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
    if (!l) {
      return;
    }
    latest.current = null;
    saveBoard(serializeAsJSON(l.e, l.a, l.f, "local"));
    const list = collectReminders(l.e);
    if (!list.some((r) => r.withImage)) {
      syncReminders(list);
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
            const blob = await exportScene({
              type: "png",
              data: { elements: content as any, appState: l.a as any, files: l.f },
              config: { maxWidthOrHeight: 1600, padding: 24, canvasBackgroundColor: "#ffffff" },
            });
            const b64 = await toBase64(blob);
            imageCache.current.set(r.id, { key, b64 });
            return { ...r, image: b64 };
          } catch (e) {
            console.warn("reminder image failed", e);
            return r;
          }
        }),
      );
      syncReminders(withPics);
    })();
  }, []);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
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
          theme={document.documentElement.classList.contains("dark") ? "dark" : "light"}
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

export const ReminderBoard = ({ onClose }: { onClose: () => void }) => (
  <div className="reminder-board">
    <Board onClose={onClose} />
  </div>
);
