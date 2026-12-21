import { useSyncExternalStore } from "react";

import { contrast, isHex, mix, readableOn } from "./colors";
import { getTheme } from "./themes";

import type { ThemeBase } from "./themes";

export type LangPref = "auto" | "el" | "en";
export type MotionLevel = "full" | "reduced" | "off";
export type WashEffect = "drift" | "liquid" | "waves" | "pulse";
export type MinimapSize = "m" | "l" | "xl";

export interface WashPalette {
  name: string;
  still: [string, string];
  vivid: [string, string];
  dark: [string, string];
  base: string;
}

/** First six are the Backup Drop palettes, the rest are extra. "theme" follows the accent colour. */
export const WASH_PALETTES: Record<string, WashPalette | { name: string }> = {
  none: { name: "None" },
  theme: { name: "From theme" },
  mist: { name: "Mist", still: ["#b8c6e6", "#d9c8ec"], vivid: ["#7c93ff", "#c77dff"], dark: ["#3a4a86", "#5a3f8a"], base: "#eef1f6" },
  sky: { name: "Sky", still: ["#9fd0f5", "#c3d4f7"], vivid: ["#38b6ff", "#6c7cff"], dark: ["#1d6aa6", "#3a52b0"], base: "#eef4fa" },
  mint: { name: "Mint", still: ["#a6e3cc", "#bfe6ef"], vivid: ["#1fd6a0", "#2bb8e8"], dark: ["#17856a", "#1c7a96"], base: "#eef7f3" },
  rose: { name: "Rose", still: ["#f2b8cf", "#e4c6f0"], vivid: ["#ff6fa5", "#b86cf0"], dark: ["#a8386a", "#7a3fa0"], base: "#f9eff3" },
  sand: { name: "Sand", still: ["#f0d6a8", "#f2c4b4"], vivid: ["#ffb43a", "#ff7a59"], dark: ["#9a7226", "#9a4a36"], base: "#f8f3ea" },
  stone: { name: "Stone", still: ["#c4cad6", "#d6d9e0"], vivid: ["#7d8aa8", "#a3adc4"], dark: ["#3f4960", "#30384a"], base: "#f0f1f4" },
  aurora: { name: "Aurora", still: ["#a7ead2", "#c7b8f2"], vivid: ["#2de2a6", "#8b5cf6"], dark: ["#14775a", "#4b3a9a"], base: "#eef6f4" },
  sunset: { name: "Sunset", still: ["#f7c1a6", "#f1a9c4"], vivid: ["#ff8a3d", "#ff3d81"], dark: ["#9a4a1f", "#8f2a57"], base: "#fbf0ea" },
  ocean: { name: "Ocean", still: ["#8fd3e8", "#9db7f0"], vivid: ["#12c2e9", "#4361ee"], dark: ["#0f6a85", "#2a3f9a"], base: "#ecf5f9" },
  forest: { name: "Forest", still: ["#b5dba0", "#9fd6c0"], vivid: ["#5ccf3f", "#1fbf8f"], dark: ["#2d7a1f", "#157a5c"], base: "#f0f6ec" },
  lavender: { name: "Lavender", still: ["#d3c4f2", "#e8c4ee"], vivid: ["#9b6cff", "#e056fd"], dark: ["#5a3f9a", "#8a3f9a"], base: "#f4f0fa" },
  peach: { name: "Peach", still: ["#fbd0b5", "#fbe2a8"], vivid: ["#ff9a62", "#ffcf4a"], dark: ["#a05a2a", "#9a7a1f"], base: "#fcf3ec" },
  graphite: { name: "Graphite", still: ["#c9ccd1", "#b8bcc4"], vivid: ["#8b929e", "#5d6470"], dark: ["#3a3f48", "#2a2e36"], base: "#eff0f2" },
  candy: { name: "Candy", still: ["#f9c3e3", "#bfe4fb"], vivid: ["#ff5fc8", "#3dc7ff"], dark: ["#9a2f78", "#1f6f9a"], base: "#fbf0f8" },
  ember: { name: "Ember", still: ["#f4b8a6", "#f6d28f"], vivid: ["#ff5a36", "#ffb020"], dark: ["#9a2f1a", "#9a6a10"], base: "#fbeeea" },
};

