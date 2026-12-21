import clsx from "clsx";
import { useEffect, useMemo, useRef, useState } from "react";

import { contrast, isHex } from "../data/colors";
import { tr, useLang } from "../data/i18n";
import { useOcrStatus } from "../data/ocr";
import {
  WASH_PALETTES,
  baseFor,
  exportTheme,
  getDefaults,
  importTheme,
  isEffectiveDark,
  resetSettings,
  updateSettings,
  useSettings,
} from "../data/settings";
import { THEMES, THEME_GROUPS, getTheme } from "../data/themes";

import { resetLayout, setLayoutEditing, useLayoutEditing } from "../data/layout";
import { TelegramSettings } from "./TelegramSettings";
import { WashLayer } from "./WashLayer";

import type { ThemeBase } from "../data/themes";
import type { MinimapSize, WashEffect } from "../data/settings";

import "./SettingsDialog.scss";

type Tab = "appearance" | "effects" | "language" | "canvas" | "telegram";

const TABS: { id: Tab; label: () => string }[] = [
  { id: "appearance", label: () => tr("Appearance") },
  { id: "effects", label: () => tr("Glass and motion") },
  { id: "language", label: () => tr("Language") },
  { id: "canvas", label: () => tr("Canvas") },
  { id: "telegram", label: () => tr("Telegram") },
];

const COLOR_FIELDS: { key: keyof ThemeBase; label: () => string }[] = [
  { key: "accent", label: () => tr("Accent") },
  { key: "accent2", label: () => tr("Accent 2") },
  { key: "bg", label: () => tr("Background") },
  { key: "surface", label: () => tr("Surface") },
  { key: "text", label: () => tr("Text") },
];

const ocrHint = (o: { enabled: boolean; total: number; done: number; error: string | null }, t: (s: string) => string) => {
  if (o.error) {
    return `${t("The reader could not start")}: ${o.error}`;
  }
  const base = t("Reads text in the background so search finds it in screenshots and photos. Runs on this computer only.");
  return o.enabled && o.total ? `${base} ${o.done} / ${o.total}` : base;
};

export const Switch = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={clsx("as-switch", on && "is-on")} onClick={() => onChange(!on)}>
    <span />
  </button>
);

export const Row = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <div className="as-row">
    <div className="as-row__text">
      <div className="as-row__title">{title}</div>
      {hint && <div className="as-row__hint">{hint}</div>}
    </div>
    <div className="as-row__ctl">{children}</div>
  </div>
);

const Seg = <T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <div className="as-seg" role="radiogroup">
    {options.map(([v, label]) => (
      <button key={v} type="button" role="radio" aria-checked={value === v} className={clsx(value === v && "is-on")} onClick={() => onChange(v)}>
        {label}
      </button>
    ))}
  </div>
);

