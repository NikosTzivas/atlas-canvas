import type { ExcalidrawElement } from "@excalidraw/element/types";

export type ReminderData = { at: number; repeat: ReminderRepeat; withImage: boolean };

export const getReminder = (el: ExcalidrawElement): ReminderData | null => {
  const r = (el.customData as any)?.reminder;
  return r && Number.isFinite(r.at)
    ? {
        at: r.at,
        repeat: r.repeat === "daily" || r.repeat === "weekly" ? r.repeat : "none",
        withImage: !!r.withImage,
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
        ? [{ id: el.id, text: textOf(el, elements).replace(/\s+/g, " ").trim(), at: r.at, repeat: r.repeat, withImage: r.withImage }]
        : [];
    })
    .sort((a, b) => a.at - b.at);

const LS_KEY = "atlas-reminder-board";

export const loadBoard = async (): Promise<string | null> => {
  if (window.atlas) {
    return window.atlas.board.load();
  }
  try {
    return localStorage.getItem(LS_KEY);
  } catch {
    return null;
  }
};

export const saveBoard = async (json: string) => {
  if (window.atlas) {
    await window.atlas.board.save(json);
    return;
  }
  try {
    localStorage.setItem(LS_KEY, json);
  } catch {
    // storage full / unavailable
  }
};

export const syncReminders = async (list: ReminderItem[]) => {
  try {
    await window.atlas?.reminders.sync(list);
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