export interface Settings {
  lang: LangPref;
  themeId: string;
  custom: { light: ThemeBase; dark: ThemeBase };
  glass: boolean;
  wash: {
    palette: string;
    motion: "still" | "moving";
    effect: WashEffect;
    speed: number;
    strength: number;
    /** also tint the drawing area (overlay, never saved into the file) */
    canvas: boolean;
  };
  motionLevel: MotionLevel;
  radius: number;
  density: "compact" | "comfortable";
  minimapSize: MinimapSize;
  /** write changes to the file automatically */
  autosave: boolean;
  /** read the text inside images so search can find it */
  ocr: boolean;
}

const DEFAULTS: Settings = {
  lang: "auto",
  themeId: "atlas",
  custom: { light: { ...getTheme("atlas").light }, dark: { ...getTheme("atlas").dark } },
  glass: false,
  wash: { palette: "none", motion: "still", effect: "liquid", speed: 3, strength: 3, canvas: false },
  motionLevel: "full",
  radius: 12,
  density: "comfortable",
  minimapSize: "l",
  autosave: true,
  ocr: true,
};

const KEY = "atlas-settings-v1";

const readStored = (): Settings => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw || typeof raw !== "object") {
      return structuredClone(DEFAULTS);
    }
    const base = structuredClone(DEFAULTS);
    const okBase = (b: any, d: ThemeBase): ThemeBase => ({
      accent: isHex(b?.accent) ? b.accent : d.accent,
      accent2: isHex(b?.accent2) ? b.accent2 : d.accent2,
      bg: isHex(b?.bg) ? b.bg : d.bg,
      surface: isHex(b?.surface) ? b.surface : d.surface,
      text: isHex(b?.text) ? b.text : d.text,
    });
    const n = (v: any, d: number) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : d);
    return {
      lang: ["auto", "el", "en"].includes(raw.lang) ? raw.lang : base.lang,
      themeId: typeof raw.themeId === "string" ? raw.themeId : base.themeId,
      custom: {
        light: okBase(raw.custom?.light, base.custom.light),
        dark: okBase(raw.custom?.dark, base.custom.dark),
      },
      glass: !!raw.glass,
      wash: {
        palette: raw.wash?.palette in WASH_PALETTES ? raw.wash.palette : "none",
        motion: raw.wash?.motion === "moving" ? "moving" : "still",
        effect: ["drift", "liquid", "waves", "pulse"].includes(raw.wash?.effect) ? raw.wash.effect : "liquid",
        speed: n(raw.wash?.speed, 3),
        strength: n(raw.wash?.strength, 3),
        canvas: !!raw.wash?.canvas,
      },
      motionLevel: ["full", "reduced", "off"].includes(raw.motionLevel) ? raw.motionLevel : "full",
      radius: Number.isFinite(raw.radius) ? Math.min(20, Math.max(0, raw.radius)) : base.radius,
      density: raw.density === "compact" ? "compact" : "comfortable",
      minimapSize: ["m", "l", "xl"].includes(raw.minimapSize) ? raw.minimapSize : base.minimapSize,
      autosave: raw.autosave !== false,
      ocr: raw.ocr !== false,
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
};

let state: Settings = readStored();
let effectiveDark = false;
const listeners = new Set<() => void>();

export const getSettings = () => state;
export const getDefaults = () => structuredClone(DEFAULTS);

export const baseFor = (s: Settings, dark: boolean): ThemeBase => {
  if (s.themeId === "custom") {
    return dark ? s.custom.dark : s.custom.light;
  }
  const t = getTheme(s.themeId);
  return dark ? t.dark : t.light;
};

/** Everything the UI needs, derived from five colours. */
export const deriveTokens = (b: ThemeBase, dark: boolean): Record<string, string> => {
  const { surface, text, bg, accent } = b;
  const m = (t: number) => mix(surface, text, t);
  const accentHover = dark ? mix(accent, "#ffffff", 0.14) : mix(accent, "#000000", 0.12);
  return {
    "--bg": bg,
    "--surface": surface,
    "--surface-2": m(0.03),
    "--line": m(dark ? 0.13 : 0.1),
    "--line-2": m(dark ? 0.2 : 0.18),
    "--line-3": m(dark ? 0.3 : 0.28),
    "--hover": m(dark ? 0.08 : 0.06),
    "--press": m(dark ? 0.12 : 0.1),
    "--text": text,
    "--muted": m(0.62),
    "--faint": m(0.42),
    "--accent": accent,
    "--accent-2": b.accent2,
    "--accent-hover": accentHover,
    "--accent-ink": readableOn(accent),
    "--ok": dark ? "#34d399" : "#0f9d6b",
    "--warn": dark ? "#e9b44c" : "#a8700f",
    "--bad": dark ? "#f0707b" : "#d23f4c",
    "--info": dark ? "#53a9ec" : "#2878cc",
    "--pre": m(0.75),
    "--scrim": dark ? "rgba(0,0,0,.55)" : "rgba(20,30,40,.38)",
    "--shadow": dark ? "0 24px 60px rgba(0,0,0,.5)" : "0 24px 60px rgba(20,30,40,.22)",
  };
};