const Slider = ({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) => (
  <input className="as-range" type="range" min={min} max={max} step={1} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
);

const AppearanceTab = ({ appTheme, setAppTheme }: { appTheme: string; setAppTheme: (t: any) => void }) => {
  const s = useSettings();
  const dark = isEffectiveDark();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string>("All");
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const [all, setAll] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return THEMES.filter((t) => (group === "All" || t.group === group) && (!q || t.name.toLowerCase().includes(q)));
  }, [query, group]);

  const cur = baseFor(s, dark);
  const ratio = contrast(cur.text, cur.surface);
  const editing = s.custom[dark ? "dark" : "light"];

  const setColor = (key: keyof ThemeBase, value: string) => {
    if (!isHex(value)) {
      return;
    }
    updateSettings((st) => ({
      ...st,
      themeId: "custom",
      custom: { ...st.custom, [dark ? "dark" : "light"]: { ...(st.themeId === "custom" ? st.custom[dark ? "dark" : "light"] : baseFor(st, dark)), [key]: value } },
    }));
  };

  const startFromPreset = () =>
    updateSettings((st) => {
      const t = st.themeId === "custom" ? null : getTheme(st.themeId);
      return t ? { ...st, themeId: "custom", custom: { light: { ...t.light }, dark: { ...t.dark } } } : st;
    });

  return (
    <div className="as-tab">
      <Row title={tr("Mode")} hint={tr("Light, dark, or follow the system")}>
        <Seg
          value={appTheme}
          onChange={setAppTheme}
          options={[
            ["light", tr("Light")],
            ["dark", tr("Dark")],
            ["system", tr("System")],
          ]}
        />
      </Row>

      <Row title={tr("Corner radius")} hint={`${s.radius}px`}>
        <Slider value={s.radius} min={0} max={20} label={tr("Corner radius")} onChange={(v) => updateSettings({ radius: v })} />
      </Row>
      <Row title={tr("Density")}>
        <Seg value={s.density} onChange={(v) => updateSettings({ density: v })} options={[["comfortable", tr("Comfortable")], ["compact", tr("Compact")]]} />
      </Row>
      <div className="as-section">
        <div className="as-section__head">
          <h3>{tr("Themes")}</h3>
          <span className="as-count">{tr("{n} themes", { n: shown.length })}</span>
        </div>
        <div className="as-filters">
          <input className="as-input" type="search" placeholder={tr("Search themes")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="as-chips">
            {["All", ...THEME_GROUPS].map((g) => (
              <button key={g} type="button" className={clsx("as-chip", group === g && "is-on")} onClick={() => setGroup(g)}>
                {g === "All" ? tr("All") : g}
              </button>
            ))}
          </div>
        </div>
        <div className="as-grid" role="listbox" aria-label={tr("Themes")}>
          {(all || query || group !== "All" ? shown : shown.slice(0, 36)).map((t, i) => {
            const b = dark ? t.dark : t.light;
            return (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={s.themeId === t.id}
                className={clsx("as-theme", s.themeId === t.id && "is-on")}
                style={{ ["--i" as any]: Math.min(i, 24) }}
                onClick={() => updateSettings({ themeId: t.id })}
              >
                <span className="as-theme__sw" style={{ background: b.bg }}>
                  <span className="as-theme__card" style={{ background: b.surface, color: b.text }}>
                    <i style={{ background: b.accent }} />
                    <i style={{ background: b.accent2 }} />
                  </span>
                </span>
                <span className="as-theme__name">{t.name}</span>
              </button>
            );
          })}
          {!shown.length && <div className="as-empty">{tr("No theme matches")}</div>}
        </div>
        {!all && !query && group === "All" && shown.length > 36 && (
          <button type="button" className="as-btn as-more" onClick={() => setAll(true)}>
            {tr("Show all {n} themes", { n: shown.length })}
          </button>
        )}
      </div>

      <div className="as-section">
        <div className="as-section__head">
          <h3>{tr("Custom colours")}</h3>
          <span className="as-count">{dark ? tr("Dark") : tr("Light")}</span>
        </div>
        {s.themeId !== "custom" && (
          <button type="button" className="as-btn" onClick={startFromPreset}>
            {tr("Start from the selected theme")}
          </button>
        )}
        <div className={clsx("as-colors", s.themeId !== "custom" && "is-dim")}>
          {COLOR_FIELDS.map((f) => {
            const v = (s.themeId === "custom" ? editing : cur)[f.key];
            return (
              <label key={f.key} className="as-color">
                <span>{f.label()}</span>
                <input type="color" value={v} onChange={(e) => setColor(f.key, e.target.value)} />
                <code>{v}</code>
              </label>
            );
          })}
        </div>
        {ratio < 4.5 && (
          <div className="as-warn">{tr("Low contrast between text and surface ({r}:1). Aim for 4.5:1 or more.", { r: ratio.toFixed(1) })}</div>
        )}
        <div className="as-actions">
          <button
            type="button"
            className="as-btn"
            onClick={() => {
              const blob = new Blob([exportTheme(s.themeId === "custom" ? "Custom" : getTheme(s.themeId).name)], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = "atlas-theme.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            }}
          >
            {tr("Export theme")}
          </button>
          <button type="button" className="as-btn" onClick={() => fileRef.current?.click()}>
            {tr("Import theme")}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) {
                return;
              }
              try {
                importTheme(await f.text());
                setMsg(tr("Theme imported"));
              } catch (err) {
                setMsg(tr("Could not import: {e}", { e: (err as Error).message }));
              }
            }}
          />
          {msg && <span className="as-note">{msg}</span>}
        </div>
      </div>

    </div>
  );
};

