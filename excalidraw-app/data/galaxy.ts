/**
 * Galaxy: planets that hold copies of pieces of a canvas, joined by threads.
 *
 * Saved next to the canvas as "<canvas>.excalidraw.galaxy.json" (like the autosave journal),
 * or in the browser's storage when the canvas has no folder. The canvas file itself is never
 * touched, so it stays a normal Excalidraw file.
 */
import { getLazyFile, readLazyBase64 } from "@excalidraw/element";
import { exportScene } from "@excalidraw/excalidraw";
import { createStore, get, set } from "idb-keyval";
import { useSyncExternalStore } from "react";

import { getWorkspaceDirFor } from "./journal";
import { activeProject } from "./workspace";

import type { ExcalidrawElement, FileId } from "@excalidraw/element/types";
import type { BinaryFileData, BinaryFiles } from "@excalidraw/excalidraw/types";

export type Piece = {
  id: string;
  title: string;
  /** position on the sphere, degrees */
  lat: number;
  lon: number;
  /** card width as a fraction of the planet radius */
  size: number;
  /** set = a satellite: distance from the planet centre (planet radius = 1), tied to the surface by a rope */
  orbit?: number;
  thumb: string;
  /** thumbnail aspect (width / height) */
  aspect: number;
  elements: ExcalidrawElement[];
  files: Record<string, BinaryFileData>;
  created: number;
};

export type Planet = {
  id: string;
  name: string;
  /** hue 0-360, drives the planet's colours */
  hue: number;
  pos: [number, number, number];
  pieces: Piece[];
};

export type Thread = { id: string; a: string; b: string };

export type GalaxyData = {
  type: "atlas-galaxy";
  version: 1;
  /** planets lie on one flat level (height 0) unless the user lifted one; older files had free heights */
  layout?: "plane";
  planets: Planet[];
  threads: Thread[];
};

const EMPTY = (): GalaxyData => ({
  type: "atlas-galaxy",
  version: 1,
  layout: "plane",
  planets: [],
  threads: [],
});

const idb = createStore("atlas-galaxy-db", "galaxy");
const fileNameFor = (canvas: string) => `${canvas}.galaxy.json`;
const localKey = (canvas: string | null) => canvas ?? "__unsaved__";

let data: GalaxyData = EMPTY();
let loadedKey: string | null = null;
let loadedFor: string | null | undefined;
const listeners = new Set<() => void>();
let saveTimer = 0;

const emit = () => listeners.forEach((cb) => cb());
export const subscribeGalaxy = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
export const getGalaxy = () => data;
export const useGalaxy = () => useSyncExternalStore(subscribeGalaxy, getGalaxy);
export const galaxyCanvasName = () => activeProject.name;

const rid = () => Math.random().toString(36).slice(2, 10);

// ---------- storage ----------

const parse = (raw: unknown): GalaxyData => {
  const d = raw as Partial<GalaxyData> | null;
  if (!d || d.type !== "atlas-galaxy" || !Array.isArray(d.planets)) {
    return EMPTY();
  }
  let planets = d.planets as Planet[];
  if (d.layout !== "plane") {
    // an older galaxy: its planets floated at random heights. Bring them all onto one level once;
    // after that, heights are only what the user sets.
    planets = planets.map((p) => ({ ...p, pos: [p.pos[0], 0, p.pos[2]] as [number, number, number] }));
  }
  return {
    type: "atlas-galaxy",
    version: 1,
    layout: "plane",
    planets,
    threads: Array.isArray(d.threads) ? (d.threads as Thread[]) : [],
  };
};

export const loadGalaxy = async () => {
  const canvas = activeProject.name;
  const key = localKey(canvas);
  if (loadedKey === key) {
    return;
  }
  if (loadedKey !== null) {
    await saveGalaxyNow(); // finish writing the previous canvas's galaxy first
  }
  loadedKey = key;
  loadedFor = canvas;
  let next = EMPTY();
  try {
    const dir = canvas ? await getWorkspaceDirFor(canvas) : null;
    if (dir) {
      try {
        const handle = await dir.getFileHandle(fileNameFor(canvas!));
        next = parse(JSON.parse(await (await handle.getFile()).text()));
      } catch {
        // no galaxy file yet
      }
    } else {
      next = parse(await get(key, idb));
    }
  } catch (e) {
    console.warn("galaxy could not be loaded", e);
  }
  data = next;
  emit();
};

const flush = async () => {
  const canvas = loadedFor ?? null;
  const key = localKey(canvas);
  try {
    const dir = canvas ? await getWorkspaceDirFor(canvas) : null;
    if (dir) {
      const handle = await dir.getFileHandle(fileNameFor(canvas!), { create: true });
      const w = await handle.createWritable();
      await w.write(JSON.stringify(data));
      await w.close();
    } else {
      await set(key, data, idb);
    }
  } catch (e) {
    console.warn("galaxy could not be saved", e);
  }
};

const change = (next: GalaxyData) => {
  data = next;
  emit();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flush(), 800);
};

/** write now (used when the view closes) */
export const saveGalaxyNow = async () => {
  window.clearTimeout(saveTimer);
  await flush();
};

// ---------- planets ----------

/** a spot for the next planet: a spiral around the centre so planets never overlap */
const nextPos = (index: number): [number, number, number] => {
  const a = index * 2.399963; // golden angle
  const r = 6 + Math.sqrt(index) * 6.5;
  return [Math.cos(a) * r, 0, Math.sin(a) * r];
};

/** first spiral slot that is not already taken (deleting or moving planets must never cause an overlap) */
const freePos = (): [number, number, number] => {
  for (let i = 0; i < 400; i++) {
    const c = nextPos(i);
    const taken = data.planets.some((p) => Math.hypot(p.pos[0] - c[0], p.pos[2] - c[2]) < 5);
    if (!taken) {
      return c;
    }
  }
  return nextPos(data.planets.length);
};

