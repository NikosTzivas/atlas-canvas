import { hsl, mix } from "./colors";

/** The five colours a theme is made of. Everything else (borders, hover, muted text…) is derived. */
export interface ThemeBase {
  accent: string;
  accent2: string;
  bg: string;
  surface: string;
  text: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  group: string;
  light: ThemeBase;
  dark: ThemeBase;
}

export const THEME_GROUPS = [
  "Atlas",
  "Popular",
  "Classic",
  "Tinted",
  "Soft",
  "Vivid",
  "Deep",
  "Mono",
] as const;

const HUES: [number, string][] = [
  [0, "Red"], [10, "Scarlet"], [20, "Vermilion"], [30, "Orange"], [40, "Amber"], [50, "Gold"],
  [60, "Lemon"], [70, "Lime"], [80, "Chartreuse"], [90, "Pear"], [100, "Fern"], [110, "Green"],
  [120, "Clover"], [130, "Emerald"], [140, "Jade"], [150, "Spring"], [160, "Mint"], [170, "Aqua"],
  [180, "Teal"], [190, "Cyan"], [200, "Cerulean"], [210, "Sky"], [220, "Azure"], [230, "Blue"],
  [240, "Cobalt"], [250, "Indigo"], [260, "Iris"], [270, "Violet"], [280, "Purple"], [290, "Orchid"],
  [300, "Magenta"], [310, "Fuchsia"], [320, "Pink"], [330, "Rose"], [340, "Raspberry"], [350, "Crimson"],
];

interface Style {
  name: string;
  /** accent saturation, accent lightness (light mode / dark mode) */
  sat: number;
  lLight: number;
  lDark: number;
  /** saturation of the neutral surfaces */
  tint: number;
  /** dark background lightness */
  darkBg: number;
}

const STYLES: Style[] = [
  { name: "Classic", sat: 62, lLight: 40, lDark: 62, tint: 7, darkBg: 7 },
  { name: "Tinted", sat: 58, lLight: 42, lDark: 64, tint: 22, darkBg: 9 },
  { name: "Soft", sat: 40, lLight: 48, lDark: 70, tint: 14, darkBg: 11 },
  { name: "Vivid", sat: 88, lLight: 45, lDark: 60, tint: 9, darkBg: 6 },
  { name: "Deep", sat: 55, lLight: 34, lDark: 56, tint: 30, darkBg: 12 },
  { name: "Mono", sat: 16, lLight: 34, lDark: 74, tint: 5, darkBg: 8 },
];

const family = (h: number, s: Style): { light: ThemeBase; dark: ThemeBase } => ({
  light: {
    accent: hsl(h, s.sat, s.lLight),
    accent2: hsl((h + 40) % 360, s.sat, s.lLight + 6),
    bg: hsl(h, s.tint, 95.5),
    surface: hsl(h, Math.min(s.tint, 30) * 0.5, 99.4),
    text: hsl(h, 22, 12),
  },
  dark: {
    accent: hsl(h, s.sat, s.lDark),
    accent2: hsl((h + 40) % 360, s.sat, s.lDark + 4),
    bg: hsl(h, s.tint, s.darkBg),
    surface: hsl(h, s.tint, s.darkBg + 3.6),
    text: hsl(h, 14, 92),
  },
});

const curated = (
  id: string,
  name: string,
  accent: string,
  accent2: string,
  light: [string, string, string],
  dark: [string, string, string],
): ThemePreset => ({
  id,
  name,
  group: "Popular",
  light: { accent: mix(accent, "#000000", 0.12), accent2, bg: light[0], surface: light[1], text: light[2] },
  dark: { accent, accent2, bg: dark[0], surface: dark[1], text: dark[2] },
});

