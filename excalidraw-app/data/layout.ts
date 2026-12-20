/**
 * Movable interface. The drawing toolbar and the left properties panel can be dragged anywhere.
 * Each has a drag handle built into the bar itself (dots at the left end of the toolbar, a strip along
 * the top of the panel). Only the handle starts a drag, so normal clicks are never affected.
 * "Edit layout" in Settings also outlines everything that can be moved.
 * Offsets are applied with the CSS `translate` property from one generated style sheet, so they
 * survive React re-rendering the elements. They are stored in localStorage.
 */
import { useSyncExternalStore } from "react";

const KEY = "atlas-layout-v1";

/** key -> CSS selector of what moves */
const TARGETS: Record<string, string> = {
  toolbar: ".exc-region-top-center > section",
  props: ".exc-region-center-left .exc-region-item--vertical > *",
};

/** where the handle is built in, per target: the visible card inside the target */
const HOSTS: Record<string, { host: string; kind: "v" | "h" }> = {
  toolbar: { host: ".exc-region-top-center > section .App-toolbar", kind: "v" },
  props: { host: ".exc-region-center-left .App-menu__left", kind: "h" },
};

type Offsets = Record<string, { x: number; y: number }>;

let offsets: Offsets = {};
try {
  const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(TARGETS)) {
      const v = raw[k];
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
        offsets[k] = { x: v.x, y: v.y };
      }
    }
  }
} catch {
  offsets = {};
}

let editing = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let sheet: HTMLStyleElement | null = null;
const render = () => {
  if (!sheet) {
    sheet = document.createElement("style");
    sheet.id = "atlas-layout-style";
    document.head.appendChild(sheet);
  }
  sheet.textContent = Object.entries(offsets)
    .map(([k, o]) => `${TARGETS[k]}{translate:${o.x}px ${o.y}px}`)
    .join("\n");
};

const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(offsets));
  } catch {
    // storage unavailable
  }
};

export const resetLayout = () => {
  offsets = {};
  save();
  render();
  emit();
};

export const isLayoutEditing = () => editing;
export const setLayoutEditing = (on: boolean) => {
  editing = on;
  document.documentElement.dataset.layoutEdit = on ? "on" : "off";
  emit();
};

export const useLayoutEditing = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => editing,
  );

let drag: null | {
  key: string;
  el: HTMLElement;
  startX: number;
  startY: number;
  base: { x: number; y: number };
  rect: DOMRect;
} = null;

const DOTS = (cols: number, rows: number) => {
  const c = [];
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      c.push(`<circle cx="${3 + k * 5}" cy="${3 + r * 5}" r="1.3"/>`);
    }
  }
  return `<svg viewBox="0 0 ${cols * 5 + 1} ${rows * 5 + 1}" width="${cols * 5 + 1}" height="${rows * 5 + 1}" aria-hidden="true"><g fill="currentColor">${c.join("")}</g></svg>`;
};

/** put one handle inside each bar that does not have it yet (React may re-create the bars) */
const ensureHandles = () => {
  for (const [key, cfg] of Object.entries(HOSTS)) {
    const host = document.querySelector<HTMLElement>(cfg.host);
    if (!host || host.querySelector(":scope > .atlas-handle")) {
      continue;
    }
    const h = document.createElement("div");
    h.className = `atlas-handle atlas-handle--${cfg.kind}`;
    h.dataset.key = key;
    h.title = "Drag to move";
    h.setAttribute("role", "button");
    h.setAttribute("aria-label", "Move");
    h.innerHTML = cfg.kind === "v" ? DOTS(2, 4) : DOTS(7, 2);
    h.addEventListener("pointerdown", onHandleDown);
    host.insertBefore(h, host.firstChild);
  }
};

function onHandleDown(e: PointerEvent) {
  const handle = e.currentTarget as HTMLElement;
  const key = handle.dataset.key || "";
  const el = document.querySelector<HTMLElement>(TARGETS[key] || "");
  if (e.button !== 0 || !el) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  drag = {
    key,
    el,
    startX: e.clientX,
    startY: e.clientY,
    base: offsets[key] ?? { x: 0, y: 0 },
    rect: el.getBoundingClientRect(),
  };
  handle.setPointerCapture(e.pointerId);
  document.documentElement.classList.add("atlas-dragging");
}

const onMove = (e: PointerEvent) => {
  if (!drag) {
    return;
  }
  const m = 24;
  let dx = e.clientX - drag.startX;
  let dy = e.clientY - drag.startY;
  // keep at least a corner of the element inside the window
  const r = drag.rect;
  dx = Math.min(Math.max(dx, m - r.right), window.innerWidth - m - r.left);
  dy = Math.min(Math.max(dy, m - r.bottom), window.innerHeight - m - r.top);
  offsets[drag.key] = { x: Math.round(drag.base.x + dx), y: Math.round(drag.base.y + dy) };
  render();
};

const onUp = () => {
  if (!drag) {
    return;
  }
  drag = null;
  document.documentElement.classList.remove("atlas-dragging");
  save();
};

const onKey = (e: KeyboardEvent) => {
  if (e.key === "Escape" && editing) {
    setLayoutEditing(false);
  }
};

let started = false;
export const startLayout = () => {
  if (started || typeof document === "undefined") {
    return;
  }
  started = true;
  render();
  document.documentElement.dataset.layoutEdit = "off";
  let queued = false;
  const schedule = () => {
    if (queued) {
      return;
    }
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      ensureHandles();
    });
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", onUp, true);
  document.addEventListener("keydown", onKey, true);
};
