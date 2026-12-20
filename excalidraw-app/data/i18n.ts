import { getSettings, useSettings } from "./settings";

export type Lang = "el" | "en";

/**
 * The source language of the code is English: `tr("Save")`.
 * Greek is looked up in EL; a missing entry simply shows the English text.
 */
export const EL: Record<string, string> = {
  // autosave
  "No file": "Χωρίς αρχείο",
  "Saved": "Αποθηκεύτηκε",
  "Changes…": "Αλλαγές…",
  "Saving…": "Αποθήκευση…",
  "Save error": "Σφάλμα αποθήκευσης",
  "Open a canvas from Projects to enable autosave": "Άνοιξε έναν καμβά από το Projects για να ενεργοποιηθεί το autosave",
  "All changes are in the file. Click = save now": "Όλες οι αλλαγές είναι στο αρχείο. Κλικ = αποθήκευση τώρα",
  "Will be saved in a moment": "Θα αποθηκευτεί σε λίγο",
  "Writing to disk…": "Γράφεται στον δίσκο…",
  "Changes are safe in the journal. They are merged into the big file when you stop, or click here": "Οι αλλαγές είναι ασφαλείς στο journal. Μπαίνουν στο μεγάλο αρχείο όταν σταματήσεις ή με κλικ εδώ",
  "merging into the file…": "συγχώνευση στο αρχείο…",
  "Saving to the file failed": "Η αποθήκευση στο αρχείο απέτυχε",
  "Saving failed": "Η αποθήκευση απέτυχε",
  "No access to the folder (use Restore access in Projects)": "Δεν υπάρχει πρόσβαση στον φάκελο (Επαναφορά πρόσβασης στο Projects)",
  "Merging failed": "Η συγχώνευση απέτυχε",
  // time
  "now": "τώρα",
  "{n} min ago": "{n} λ. πριν",
  "{n} h ago": "{n} ώρ. πριν",
  "{n} d ago": "{n} μ. πριν",
  // projects
  "The folder could not be read": "Δεν διαβάστηκε ο φάκελος",
  "No folder was chosen": "Δεν επιλέχθηκε φάκελος",
  "Saving the current canvas failed. Nothing was changed.": "Η αποθήκευση του τρέχοντος καμβά απέτυχε. Δεν έγινε αλλαγή.",
  "Unsaved changes were found for “{name}” ({when}).\n\nOK = restore\nCancel = discard": "Βρέθηκαν μη αποθηκευμένες αλλαγές για το «{name}» ({when}).\n\nOK = επαναφορά\nCancel = απόρριψη",
  "The file could not be opened": "Δεν άνοιξε το αρχείο",
  "This browser cannot pick folders. Use Chrome or Edge.": "Ο browser δεν υποστηρίζει επιλογή φακέλου. Χρησιμοποίησε Chrome ή Edge.",
  "Refresh list": "Ανανέωση λίστας",
  "Add a folder": "Πρόσθεσε φάκελο",
  "＋ Folder": "＋ Φάκελος",
  "Loading": "Φόρτωση",
  "Pick one or more folders. All .excalidraw files inside them (and in sub-folders) are found automatically.": "Διάλεξε έναν ή περισσότερους φακέλους. Βρίσκω αυτόματα όλα τα .excalidraw μέσα τους (και στους υποφακέλους).",
  "Open folder": "Άνοιγμα φακέλου",
  "Search canvases…": "Αναζήτηση καμβά…",
  "Remove folder from the list (no files are deleted)": "Αφαίρεση φακέλου από τη λίστα (δεν σβήνει αρχεία)",
  "Access needs to be confirmed (once per session).": "Θέλει επιβεβαίωση πρόσβασης (μία φορά ανά συνεδρία).",
  "Restore access": "Επαναφορά πρόσβασης",
  "No .excalidraw files found.": "Δεν βρέθηκαν αρχεία .excalidraw.",
  "opening…": "άνοιγμα…",
  // telegram
  "Telegram only works inside the desktop app.": "Το Telegram δουλεύει μόνο μέσα στην εφαρμογή Mac.",
  "Close": "Κλείσιμο",
  "In Telegram open @BotFather, write /newbot and copy the token.": "Στο Telegram άνοιξε το @BotFather, γράψε /newbot και αντίγραψε το token.",
  "Write /start to your bot.": "Γράψε /start στο bot σου.",
  "Paste the token here, press “Save”, then “Find my chat”.": "Βάλε εδώ το token και πάτα «Αποθήκευση», μετά «Βρες το chat μου».",
  "Bot token": "Token του bot",
  "saved": "αποθηκευμένο",
  "(leave empty to keep the current one)": "(άφησέ το κενό για να μείνει το ίδιο)",
  "e.g. 123456789": "π.χ. 123456789",
  "Save": "Αποθήκευση",
  "Found: {name}": "Βρέθηκε: {name}",
  "Find my chat": "Βρες το chat μου",
  "A test message was sent.": "Στάλθηκε δοκιμαστικό μήνυμα.",
  "Test": "Δοκιμή",
  "The Keychain is not available: the token cannot be stored.": "Το Keychain δεν είναι διαθέσιμο: το token δεν μπορεί να αποθηκευτεί.",
  // reminders
  "{n} minutes": "{n} λεπτά",
  "{n} hours": "{n} ώρες",
  "{n} days": "{n} μέρες",
  "in {t}": "σε {t}",
  "{t} ago": "πριν {t}",
  "Pick a date and time.": "Διάλεξε ημερομηνία και ώρα.",
  "☐ New task": "☐ Νέα δουλειά",
  "The canvas is empty.": "Ο καμβάς είναι άδειος.",
  "Sending…": "Αποστολή…",
  "✓ Sent to Telegram": "✓ Στάλθηκε στο Telegram",
  "+15 minutes": "+15 λεπτά",
  "+1 hour": "+1 ώρα",
  "Tonight 21:00": "Απόψε 21:00",
  "Tomorrow 09:00": "Αύριο 09:00",
  "{n} scheduled": "{n} προγραμματισμένα",
  "No reminders": "Κανένα reminder",
  "Telegram: not set up": "Telegram: δεν έχει οριστεί",
  "desktop app only": "μόνο στο desktop app",
  "Box": "Κουτάκι",
  "When": "Πότε",
  "Repeat": "Επανάληψη",
  "once": "μία φορά",
  "every day": "κάθε μέρα",
  "every week": "κάθε εβδομάδα",
  "Also send the picture of the box": "Στείλε και την εικόνα του κουτιού",
  "whatever you drew inside it": "ό,τι έχεις ζωγραφίσει μέσα του",
  "Update": "Ενημέρωση",
  "Set reminder": "Βάλε reminder",
  "Remove": "Αφαίρεση",
  "Click a box (or create one with “Box”) to set its time.": "Πάτα ένα κουτάκι (ή φτιάξε ένα με «Κουτάκι») για να του βάλεις ώρα.",
  "Scheduled": "Προγραμματισμένα",
  "None yet.": "Κανένα ακόμα.",
  "sent": "στάλθηκε",
  "day": "μέρα",
  "wk": "εβδ.",
  "img": "εικόνα",
  "Edit layout": "Επεξεργασία διάταξης",
  "Show all {n} themes": "Εμφάνιση και των {n} θεμάτων",
  "This canvas is not saved": "Αυτός ο καμβάς δεν είναι αποθηκευμένος",
  "It only lives inside the app. Save it into a project folder so every change is kept.": "Υπάρχει μόνο μέσα στην εφαρμογή. Αποθήκευσέ τον σε φάκελο project για να κρατιέται κάθε αλλαγή.",
  "Name": "Όνομα",
  "Folder": "Φάκελος",
  "Save to project": "Αποθήκευση σε project",
  "Choose a folder and save": "Επιλογή φακέλου και αποθήκευση",
  "No access to the folder": "Δεν υπάρχει πρόσβαση στον φάκελο",
  "Minimap": "Minimap",
  "Autosave off": "Αυτόματη αποθήκευση: κλειστή",
  "Not saved": "Μη αποθηκευμένο",
  "Autosave is off. Changes are only written when you save": "Η αυτόματη αποθήκευση είναι κλειστή. Οι αλλαγές γράφονται μόνο όταν αποθηκεύσεις",
  "Unsaved changes. Click or press Ctrl/Cmd+S to save": "Μη αποθηκευμένες αλλαγές. Πάτα εδώ ή Ctrl/Cmd+S για αποθήκευση",
  "Autosave is on. Click to turn off": "Η αυτόματη αποθήκευση είναι ανοιχτή. Πάτα για να κλείσει",
  "Autosave is off. Click to turn on": "Η αυτόματη αποθήκευση είναι κλειστή. Πάτα για να ανοίξει",
  "Autosave": "Αυτόματη αποθήκευση",
  "Autosave is off": "Η αυτόματη αποθήκευση είναι κλειστή",
  "Changes to this canvas are not being written to the file. Turn autosave on?": "Οι αλλαγές σε αυτόν τον καμβά δεν γράφονται στο αρχείο. Να ενεργοποιηθεί η αυτόματη αποθήκευση;",
  "Turn on": "Ενεργοποίηση",
  "Not now": "Όχι τώρα",
  "Files": "Αρχεία",
  "Write changes to the file automatically": "Αυτόματη εγγραφή των αλλαγών στο αρχείο",
  "When off, you are reminded when a canvas opens and after every 5 edits": "Όταν είναι κλειστή, σου το θυμίζει όταν ανοίγει ένας καμβάς και ανά 5 αλλαγές",
  "Interface layout": "Διάταξη διεπαφής",
  "Move toolbars and panels": "Μετακίνηση εργαλείων και πάνελ",
  "Drag toolbars, menus and panels anywhere. You can also hold Alt (Option) and drag at any time.": "Σύρε τα εργαλεία, τα μενού και τα πάνελ όπου θες. Μπορείς και να κρατάς Alt (Option) και να σέρνεις οποιαδήποτε στιγμή.",
  "Reset layout": "Επαναφορά διάταξης",
  "Layout editing is on. Drag the dotted handle of the toolbar or the properties panel. Press Esc to finish.": "Η επεξεργασία διάταξης είναι ενεργή. Σύρε τη λαβή με τις τελείες της γραμμής εργαλείων ή του πάνελ ιδιοτήτων. Πάτα Esc για να τελειώσεις.",
  "Done": "Τέλος",
  "Your canvases are saved as files in your project folders.": "Οι καμβάδες σου αποθηκεύονται ως αρχεία στους φακέλους των projects σου.",
  "Open a folder in the Projects panel to start.": "Άνοιξε έναν φάκελο από το πάνελ Projects για να ξεκινήσεις.",
  "A soft colour overlay on the drawing area. It is never saved into your files or exports.": "Ένα απαλό χρωματικό φίλτρο πάνω από τον καμβά. Δεν αποθηκεύεται ποτέ στα αρχεία ή στις εξαγωγές σου.",
  "Accent": "Έμφαση",
  "Accent 2": "Έμφαση 2",
  "All": "Όλα",
  "Animations": "Κινούμενα εφέ",
  "Appearance": "Εμφάνιση",
  "Applies to Atlas panels and to the Excalidraw menus": "Ισχύει για τα πάνελ του Atlas και τα μενού του Excalidraw",
  "Auto": "Αυτόματο",
  "Auto follows the language of your system.": "Το αυτόματο ακολουθεί τη γλώσσα του συστήματος.",
  "Background": "Φόντο",
  "Bot token and chat for reminders. The token is stored encrypted on this computer and never leaves the app window.": "Token bot και συνομιλία για τις υπενθυμίσεις. Το token αποθηκεύεται κρυπτογραφημένο σε αυτόν τον υπολογιστή και δεν φεύγει ποτέ από το παράθυρο της εφαρμογής.",
  "Canvas": "Καμβάς",
  "Colour wash": "Χρωματικό φόντο",
  "Comfortable": "Άνετη",
  "Compact": "Συμπαγής",
  "Corner radius": "Στρογγυλεμένες γωνίες",
  "Could not import: {e}": "Αδυναμία εισαγωγής: {e}",
  "Custom colours": "Προσαρμοσμένα χρώματα",
  "Dark": "Σκούρο",
  "Density": "Πυκνότητα",
  "Drift": "Παρασυρμός",
  "Effect": "Εφέ",
  "Export theme": "Εξαγωγή θέματος",
  "Extra large": "Πολύ μεγάλο",
  "From theme": "Από το θέμα",
  "Full": "Πλήρη",
  "Full, reduced (shorter, no movement), or off": "Πλήρη, μειωμένα (πιο σύντομα, χωρίς κίνηση) ή κλειστά",
  "Glass and motion": "Γυαλί και κίνηση",
  "Hover the minimap to resize it or export the whole canvas as PNG": "Πέρασε το ποντίκι πάνω από το minimap για αλλαγή μεγέθους ή εξαγωγή όλου του καμβά σε PNG",
  "Import theme": "Εισαγωγή θέματος",
  "Interface language": "Γλώσσα διεπαφής",
  "Language": "Γλώσσα",
  "Large": "Μεγάλο",
  "Light": "Φωτεινό",
  "Light, dark, or follow the system": "Φωτεινό, σκούρο ή ανάλογα με το σύστημα",
  "Liquid": "Υγρό",
  "Liquid Glass": "Liquid Glass",
  "Low contrast between text and surface ({r}:1). Aim for 4.5:1 or more.": "Χαμηλή αντίθεση κειμένου και επιφάνειας ({r}:1). Στόχευσε 4.5:1 ή παραπάνω.",
  "Minimap size": "Μέγεθος minimap",
  "Mode": "Λειτουργία",
  "Moving": "Κινούμενο",
  "No theme matches": "Κανένα θέμα δεν ταιριάζει",
  "None": "Κανένα",
  "Off": "Κλειστά",
  "Open": "Άνοιγμα",
  "Pulse": "Παλμός",
  "Reduced": "Μειωμένα",
  "Reminders": "Υπενθυμίσεις",
  "Reset": "Επαναφορά",
  "Reset all appearance settings?": "Επαναφορά όλων των ρυθμίσεων εμφάνισης;",
  "Search themes": "Αναζήτηση θεμάτων",
  "Settings": "Ρυθμίσεις",
  "Sheen, light rim and soft lift on panels and buttons": "Λάμψη, φωτεινό περίγραμμα και απαλή ανύψωση σε πάνελ και κουμπιά",
  "Shown behind the Reminders board, this window and menus. The drawing canvas is opaque; use the tint option below to colour it.": "Εμφανίζεται πίσω από τις Υπενθυμίσεις, αυτό το παράθυρο και τα μενού. Ο καμβάς σχεδίασης είναι αδιαφανής· για να τον χρωματίσεις χρησιμοποίησε την επιλογή απόχρωσης παρακάτω.",
  "Small": "Μικρό",
  "Speed": "Ταχύτητα",
  "Start from the selected theme": "Ξεκίνα από το επιλεγμένο θέμα",
  "Still": "Στατικό",
  "Strength": "Ένταση",
  "Surface": "Επιφάνεια",
  "System": "Σύστημα",
  "Telegram": "Telegram",
  "Telegram connection": "Σύνδεση Telegram",
  "Text": "Κείμενο",
  "Theme imported": "Το θέμα εισήχθη",
  "Themes": "Θέματα",
  "Tint the canvas": "Απόχρωση στον καμβά",
  "Waves": "Κύματα",
  "{n} themes": "{n} θέματα",
};

let pref = getSettings().lang;
export const resolveLang = (p = getSettings().lang): Lang => {
  if (p === "el" || p === "en") {
    return p;
  }
  const nav = typeof navigator !== "undefined" ? navigator.language || "en" : "en";
  return nav.toLowerCase().startsWith("el") ? "el" : "en";
};
export const getLang = () => resolveLang(pref);

/** translate; `{name}` placeholders are replaced from `vars` */
export const tr = (key: string, vars?: Record<string, string | number>) => {
  pref = getSettings().lang;
  let out = resolveLang(pref) === "el" ? EL[key] ?? key : key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.split(`{${k}}`).join(String(v));
    }
  }
  return out;
};

/** subscribe a component to language changes; returns the active language */
export const useLang = (): Lang => {
  const s = useSettings();
  return resolveLang(s.lang);
};

/** Excalidraw's own language codes */
export const excalidrawLangCode = (l: Lang) => (l === "el" ? "el-GR" : "en");
export const dateLocale = (l: Lang) => (l === "el" ? "el-GR" : "en-GB");
