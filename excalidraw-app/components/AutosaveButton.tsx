import { useAutosave } from "../data/autosaveStatus";
import { tr, useLang } from "../data/i18n";
import { updateSettings, useSettings } from "../data/settings";

import type { AutosaveState } from "../data/autosaveStatus";

const LABEL = (): Record<AutosaveState, string> => ({
  none: tr("No file"),
  saved: tr("Saved"),
  pending: tr("Changes…"),
  saving: tr("Saving…"),
  journal: tr("Saved"),
  error: tr("Save error"),
  off: tr("Autosave off"),
  unsaved: tr("Not saved"),
});

const TITLE = (): Record<AutosaveState, string> => ({
  none: tr("Open a canvas from Projects to enable autosave"),
  saved: tr("All changes are in the file. Click = save now"),
  pending: tr("Will be saved in a moment"),
  saving: tr("Writing to disk…"),
  journal: tr("Changes are safe in the journal. They are merged into the big file when you stop, or click here"),
  error: "",
  off: tr("Autosave is off. Changes are only written when you save"),
  unsaved: tr("Unsaved changes. Click or press Ctrl/Cmd+S to save"),
});

export const AutosaveButton = ({ compact = false }: { compact?: boolean }) => {
  const { state, detail } = useAutosave();
  const { autosave } = useSettings();
  useLang();
  const LABELS = LABEL();
  const TITLES = TITLE();
  const canSave = state === "unsaved" || state === "saved" || state === "journal" || state === "error";
  return (
    <div className="autosave-group">
      <button
        type="button"
        className={`autosave-btn is-${state}`}
        title={`${LABELS[state]}. ${state === "error" ? detail : TITLES[state]}`}
        disabled={state === "none" || state === "saving" || (!canSave && state !== "off" && state !== "pending")}
        onClick={() => window.dispatchEvent(new Event("atlas-save-now"))}
      >
        <span className="autosave-dot" />
        {!compact && LABELS[state]}
        {!compact && state === "journal" && <span className="autosave-tag">journal</span>}
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={autosave}
        className={`autosave-switch${autosave ? " is-on" : ""}`}
        title={autosave ? tr("Autosave is on. Click to turn off") : tr("Autosave is off. Click to turn on")}
        aria-label={tr("Autosave")}
        onClick={() => updateSettings({ autosave: !autosave })}
      >
        <span />
      </button>
    </div>
  );
};
