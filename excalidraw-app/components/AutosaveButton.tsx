import { useAutosave } from "../data/autosaveStatus";

import type { AutosaveState } from "../data/autosaveStatus";

const LABEL: Record<AutosaveState, string> = {
  none: "Χωρίς αρχείο",
  saved: "Αποθηκεύτηκε",
  pending: "Αλλαγές…",
  saving: "Αποθήκευση…",
  journal: "Αποθηκεύτηκε",
  error: "Σφάλμα αποθήκευσης",
};

const TITLE: Record<AutosaveState, string> = {
  none: "Άνοιξε έναν καμβά από το Projects για να ενεργοποιηθεί το autosave",
  saved: "Όλες οι αλλαγές είναι στο αρχείο. Κλικ = αποθήκευση τώρα",
  pending: "Θα αποθηκευτεί σε λίγο",
  saving: "Γράφεται στον δίσκο…",
  journal: "Οι αλλαγές είναι ασφαλείς στο journal. Μπαίνουν στο μεγάλο αρχείο όταν σταματήσεις ή με κλικ εδώ",
  error: "",
};

export const AutosaveButton = ({ compact = false }: { compact?: boolean }) => {
  const { state, detail } = useAutosave();
  return (
    <button
      type="button"
      className={`autosave-btn is-${state}`}
      title={`${LABEL[state]}. ${state === "error" ? detail : TITLE[state]}`}
      disabled={state === "none" || state === "saving"}
      onClick={() => window.dispatchEvent(new Event("atlas-save-now"))}
    >
      <span className="autosave-dot" />
      {!compact && LABEL[state]}
      {!compact && state === "journal" && <span className="autosave-tag">journal</span>}
    </button>
  );
};
