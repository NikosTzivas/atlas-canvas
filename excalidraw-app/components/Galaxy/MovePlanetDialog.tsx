import { useEffect, useState } from "react";

import { addPiece, addPlanet, loadGalaxy, makePiece, useGalaxy } from "../../data/galaxy";
import { tr, useLang } from "../../data/i18n";

import type { MoveToPlanetDetail } from "@excalidraw/excalidraw";

import type { GalaxyLanding } from "./GalaxyView";

import "./Galaxy.scss";

export const MovePlanetDialog = ({
  detail,
  onCancel,
  onDone,
}: {
  detail: MoveToPlanetDetail;
  onCancel: () => void;
  onDone: (landing: NonNullable<GalaxyLanding>) => void;
}) => {
  useLang();
  const data = useGalaxy();
  const [choice, setChoice] = useState<string>("new");
  const [name, setName] = useState("");
  const [satellite, setSatellite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadGalaxy();
  }, []);
  useEffect(() => {
    if (data.planets.length && choice === "new" && !name) {
      setChoice(data.planets[data.planets.length - 1].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.planets.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  const move = async () => {
    setBusy(true);
    setError(null);
    try {
      await loadGalaxy();
      const firstText = detail.elements.find((e: any) => e.type === "text") as any;
      const title = (firstText?.text || tr("Piece")).split("\n")[0].slice(0, 40);
      const piece = await makePiece(detail.elements as any, detail.files, title);
      const planetId = choice === "new" ? addPlanet(name).id : choice;
      const saved = addPiece(planetId, satellite ? { ...piece, orbit: 2.4 } : piece);
      if (saved) {
        onDone({ planetId, pieceId: saved.id });
      }
    } catch (e: any) {
      console.warn("move to planet failed", e);
      setError(String(e?.message || e));
      setBusy(false);
    }
  };

  return (
    <div className="planet-dialog" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="planet-dialog__card" role="dialog" aria-label={tr("Move to Planet")}>
        <h3>{tr("Move to Planet")}</h3>
        <p>{tr("A copy of the selection goes to the planet. Your canvas stays as it is.")}</p>
        <div className="planet-dialog__list">
          {data.planets.map((p) => (
            <button key={p.id} type="button" className={`planet-dialog__item ${choice === p.id ? "is-on" : ""}`} onClick={() => setChoice(p.id)}>
              <i style={{ background: `hsl(${p.hue} 60% 50%)` }} />
              {p.name}
              <small>{p.pieces.length} {tr("pieces")}</small>
            </button>
          ))}
          <button type="button" className={`planet-dialog__item ${choice === "new" ? "is-on" : ""}`} onClick={() => setChoice("new")}>
            <i style={{ background: "linear-gradient(135deg,#7c93ff,#c77dff)" }} />
            {tr("New planet")}
          </button>
        </div>
        {choice === "new" && (
          <input
            type="text"
            autoFocus
            placeholder={tr("Planet name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !busy && void move()}
          />
        )}
        <div className="planet-dialog__seg">
          <button type="button" className={!satellite ? "is-on" : ""} onClick={() => setSatellite(false)}>{tr("On the planet")}</button>
          <button type="button" className={satellite ? "is-on" : ""} onClick={() => setSatellite(true)}>{tr("Satellite")}</button>
        </div>
        {error && <p style={{ color: "var(--bad, #d23f4c)" }}>{error}</p>}
        <div className="planet-dialog__row">
          <button type="button" className="planet-dialog__btn" onClick={onCancel}>{tr("Cancel")}</button>
          <button type="button" className="planet-dialog__btn is-primary" onClick={() => void move()} disabled={busy}>
            {busy ? tr("Preparing…") : tr("Move")}
          </button>
        </div>
      </div>
    </div>
  );
};
