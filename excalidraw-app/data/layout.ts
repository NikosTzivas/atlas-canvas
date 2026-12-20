/**
 * Movable interface. Toolbars, menus and panels can be dragged anywhere:
 *  - move the pointer over a toolbar or panel: a small grip appears on its top edge. Drag the grip.
 *  - "Move toolbars and panels" in Settings also outlines everything that can be moved.
 * Offsets are applied with the CSS `translate` property from one generated style sheet, so they
 * survive React re-rendering the elements. They are stored in localStorage.
 */
import { useSyncExternalStore } from "react";

const KEY = "atlas-layout-v1";

/** key -> CSS selector of what moves */
const TARGETS: Record<string, string> = {
  toolbar: ".exc-region-top-center > section",
  menu: ".exc-region-top-left-content",
  props: ".exc-region-center-left .exc-region-item--vertical > *",
  topbar: ".atlas-topbar",
  zoom: ".exc-region-bottom-left > .exc-region-row",
  help: ".exc-region-bottom-right > .exc-region-row",
};
const SELECTOR = Object.values(TARGETS).join(",");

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

const keyOf = (el: Element) => {
  for (const [k, sel] of Object.entries(TARGETS)) {
    if (el.matches(sel)) {
      return k;
    }
  }
  return null;
};

let drag: null | {
  key: string;
  el: HTMLElement;
  startX: number;
  startY: number;
  base: { x: number; y: number };
  rect: DOMRect;
} = null;

// ---- the grip: a small handle that appears over a movable element when the pointer is on it ----
let grip: HTMLDivElement | null = null;
let gripFor: HTMLElement | null = null;
let hideTimer = 0;

const ensureGrip = () => {
  if (!grip) {
    grip = document.createElement("div");
    grip.id = "atlas-grip";
    grip.setAttribute("role", "button");
    grip.setAttribute("aria-label", "Move");
    grip.title = "Drag to move";
    grip.innerHTML =
      '<svg viewBox="0 0 24 8" width="24" height="8" aria-hidden="true"><g fill="currentColor"><circle cx="4" cy="2" r="1.3"/><circle cx="9" cy="2" r="1.3"/><circle cx="14" cy="2" r="1.3"/><circle cx="19" cy="2" r="1.3"/><circle cx="4" cy="6" r="1.3"/><circle cx="9" cy="6" r="1.3"/><circle cx="14" cy="6" r="1.3"/><circle cx="19" cy="6" r="1.3"/></g></svg>';
    grip.addEventListener("pointerenter", () => window.clearTimeout(hideTimer));
    grip.addEventListener("pointerleave", scheduleHide);
    grip.addEventListener("pointerdown", onGripDown);
    document.body.appendChild(grip);
  }
  return grip;
};

const placeGrip = () => {
  if (!grip || !gripFor) {
    return;
  }
  const r = gripFor.getBoundingClientRect();
  const w = 44;
  const h = 16;
  const x = Math.min(Math.max(r.left + r.width / 2 - w / 2, 4), window.innerWidth - w - 4);
  // sits on the top edge; below the edge when the element touches the top of the window
  const y = r.top >= h + 2 ? r.top - h + 2 : r.top - 2 < 0 ? 2 : r.top - 2;
  grip.style.left = `${x}px`;
  grip.style.top = `${y}px`;
};

const showGrip = (el: HTMLElement) => {
  window.clearTimeout(hideTimer);
  gripFor = el;
  const g = ensureGrip();
  g.classList.add("is-on");
  placeGrip();
};

function scheduleHide() {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (!drag) {
      grip?.classList.remove("is-on");
      gripFor = null;
    }
  }, 350);
}

const onOver = (e: PointerEvent) => {
  if (drag || e.pointerType === "touch") {
    return;
  }
  const t = e.target as Element | null;
  if (!t || t === grip || grip?.contains(t)) {
    return;
  }
  const el = t.closest?.(SELECTOR) as HTMLElement | null;
  if (el && keyOf(el)) {
    showGrip(el);
  } else if (gripFor) {
    scheduleHide();
  }
};

function onGripDown(e: PointerEvent) {
  if (e.button !== 0 || !gripFor) {
    return;
  }
  const key = keyOf(gripFor);
  if (!key) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  drag = {
    key,
    el: gripFor,
    startX: e.clientX,
    startY: e.clientY,
    base: offsets[key] ?? { x: 0, y: 0 },
    rect: gripFor.getBoundingClientRect(),
  };
  grip?.setPointerCapture(e.pointerId);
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
  placeGrip();
};

const onUp = () => {
  if (!drag) {
    return;
  }
  drag = null;
  document.documentElement.classList.remove("atlas-dragging");
  save();
  scheduleHide();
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
  document.addEventListener("pointerover", onOver, true);
  document.addEventListener("pointermove", onMove, true);
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", onUp, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", placeGrip);
};
