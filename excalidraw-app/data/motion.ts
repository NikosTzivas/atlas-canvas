/**
 * Small DOM-level effects that don't belong to any one component:
 *  - click ripple on every button-like control
 *  - a thin progress bar at the top of the window while something is busy
 * Both honour the "Animations" setting (data-motion-level on <html>) and prefers-reduced-motion.
 */
import { getSettings } from "./settings";
import { subscribeAutosave } from "./autosaveStatus";

const SELECTOR = [
  ".excalidraw button",
  ".excalidraw .ToolIcon__icon",
  ".excalidraw .dropdown-menu-item",
  ".excalidraw .context-menu-item",
  ".excalidraw .sidebar-tab-trigger",
  ".reminder-board button",
  ".atlas-settings button",
  ".projects-panel button",
  ".excalidraw label.ToolIcon",
].join(",");

const motionOn = () =>
  getSettings().motionLevel === "full" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let host: HTMLDivElement | null = null;
const getHost = () => {
  if (!host) {
    host = document.createElement("div");
    host.id = "atlas-ripples";
    host.setAttribute("aria-hidden", "true");
    document.body.appendChild(host);
  }
  return host;
};

const onPointerDown = (e: PointerEvent) => {
  if (e.button !== 0 || !motionOn()) {
    return;
  }
  const target = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
  if (!target || (target as HTMLButtonElement).disabled) {
    return;
  }
  const r = target.getBoundingClientRect();
  if (r.width < 12 || r.height < 12 || r.width > 520) {
    return;
  }
  const radius = getComputedStyle(target).borderRadius || "8px";
  const clip = document.createElement("div");
  clip.className = "atlas-ripple-clip";
  Object.assign(clip.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: radius,
  });
  const dot = document.createElement("span");
  const size = Math.hypot(r.width, r.height) * 2;
  Object.assign(dot.style, {
    left: `${e.clientX - r.left - size / 2}px`,
    top: `${e.clientY - r.top - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  clip.appendChild(dot);
  getHost().appendChild(clip);
  window.setTimeout(() => clip.remove(), 620);
};

// ---- busy bar ----
let bar: HTMLDivElement | null = null;
let count = 0;
let hideTimer = 0;

const ensureBar = () => {
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "atlas-busy-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-hidden", "true");
    bar.innerHTML = "<i></i>";
    document.body.appendChild(bar);
  }
  return bar;
};

export const beginBusy = () => {
  count += 1;
  window.clearTimeout(hideTimer);
  ensureBar().classList.add("is-on");
};

export const endBusy = () => {
  count = Math.max(0, count - 1);
  if (count === 0) {
    hideTimer = window.setTimeout(() => bar?.classList.remove("is-on"), 220);
  }
};

export const withBusy = async <T>(fn: () => Promise<T>): Promise<T> => {
  beginBusy();
  try {
    return await fn();
  } finally {
    endBusy();
  }
};

let started = false;
export const startMotion = () => {
  if (started || typeof document === "undefined") {
    return;
  }
  started = true;
  document.addEventListener("pointerdown", onPointerDown, true);
  let busyForSave = false;
  subscribeAutosave((s) => {
    const want = s === "saving";
    if (want && !busyForSave) {
      busyForSave = true;
      beginBusy();
    } else if (!want && busyForSave) {
      busyForSave = false;
      endBusy();
    }
  });
};
