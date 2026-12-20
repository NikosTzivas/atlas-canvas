import { useAutosave } from "../data/autosaveStatus";
import { tr, useLang } from "../data/i18n";

import type { AutosaveState } from "../data/autosaveStatus";

const LABEL = (): Record<AutosaveState, string> => ({
  none: tr("No file"),
  saved: tr("Saved"),
  pending: tr("Changes…"),
  saving: tr("Saving…"),
  journal: tr("Saved"),
  error: tr("Save error"),
});

const TITLE = (): Record<AutosaveState, string> => ({
  none: tr("Open a canvas from Projects to enable autosave"),
  saved: tr("All changes are in the file. Click = save now"),
  pending: tr("Will be saved in a moment"),
  saving: tr("Writing to disk…"),
  journal: tr("Changes are safe in the journal. They are merged into the big file when you stop, or click here"),
  error: "",
});

export const AutosaveButton = ({ compact = false }: { compact?: boolean }) => {
  const { state, detail } = useAutosave();
  useLang();
  const LABELS = LABEL();
  const TITLES = TITLE();
  return (
    <button
      type="button"
      className={`autosave-btn is-${state}`}
      title={`${LABELS[state]}. ${state === "error" ? detail : TITLES[state]}`}
      disabled={state === "none" || state === "saving"}
      onClick={() => window.dispatchEvent(new Event("atlas-save-now"))}
    >
      <span className="autosave-dot" />
      {!compact && LABELS[state]}
      {!compact && state === "journal" && <span className="autosave-tag">journal</span>}
    </button>
  );
};