export const addPlanet = (name: string): Planet => {
  const planet: Planet = {
    id: rid(),
    name: name.trim() || `Planet ${data.planets.length + 1}`,
    hue: Math.round((data.planets.length * 47 + 190) % 360),
    pos: freePos(),
    pieces: [],
  };
  change({ ...data, planets: [...data.planets, planet] });
  return planet;
};

const mapPlanet = (id: string, fn: (p: Planet) => Planet) =>
  change({ ...data, planets: data.planets.map((p) => (p.id === id ? fn(p) : p)) });

export const renamePlanet = (id: string, name: string) =>
  mapPlanet(id, (p) => ({ ...p, name }));
export const movePlanet = (id: string, pos: [number, number, number]) =>
  mapPlanet(id, (p) => ({ ...p, pos }));
/** lift (or sink) a planet above the flat level; 0 puts it back */
export const setPlanetHeight = (id: string, h: number) =>
  mapPlanet(id, (p) => ({ ...p, pos: [p.pos[0], h, p.pos[2]] }));
export const setPlanetHue = (id: string, hue: number) =>
  mapPlanet(id, (p) => ({ ...p, hue }));
export const removePlanet = (id: string) =>
  change({
    ...data,
    planets: data.planets.filter((p) => p.id !== id),
    threads: data.threads.filter((t) => t.a !== id && t.b !== id),
  });

/** adds a thread, or removes it when the two planets are already joined */
export const toggleThread = (a: string, b: string) => {
  if (a === b) {
    return;
  }
  const hit = data.threads.find(
    (t) => (t.a === a && t.b === b) || (t.a === b && t.b === a),
  );
  change({
    ...data,
    threads: hit
      ? data.threads.filter((t) => t !== hit)
      : [...data.threads, { id: rid(), a, b }],
  });
};
export const removeThread = (id: string) =>
  change({ ...data, threads: data.threads.filter((t) => t.id !== id) });

// ---------- pieces ----------

/** a free spot on the sphere: golden-angle spiral from the "front" (equator, lon 0) */
const freeSpot = (planet: Planet): { lat: number; lon: number } => {
  const spot = (n: number) => ({
    lat: Math.max(-62, Math.min(62, Math.sin(n * 2.1) * 48)),
    lon: ((n * 137.508) % 360) - 180,
  });
  const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
    const d = Math.abs(((a.lon - b.lon + 540) % 360) - 180);
    return Math.hypot(d * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180), a.lat - b.lat);
  };
  let best = spot(0);
  let bestScore = -1;
  for (let n = 0; n < 60; n++) {
    const c = spot(n);
    const score = planet.pieces.length ? Math.min(...planet.pieces.map((p) => dist(c, p))) : 999;
    if (score > bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
};

export const addPiece = (planetId: string, piece: Omit<Piece, "lat" | "lon" | "id" | "created">) => {
  const planet = data.planets.find((p) => p.id === planetId);
  if (!planet) {
    return null;
  }
  const full: Piece = {
    ...piece,
    ...freeSpot(planet),
    id: rid(),
    created: Date.now(),
  };
  mapPlanet(planetId, (p) => ({ ...p, pieces: [...p.pieces, full] }));
  return full;
};

export const updatePiece = (planetId: string, pieceId: string, patch: Partial<Piece>) =>
  mapPlanet(planetId, (p) => ({
    ...p,
    pieces: p.pieces.map((x) => (x.id === pieceId ? { ...x, ...patch } : x)),
  }));

export const removePiece = (planetId: string, pieceId: string) =>
  mapPlanet(planetId, (p) => ({ ...p, pieces: p.pieces.filter((x) => x.id !== pieceId) }));

// ---------- making a piece from the canvas selection ----------

const blobToDataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** images of big canvases are loaded lazily: read their bytes so the piece is self-contained */
const resolveFiles = async (
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles,
): Promise<Record<string, BinaryFileData>> => {
  const out: Record<string, BinaryFileData> = {};
  for (const el of elements) {
    if (el.type !== "image" || !el.fileId || out[el.fileId]) {
      continue;
    }
    const f = files[el.fileId];
    if (f?.dataURL) {
      out[el.fileId] = f;
      continue;
    }
    const lazy = getLazyFile(el.fileId as FileId);
    const b64 = lazy ? await readLazyBase64(el.fileId as FileId) : null;
    if (lazy && b64) {
      out[el.fileId] = {
        id: el.fileId,
        mimeType: lazy.mimeType as BinaryFileData["mimeType"],
        dataURL: `data:${lazy.mimeType};base64,${b64}` as BinaryFileData["dataURL"],
        created: Date.now(),
      };
    }
  }
  return out;
};

export const makePiece = async (
  elements: ExcalidrawElement[],
  files: BinaryFiles,
  title: string,
): Promise<Omit<Piece, "lat" | "lon" | "id" | "created">> => {
  const full = await resolveFiles(elements, files);
  const blob = await exportScene({
    type: "png",
    data: {
      elements: elements as any,
      appState: { exportBackground: true, viewBackgroundColor: "#ffffff" } as any,
      files: full as any,
    },
    config: { maxWidthOrHeight: 900, padding: 12, canvasBackgroundColor: "#ffffff" },
  });
  const bmp = await createImageBitmap(blob);
  const aspect = bmp.width / Math.max(1, bmp.height);
  bmp.close();
  return {
    title,
    size: 0.9,
    thumb: await blobToDataURL(blob),
    aspect,
    elements,
    files: full,
  };
};