/** Lowest contrast between text and surface, shown as a warning in the editor */
export const contrastOf = (b: ThemeBase) => contrast(b.text, b.surface);

const applied = new Set<string>();

export const applySettings = () => {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  const s = state;
  const dark = effectiveDark;
  const tokens = deriveTokens(baseFor(s, dark), dark);
  for (const [k, v] of Object.entries(tokens)) {
    root.style.setProperty(k, v);
    applied.add(k);
  }
  root.style.setProperty("--atlas-radius", `${s.radius}px`);
  const mm = { m: [200, 140], l: [320, 220], xl: [480, 320] }[s.minimapSize];
  root.style.setProperty("--atlas-minimap-w", `${mm[0]}px`);
  root.style.setProperty("--atlas-minimap-h", `${mm[1]}px`);
  root.style.setProperty("--atlas-pad", s.density === "compact" ? "0.78" : "1");
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.glass = s.glass ? "on" : "off";
  root.dataset.motionLevel = s.motionLevel;
  root.dataset.density = s.density;

  // wash colours
  const raw = WASH_PALETTES[s.wash.palette];
  let wash: WashPalette | null = null;
  if (s.wash.palette === "theme") {
    const b = baseFor(s, dark);
    wash = {
      name: "From theme",
      still: [mix(b.accent, "#ffffff", 0.6), mix(b.accent2, "#ffffff", 0.6)],
      vivid: [b.accent, b.accent2],
      dark: [mix(b.accent, "#000000", 0.45), mix(b.accent2, "#000000", 0.45)],
      base: mix(b.bg, b.accent, 0.05),
    };
  } else if (s.wash.palette !== "none") {
    wash = raw as WashPalette;
  }
  root.dataset.wash = wash ? "on" : "off";
  root.dataset.motion = s.wash.motion;
  root.dataset.effect = s.wash.effect;
  root.dataset.washCanvas = wash && s.wash.canvas ? "on" : "off";
  if (wash) {
    const pair = dark ? wash.dark : s.wash.motion === "moving" ? wash.vivid : wash.still;
    root.style.setProperty("--gc1", pair[0]);
    root.style.setProperty("--gc2", pair[1]);
    root.style.setProperty("--gbase", dark ? tokens["--bg"] : wash.base);
  }
  root.style.setProperty("--gspeed", String([2.4, 1.6, 1, 0.62, 0.38][s.wash.speed - 1]));
  root.style.setProperty("--gint", String([0.3, 0.5, 0.72, 0.88, 1][s.wash.strength - 1]));
};

const emit = () => {
  applySettings();
  listeners.forEach((l) => l());
};

export const updateSettings = (patch: Partial<Settings> | ((s: Settings) => Settings)) => {
  state = typeof patch === "function" ? patch(state) : { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage unavailable: the change still applies for this session
  }
  emit();
};

export const resetSettings = () => updateSettings(() => structuredClone(DEFAULTS));

/** called by the app whenever Excalidraw's light/dark theme changes */
export const setEffectiveDark = (dark: boolean) => {
  if (dark !== effectiveDark) {
    effectiveDark = dark;
    emit();
  }
};
export const isEffectiveDark = () => effectiveDark;

/** plain (non-React) subscription */
export const subscribeSettings = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useSettings = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );

// ---- import / export of a theme ----
export const exportTheme = (name: string) =>
  JSON.stringify({ atlasTheme: 1, name, light: baseFor(state, false), dark: baseFor(state, true) }, null, 2);

export const importTheme = (json: string) => {
  const data = JSON.parse(json);
  if (data?.atlasTheme !== 1) {
    throw new Error("not an Atlas theme file");
  }
  const ok = (b: any) =>
    ["accent", "accent2", "bg", "surface", "text"].every((k) => isHex(b?.[k]));
  if (!ok(data.light) || !ok(data.dark)) {
    throw new Error("theme file has invalid colours");
  }
  updateSettings((s) => ({
    ...s,
    themeId: "custom",
    custom: { light: data.light, dark: data.dark },
  }));
};

applySettings();
