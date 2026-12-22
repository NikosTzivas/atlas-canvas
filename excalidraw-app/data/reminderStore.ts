import type { ExcalidrawElement } from "@excalidraw/element/types";

export type ReminderData = {
  at: number;
  repeat: ReminderRepeat;
  withImage: boolean;
  /** send the picture as an untouched file (full quality) */
  original: boolean;
  /** what the message says; empty = the text of the box */
  title: string;
  body: string;
};

/** spaced repetition: the first message, then these many days after it */
export const SPACED_DAYS = [0, 1, 3, 7, 21];

/** when a spaced reminder fires next (null = all reviews are done) */
export const spacedNext = (at: number, now = Date.now()): { at: number; n: number } | null => {
  for (let n = 0; n < SPACED_DAYS.length; n++) {
    const t = at + SPACED_DAYS[n] * 86400000;
    if (t > now) {
      return { at: t, n: n + 1 };
    }
  }
  return null;
};

export const getReminder = (el: ExcalidrawElement): ReminderData | null => {
  const r = (el.customData as any)?.reminder;
  return r && Number.isFinite(r.at)
    ? {
        at: r.at,
        repeat: r.repeat === "daily" || r.repeat === "weekly" || r.repeat === "spaced" ? r.repeat : "none",
        withImage: !!r.withImage,
        original: r.original !== false,
        title: typeof r.title === "string" ? r.title.slice(0, 200) : "",
        body: typeof r.body === "string" ? r.body.slice(0, 3000) : "",
      }
    : null;
};

/** text of a box: its bound text, or the element's own text */
export const textOf = (el: ExcalidrawElement, all: readonly ExcalidrawElement[]) => {
  if (el.type === "text") {
    return el.text;
  }
  const bound = all.find(
    (e) => e.type === "text" && !e.isDeleted && e.containerId === el.id,
  );
  return bound && bound.type === "text" ? bound.text : "Reminder";
};

export const collectReminders = (
  elements: readonly ExcalidrawElement[],
): ReminderItem[] =>
  elements
    .filter((el) => !el.isDeleted)
    .flatMap((el) => {
      const r = getReminder(el);
      return r
        ? [
            {
              id: el.id,
              text: (r.title || textOf(el, elements)).replace(/\s+/g, " ").trim(),
              body: r.body,
              at: r.at,
              repeat: r.repeat,
              withImage: r.withImage,
              original: r.original,
            },
          ]
        : [];
    })
    .sort((a, b) => a.at - b.at);

export type BoardMeta = { id: string; name: string };
export type BoardIndex = { boards: BoardMeta[]; active: string };

/** the original canvas keeps its id (and its file), so nothing is lost when upgrading */
export const MAIN_BOARD = "main";
export const DEFAULT_BOARD_NAME = "Reminders";

const lsKey = (id: string) =>
  id === MAIN_BOARD ? "atlas-reminder-board" : `atlas-reminder-board:${id}`;
const LS_INDEX = "atlas-reminder-boards";

export const newBoardId = () =>
  `b${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`.replace(
    /[^a-z0-9]/g,
    "",
  );

export const loadBoard = async (id: string = MAIN_BOARD): Promise<string | null> => {
  if (window.atlas) {
    return window.atlas.board.load(id);
  }
  try {
    return localStorage.getItem(lsKey(id));
  } catch {
    return null;
  }
};

export const saveBoard = async (json: string, id: string = MAIN_BOARD) => {
  if (window.atlas) {
    await window.atlas.board.save(json, id);
    return;
  }
  try {
    localStorage.setItem(lsKey(id), json);
  } catch {
    // storage full / unavailable
  }
};

export const removeBoard = async (id: string) => {
  if (window.atlas) {
    await window.atlas.board.remove(id);
    return;
  }
  try {
    localStorage.removeItem(lsKey(id));
  } catch {
    // ignore
  }
};

const defaultIndex = (): BoardIndex => ({
  boards: [{ id: MAIN_BOARD, name: DEFAULT_BOARD_NAME }],
  active: MAIN_BOARD,
});

/** list of reminder canvases; a missing or broken index means "just the original canvas" */
export const loadIndex = async (): Promise<BoardIndex> => {
  let raw: string | null = null;
  try {
    raw = window.atlas ? await window.atlas.board.index() : localStorage.getItem(LS_INDEX);
  } catch {
    raw = null;
  }
  try {
    const d = raw ? JSON.parse(raw) : null;
    const boards: BoardMeta[] = (Array.isArray(d?.boards) ? d.boards : [])
      .filter((b: any) => b && typeof b.id === "string" && /^[a-z0-9-]{1,40}$/.test(b.id))
      .map((b: any) => ({ id: b.id, name: String(b.name || DEFAULT_BOARD_NAME).slice(0, 40) }));
    if (!boards.length) {
      return defaultIndex();
    }
    const active = boards.some((b) => b.id === d.active) ? d.active : boards[0].id;
    return { boards, active };
  } catch {
    return defaultIndex();
  }
};

export const saveIndex = async (index: BoardIndex) => {
  const json = JSON.stringify(index);
  try {
    if (window.atlas) {
      await window.atlas.board.saveIndex(json);
    } else {
      localStorage.setItem(LS_INDEX, json);
    }
  } catch (error) {
    console.warn("saving the canvas list failed", error);
  }
};

/** number of reminders inside a saved canvas, for the badge on its tab */
export const countReminders = (json: string | null): number => {
  try {
    const d = json ? JSON.parse(json) : null;
    return Array.isArray(d?.elements) ? collectReminders(d.elements).length : 0;
  } catch {
    return 0;
  }
};

/** canvases removed in this session: a late save of one must not bring it back */
const deletedBoards = new Set<string>();
export const markBoardDeleted = (id: string) => void deletedBoards.add(id);
export const isBoardDeleted = (id: string) => deletedBoards.has(id);

export const syncReminders = async (
  list: ReminderItem[],
  board: string = MAIN_BOARD,
  label: string = "",
) => {
  try {
    await window.atlas?.reminders.sync(list, board, label);
  } catch (error) {
    console.warn("reminder sync failed", error);
  }
};

/** The box a reminder belongs to: a bound text counts as its container. */
export const targetOf = (el: ExcalidrawElement, all: readonly ExcalidrawElement[]) => {
  if (el.type === "text" && el.containerId) {
    return all.find((e) => e.id === el.containerId && !e.isDeleted) ?? el;
  }
  return el;
};

/** Everything that lies inside the reminder's box (plus the box itself), for the picture. */
export const contentOf = (box: ExcalidrawElement, all: readonly ExcalidrawElement[]) => {
  const x2 = box.x + box.width;
  const y2 = box.y + box.height;
  return all.filter((e) => {
    if (e.isDeleted) {
      return false;
    }
    if (e.id === box.id || (e.type === "text" && e.containerId === box.id)) {
      return true;
    }
    const cx = e.x + e.width / 2;
    const cy = e.y + e.height / 2;
    return cx >= box.x && cx <= x2 && cy >= box.y && cy <= y2;
  });
};
