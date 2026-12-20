import { useSettings } from "../data/settings";

/** Animated colour wash behind a panel (Backup Drop "Liquid Glass" menu). Hidden when the palette is None. */
export const WashLayer = () => {
  const s = useSettings();
  return (
    <div
      className={`atlas-wash ${s.wash.motion === "moving" ? `fx-${s.wash.effect}` : "is-still"}`}
      aria-hidden="true"
    />
  );
};
