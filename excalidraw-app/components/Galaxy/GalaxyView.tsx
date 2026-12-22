import { useCallback, useEffect, useRef, useState } from "react";

import { CaptureUpdateAction, useExcalidrawAPI } from "@excalidraw/excalidraw";

import {
  addPlanet,
  galaxyCanvasName,
  loadGalaxy,
  movePlanet,
  removePiece,
  removePlanet,
  renamePlanet,
  saveGalaxyNow,
  setPlanetHeight,
  setPlanetHue,
  toggleThread,
  updatePiece,
  useGalaxy,
} from "../../data/galaxy";
import { getSettings, useSettings } from "../../data/settings";
import { tr, useLang } from "../../data/i18n";

import { setOcrPaused } from "../../data/ocr";

import { loadProjectGalaxy } from "../../data/projectGalaxy";
import { requestOpenProject } from "../../data/workspace";

import { placePieceOnCanvas } from "./placePiece";

import type { GalaxyData, Planet } from "../../data/galaxy";
import type { ProjectGalaxy, SystemInfo } from "../../data/projectGalaxy";

import type { GalaxyEngine, Selection } from "./galaxyScene";

import "./Galaxy.scss";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const EMPTY_VIEW = { type: "atlas-galaxy", version: 1, planets: [], threads: [] } as const as any;

export type GalaxyLanding = { planetId: string; pieceId: string } | null;