/** Palettes inspired by well-known editor themes (colours only, no affiliation). */
const POPULAR: ThemePreset[] = [
  curated("nord", "Nord", "#88c0d0", "#81a1c1", ["#e5e9f0", "#eceff4", "#2e3440"], ["#2e3440", "#3b4252", "#eceff4"]),
  curated("dracula", "Dracula", "#bd93f9", "#ff79c6", ["#f1eef8", "#fbfaff", "#282a36"], ["#282a36", "#343746", "#f8f8f2"]),
  curated("solarized", "Solarized", "#268bd2", "#2aa198", ["#eee8d5", "#fdf6e3", "#073642"], ["#002b36", "#073642", "#eee8d5"]),
  curated("gruvbox", "Gruvbox", "#fabd2f", "#fe8019", ["#ebdbb2", "#fbf1c7", "#3c3836"], ["#282828", "#32302f", "#ebdbb2"]),
  curated("monokai", "Monokai", "#a6e22e", "#66d9ef", ["#f1f0e8", "#fbfbf6", "#272822"], ["#272822", "#31322b", "#f8f8f2"]),
  curated("tokyo-night", "Tokyo Night", "#7aa2f7", "#bb9af7", ["#e1e2e7", "#eceef5", "#343b58"], ["#1a1b26", "#24283b", "#c0caf5"]),
  curated("one-dark", "One Dark", "#61afef", "#c678dd", ["#eaeaeb", "#fafafa", "#383a42"], ["#21252b", "#282c34", "#abb2bf"]),
  curated("catppuccin", "Catppuccin", "#cba6f7", "#89b4fa", ["#e6e9ef", "#eff1f5", "#4c4f69"], ["#1e1e2e", "#313244", "#cdd6f4"]),
  curated("rose-pine", "Rosé Pine", "#ebbcba", "#c4a7e7", ["#faf4ed", "#fffaf3", "#575279"], ["#191724", "#1f1d2e", "#e0def4"]),
  curated("github", "GitHub", "#2f81f7", "#a371f7", ["#f6f8fa", "#ffffff", "#1f2328"], ["#0d1117", "#161b22", "#e6edf3"]),
  curated("ayu", "Ayu", "#ffb454", "#39bae6", ["#f0f0f0", "#fafafa", "#575f66"], ["#0b0e14", "#11151c", "#bfbdb6"]),
  curated("material", "Material", "#80cbc4", "#82aaff", ["#eceff1", "#fafafa", "#263238"], ["#263238", "#2e3c43", "#eeffff"]),
  curated("everforest", "Everforest", "#a7c080", "#7fbbb3", ["#efebd4", "#fdf6e3", "#5c6a72"], ["#2d353b", "#343f44", "#d3c6aa"]),
  curated("kanagawa", "Kanagawa", "#7e9cd8", "#957fb8", ["#e7dba0", "#f2ecbc", "#545464"], ["#1f1f28", "#2a2a37", "#dcd7ba"]),
  curated("paper", "Paper", "#a0522d", "#6b8e23", ["#efe6d2", "#f8f1e0", "#3b3228"], ["#26211b", "#2f2923", "#e8dcc4"]),
  curated("high-contrast", "High contrast", "#ffd400", "#00e5ff", ["#ffffff", "#ffffff", "#000000"], ["#000000", "#0a0a0a", "#ffffff"]),
];

const ATLAS: ThemePreset = {
  id: "atlas",
  name: "Atlas",
  group: "Atlas",
  light: { accent: "#0f9d6b", accent2: "#22b8cf", bg: "#f3f5f7", surface: "#ffffff", text: "#17202a" },
  dark: { accent: "#34d399", accent2: "#22b8cf", bg: "#0b0f12", surface: "#11161b", text: "#e7edf1" },
};

const GENERATED: ThemePreset[] = HUES.flatMap(([h, hue]) =>
  STYLES.map((s) => ({
    id: `${hue.toLowerCase()}-${s.name.toLowerCase()}`,
    name: `${hue} · ${s.name}`,
    group: s.name,
    ...family(h, s),
  })),
);

export const THEMES: ThemePreset[] = [ATLAS, ...POPULAR, ...GENERATED];

const byId = new Map(THEMES.map((t) => [t.id, t]));
export const getTheme = (id: string) => byId.get(id) ?? ATLAS;