const EffectsTab = () => {
  const s = useSettings();
  const palettes = Object.entries(WASH_PALETTES);
  const off = s.wash.palette === "none";
  return (
    <div className="as-tab">
      <Row title={tr("Liquid Glass")} hint={tr("Sheen, light rim and soft lift on panels and buttons")}>
        <Switch on={s.glass} label={tr("Liquid Glass")} onChange={(v) => updateSettings({ glass: v })} />
      </Row>

      <div className="as-section">
        <div className="as-section__head">
          <h3>{tr("Colour wash")}</h3>
        </div>
        <div className="as-hint">{tr("Shown behind the Reminders board, this window and menus. The drawing canvas is opaque; use the tint option below to colour it.")}</div>
        <div className="as-chips as-chips--wrap">
          {palettes.map(([id, p]) => {
            const w = p as any;
            return (
              <button key={id} type="button" className={clsx("as-chip as-chip--pal", s.wash.palette === id && "is-on")} onClick={() => updateSettings((st) => ({ ...st, wash: { ...st.wash, palette: id } }))}>
                {w.vivid && <i style={{ background: `linear-gradient(135deg, ${w.vivid[0]}, ${w.vivid[1]})` }} />}
                {id === "none" ? tr("None") : id === "theme" ? tr("From theme") : w.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className={clsx("as-block", off && "is-dim")}>
        <Row title={tr("Background")}>
          <Seg value={s.wash.motion} onChange={(v) => updateSettings((st) => ({ ...st, wash: { ...st.wash, motion: v } }))} options={[["still", tr("Still")], ["moving", tr("Moving")]]} />
        </Row>
        <Row title={tr("Effect")}>
          <Seg<WashEffect>
            value={s.wash.effect}
            onChange={(v) => updateSettings((st) => ({ ...st, wash: { ...st.wash, effect: v, motion: "moving" } }))}
            options={[["drift", tr("Drift")], ["liquid", tr("Liquid")], ["waves", tr("Waves")], ["pulse", tr("Pulse")]]}
          />
        </Row>
        <Row title={tr("Speed")} hint={`${s.wash.speed} / 5`}>
          <Slider value={s.wash.speed} min={1} max={5} label={tr("Speed")} onChange={(v) => updateSettings((st) => ({ ...st, wash: { ...st.wash, speed: v } }))} />
        </Row>
        <Row title={tr("Strength")} hint={`${s.wash.strength} / 5`}>
          <Slider value={s.wash.strength} min={1} max={5} label={tr("Strength")} onChange={(v) => updateSettings((st) => ({ ...st, wash: { ...st.wash, strength: v } }))} />
        </Row>
        <Row title={tr("Tint the canvas")} hint={tr("A soft colour overlay on the drawing area. It is never saved into your files or exports.")}>
          <Switch on={s.wash.canvas} label={tr("Tint the canvas")} onChange={(v) => updateSettings((st) => ({ ...st, wash: { ...st.wash, canvas: v } }))} />
        </Row>
      </div>

      <Row title={tr("Animations")} hint={tr("Full, reduced (shorter, no movement), or off")}>
        <Seg value={s.motionLevel} onChange={(v) => updateSettings({ motionLevel: v })} options={[["full", tr("Full")], ["reduced", tr("Reduced")], ["off", tr("Off")]]} />
      </Row>
    </div>
  );
};

const LanguageTab = () => {
  const s = useSettings();
  return (
    <div className="as-tab">
      <Row title={tr("Interface language")} hint={tr("Applies to Atlas panels and to the Excalidraw menus")}>
        <Seg value={s.lang} onChange={(v) => updateSettings({ lang: v })} options={[["auto", tr("Auto")], ["el", "Ελληνικά"], ["en", "English"]]} />
      </Row>
      <div className="as-hint">{tr("Auto follows the language of your system.")}</div>
    </div>
  );
};

const CanvasTab = ({ onClose }: { onClose: () => void }) => {
  const s = useSettings();
  const ocr = useOcrStatus();
  const editing = useLayoutEditing();
  return (
    <div className="as-tab">
      <div className="as-section__head as-head2"><h3>{tr("Files")}</h3></div>
      <Row title={tr("Autosave")} hint={tr("When off, you are reminded when a canvas opens and after every 5 edits")}>
        <Switch on={s.autosave} label={tr("Autosave")} onChange={(v) => updateSettings({ autosave: v })} />
      </Row>
      <div className="as-section__head as-head2"><h3>{tr("Search")}</h3></div>
      <Row title={tr("Find text inside images")} hint={ocrHint(ocr, tr)}>
        <Switch on={s.ocr} label={tr("Find text inside images")} onChange={(v) => updateSettings({ ocr: v })} />
      </Row>
      <div className="as-section__head as-head2"><h3>{tr("Interface layout")}</h3></div>
      <Row title={tr("Move toolbars and panels")} hint={tr("Drag the dotted handle on the drawing toolbar (left end) or on the properties panel (top edge).")}>
        <button type="button" className="as-btn" onClick={() => { setLayoutEditing(!editing); if (!editing) { onClose(); } }}>
          {editing ? tr("Done") : tr("Edit layout")}
        </button>
      </Row>
      <Row title={tr("Reset layout")}>
        <button type="button" className="as-btn" onClick={resetLayout}>{tr("Reset layout")}</button>
      </Row>
      <div className="as-section__head as-head2"><h3>{tr("Minimap")}</h3></div>
      <Row title={tr("Minimap size")} hint={tr("Hover the minimap to resize it or export the whole canvas as PNG")}>
        <Seg<MinimapSize> value={s.minimapSize} onChange={(v) => updateSettings({ minimapSize: v })} options={[["m", tr("Small")], ["l", tr("Large")], ["xl", tr("Extra large")]]} />
      </Row>
    </div>
  );
};

export const SettingsDialog = ({ onClose, appTheme, setAppTheme }: { onClose: () => void; appTheme: string; setAppTheme: (t: any) => void }) => {
  useLang();
  const [tab, setTab] = useState<Tab>("appearance");
  const [closing, setClosing] = useState(false);
  const [showTg, setShowTg] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 160);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <div className={clsx("atlas-settings", closing && "is-closing")} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="atlas-settings__panel" role="dialog" aria-modal="true" aria-label={tr("Settings")}>
        <WashLayer />
        <header className="as-head">
          <h2>{tr("Settings")}</h2>
          <button type="button" className="as-btn as-btn--ghost" onClick={() => { if (confirm(tr("Reset all appearance settings?"))) { resetSettings(); } }}>
            {tr("Reset")}
          </button>
          <button type="button" className="as-x" aria-label={tr("Close")} onClick={close}>
            <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        <nav className="as-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={clsx(tab === t.id && "is-on")} onClick={() => setTab(t.id)}>
              {t.label()}
            </button>
          ))}
        </nav>
        <div className="as-body" key={tab}>
          {tab === "appearance" && <AppearanceTab appTheme={appTheme} setAppTheme={setAppTheme} />}
          {tab === "effects" && <EffectsTab />}
          {tab === "language" && <LanguageTab />}
          {tab === "canvas" && <CanvasTab onClose={close} />}
          {tab === "telegram" && (
            <div className="as-tab">
              <Row title={tr("Telegram connection")} hint={tr("Bot token and chat for reminders. The token is stored encrypted on this computer and never leaves the app window.")}>
                <button type="button" className="as-btn" onClick={() => setShowTg(true)}>{tr("Open")}</button>
              </Row>
            </div>
          )}
        </div>
      </div>
      {showTg && (
        <div className="reminder-board tg-embed">
          <div className="rb-modal">
            <TelegramSettings onClose={() => setShowTg(false)} />
          </div>
        </div>
      )}
    </div>
  );
};

export const SettingsButtonIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);
