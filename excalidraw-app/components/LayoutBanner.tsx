import { setLayoutEditing, useLayoutEditing } from "../data/layout";
import { tr, useLang } from "../data/i18n";

export const LayoutBanner = () => {
  const on = useLayoutEditing();
  useLang();
  if (!on) {
    return null;
  }
  return (
    <div className="atlas-layout-banner" role="status">
      <span>{tr("Layout editing is on. Drag the dotted handle of the toolbar or the properties panel. Press Esc to finish.")}</span>
      <button type="button" onClick={() => setLayoutEditing(false)}>{tr("Done")}</button>
    </div>
  );
};