export const GalaxyView = ({ onClose, landing }: { onClose: () => void; landing: GalaxyLanding }) => {
  useLang();
  const settings = useSettings();
  const api = useExcalidrawAPI();
  const data = useGalaxy();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GalaxyEngine | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  // "canvas" = the planets of the open canvas; "project" = every canvas as a solar system (read only)
  const [scope, setScope] = useState<"canvas" | "project">("canvas");
  const [project, setProject] = useState<ProjectGalaxy | null>(null);
  const [loadingProject, setLoadingProject] = useState(false);
  const projectRef = useRef<ProjectGalaxy | null>(null);
  projectRef.current = project;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [connect, setConnect] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const close = useCallback(() => {
    setLeaving(true);
    void saveGalaxyNow();
    window.setTimeout(onClose, getSettings().motionLevel === "off" ? 0 : 260);
  }, [onClose]);

  // background OCR would fight the 3D view for the CPU
  useEffect(() => {
    setOcrPaused(true);
    return () => setOcrPaused(false);
  }, []);

  // build the 3D scene once
  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    (async () => {
      try {
        await loadGalaxy();
        const { GalaxyEngine } = await import("./galaxyScene");
        if (disposed || !canvasRef.current) {
          return;
        }
        const accent =
          getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#22b8cf";
        const engine = new GalaxyEngine(
          canvasRef.current,
          {
            onSelect: setSel,
            onFocus: (id) => {
              setFocus(id);
              if (!id) {
                setSel(null);
              }
            },
            onPlanetMoved: (id, pos) => movePlanet(id, pos),
            onPieceMoved: (planetId, pieceId, lat, lon) => updatePiece(planetId, pieceId, { lat, lon }),
            onConnect: (a, b) => toggleThread(a, b),
            onOpenPiece: (planetId, pieceId) => {
              if (scopeRef.current === "project") {
                const info = projectRef.current?.owner.get(planetId);
                if (info) {
                  openCanvas(info);
                }
                return;
              }
              const piece = dataRef.current.planets.find((p) => p.id === planetId)?.pieces.find((x) => x.id === pieceId);
              if (piece && api && placePieceOnCanvas(api, piece)) {
                close();
              }
            },
          },
          { motion: getSettings().motionLevel, accent: /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : "#22b8cf" },
        );
        engineRef.current = engine;
        const fit = () => {
          const w = wrapRef.current;
          if (w) {
            engine.resize(w.clientWidth, w.clientHeight);
          }
        };
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(wrapRef.current!);
        engine.setData(dataRef.current);
        engine.intro();
        setReady(true);
        if (landing) {
          const wait = getSettings().motionLevel === "off" ? 0 : getSettings().motionLevel === "reduced" ? 900 : 1900;
          window.setTimeout(() => !disposed && engine.landPiece(landing.planetId, landing.pieceId), wait);
        }
      } catch (e: any) {
        console.warn("galaxy failed", e);
        setFailed(String(e?.message || e));
      }
    })();
    return () => {
      disposed = true;
      ro?.disconnect();
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCanvas = (info: SystemInfo) => {
    requestOpenProject(info.key);
    api?.toggleSidebar({ name: "default", tab: "projects", force: true });
    close();
  };

  const switchScope = (next: "canvas" | "project") => {
    if (next === scope) {
      return;
    }
    setSel(null);
    setConnect(false);
    setNaming(null);
    setScope(next);
    if (next === "project" && !project && !loadingProject) {
      setLoadingProject(true);
      loadProjectGalaxy()
        .then(setProject)
        .catch((e) => setFailed(String(e?.message || e)))
        .finally(() => setLoadingProject(false));
    }
  };

  const view = scope === "project" ? project?.data ?? EMPTY_VIEW : data;
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }
    engine.setReadonly(scope === "project");
    engine.setData(view);
  }, [view, ready, scope]);
  useEffect(() => {
    // a different galaxy: start from the overview
    engineRef.current?.flyToGalaxy();
  }, [scope, project]);
  useEffect(() => {
    engineRef.current?.setSelection(sel);
  }, [sel]);
  useEffect(() => {
    engineRef.current?.setConnectMode(connect);
  }, [connect]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") {
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      if (naming !== null) {
        setNaming(null);
      } else if (connect) {
        setConnect(false);
      } else if (focus) {
        engineRef.current?.flyToGalaxy();
      } else {
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [focus, connect, naming, close]);

  const planet: Planet | undefined = sel ? (view as GalaxyData).planets.find((p) => p.id === sel.planetId) : undefined;
  const sysInfo = scope === "project" && sel ? project?.owner.get(sel.planetId) : undefined;
  const piece = sel?.kind === "piece" ? planet?.pieces.find((x) => x.id === sel.pieceId) : undefined;
  const canvasName = galaxyCanvasName();

  const createPlanet = () => {
    const p = addPlanet(naming ?? "");
    setNaming(null);
    setSel({ kind: "planet", planetId: p.id });
    window.setTimeout(() => engineRef.current?.flyToPlanet(p.id), 80);
  };

  return (
    <div className={`galaxy ${leaving ? "is-leaving" : ""} ${settings.motionLevel === "off" ? "no-motion" : ""}`} ref={wrapRef} role="dialog" aria-label={tr("Galaxy")}>
      <canvas ref={canvasRef} className="galaxy__canvas" />

      <div className="galaxy__top">
        <div className="galaxy__title">
          <span className="galaxy__dot" />
          <b>{tr("Galaxy")}</b>
          {canvasName && <span className="galaxy__sub">{canvasName.replace(/\.excalidraw$/, "")}</span>}
        </div>
        <button type="button" className="galaxy__btn galaxy__btn--icon" onClick={close} aria-label={tr("Close")} title={tr("Close")}>
          <Icon d="M6 6l12 12M18 6L6 18" />
        </button>
      </div>

      <div className="galaxy__scope" role="tablist">
        <button type="button" role="tab" aria-selected={scope === "canvas"} className={scope === "canvas" ? "is-on" : ""} onClick={() => switchScope("canvas")}>
          {tr("This canvas")}
        </button>
        <button type="button" role="tab" aria-selected={scope === "project"} className={scope === "project" ? "is-on" : ""} onClick={() => switchScope("project")}>
          {tr("Whole project")}
        </button>
      </div>

      {scope === "canvas" && (
      <div className="galaxy__tools">
        {naming === null ? (
          <button type="button" className="galaxy__btn" onClick={() => setNaming("")}>
            <Icon d="M12 5v14M5 12h14" /> {tr("New planet")}
          </button>
        ) : (
          <div className="galaxy__name">
            <input
              autoFocus
              value={naming}
              placeholder={tr("Planet name")}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createPlanet()}
            />
            <button type="button" className="galaxy__btn galaxy__btn--primary" onClick={createPlanet}>{tr("Create")}</button>
          </div>
        )}
        <button type="button" className={`galaxy__btn ${connect ? "is-on" : ""}`} onClick={() => setConnect((v) => !v)} disabled={data.planets.length < 2}>
          <Icon d="M4 18c4-1 4-12 8-12s4 11 8 12" /> {tr("Connect planets")}
        </button>
        {focus && (
          <button type="button" className="galaxy__btn" onClick={() => engineRef.current?.flyToGalaxy()}>
            <Icon d="M15 6l-6 6 6 6" /> {tr("Back to galaxy")}
          </button>
        )}
      </div>
      )}
      {scope === "project" && focus && (
        <div className="galaxy__tools">
          <button type="button" className="galaxy__btn" onClick={() => engineRef.current?.flyToGalaxy()}>
            <Icon d="M15 6l-6 6 6 6" /> {tr("Back to galaxy")}
          </button>
        </div>
      )}

      {connect && <div className="galaxy__hint galaxy__hint--top">{tr("Click two planets to join them with a thread. Click the same pair again to remove it.")}</div>}

      {scope === "project" && loadingProject && <div className="galaxy__empty"><h3>{tr("Reading your canvases…")}</h3></div>}
      {scope === "project" && !loadingProject && project && !project.data.planets.length && (
        <div className="galaxy__empty">
          <h3>{tr("No canvases found")}</h3>
          <p>{tr("Add a folder in the Projects panel first.")}</p>
        </div>
      )}

      {scope === "canvas" && ready && !data.planets.length && (
        <div className="galaxy__empty">
          <h3>{tr("Your galaxy is empty")}</h3>
          <p>{tr("Select something on the canvas, right-click and choose “Move to Planet”. Or create an empty planet first.")}</p>
        </div>
      )}

      {failed && (
        <div className="galaxy__empty">
          <h3>{tr("The 3D view could not start")}</h3>
          <p>{failed}</p>
        </div>
      )}

      {planet && scope === "project" && sysInfo && (
        <aside className="galaxy__panel" key={planet.id}>
          <h4>{planet.id.startsWith("sun:") ? tr("Canvas") : tr("Planet")}</h4>
          <p><b>{planet.name}</b></p>
          {!planet.id.startsWith("sun:") && (
            <p className="galaxy__muted">{sysInfo.canvas.replace(/\.excalidraw$/i, "")} · {planet.pieces.length} {tr("pieces")}</p>
          )}
          {!planet.id.startsWith("sun:") && !focus && (
            <button type="button" className="galaxy__btn" onClick={() => engineRef.current?.flyToPlanet(planet.id)}>
              {tr("Enter planet")}
            </button>
          )}
          <button type="button" className="galaxy__btn galaxy__btn--primary" onClick={() => openCanvas(sysInfo)}>
            {tr("Open canvas")}
          </button>
        </aside>
      )}

      {planet && scope === "canvas" && (
        <aside className="galaxy__panel" key={piece ? piece.id : planet.id}>
          {piece ? (
            <>
              <h4>{tr("Piece")}</h4>
              <label>
                {tr("Title")}
                <input value={piece.title} onChange={(e) => updatePiece(planet.id, piece.id, { title: e.target.value })} />
              </label>
              <label>
                {tr("Size")}
                <input type="range" min={0.25} max={1.8} step={0.05} value={piece.size} onChange={(e) => updatePiece(planet.id, piece.id, { size: Number(e.target.value) })} />
              </label>
              <div className="galaxy__seg">
                <button type="button" className={!piece.orbit ? "is-on" : ""} onClick={() => updatePiece(planet.id, piece.id, { orbit: undefined })}>
                  {tr("On the planet")}
                </button>
                <button type="button" className={piece.orbit ? "is-on" : ""} onClick={() => updatePiece(planet.id, piece.id, { orbit: piece.orbit || 2.4 })}>
                  {tr("Satellite")}
                </button>
              </div>
              {piece.orbit ? (
                <label>
                  {tr("Distance")}
                  <input type="range" min={1.6} max={4} step={0.1} value={piece.orbit} onChange={(e) => updatePiece(planet.id, piece.id, { orbit: Number(e.target.value) })} />
                </label>
              ) : null}
              <p className="galaxy__muted">{tr("Drag the card to move it.")}</p>
              <button type="button" className="galaxy__btn galaxy__btn--primary" onClick={() => api && placePieceOnCanvas(api, piece) && close()}>
                {tr("Place on canvas")}
              </button>
              <button type="button" className="galaxy__btn galaxy__btn--danger" onClick={() => { removePiece(planet.id, piece.id); setSel({ kind: "planet", planetId: planet.id }); }}>
                {tr("Remove from planet")}
              </button>
            </>
          ) : (
            <>
              <h4>{tr("Planet")}</h4>
              <label>
                {tr("Name")}
                <input value={planet.name} onChange={(e) => renamePlanet(planet.id, e.target.value)} />
              </label>
              <label>
                {tr("Colour")}
                <input type="range" min={0} max={359} value={planet.hue} onChange={(e) => setPlanetHue(planet.id, Number(e.target.value))} className="galaxy__hue" />
              </label>
              <label>
                {tr("Height")}
                <input type="range" min={-12} max={12} step={0.5} value={planet.pos[1]} onChange={(e) => setPlanetHeight(planet.id, Number(e.target.value))} />
              </label>
              <p className="galaxy__muted">{tr("Planets stay on one flat level. Drag a planet to slide it; use Height to lift it.")}</p>
              <p className="galaxy__muted">{planet.pieces.length} {tr("pieces")} · {data.threads.filter((t) => t.a === planet.id || t.b === planet.id).length} {tr("threads")}</p>
              {!focus && (
                <button type="button" className="galaxy__btn galaxy__btn--primary" onClick={() => engineRef.current?.flyToPlanet(planet.id)}>
                  {tr("Enter planet")}
                </button>
              )}
              <button
                type="button"
                className="galaxy__btn galaxy__btn--danger"
                onClick={() => {
                  if (!planet.pieces.length || window.confirm(tr("Delete this planet and its pieces?"))) {
                    if (focus === planet.id) {
                      engineRef.current?.flyToGalaxy();
                    }
                    removePlanet(planet.id);
                    setSel(null);
                  }
                }}
              >
                {tr("Delete planet")}
              </button>
            </>
          )}
        </aside>
      )}

      <div className="galaxy__hint">
        {scope === "project"
          ? tr("Every canvas is a solar system: the sun is the canvas, its planets orbit around it · click one and press Open canvas · Esc to close")
          : focus
          ? tr("Drag to turn the planet · scroll to zoom · drag a card to move it · double-click a card to place it on the canvas · Esc to go back")
          : tr("Drag to orbit · scroll to zoom · drag a planet to move it · double-click a planet to enter it · Esc to close")}
      </div>
    </div>
  );
};
