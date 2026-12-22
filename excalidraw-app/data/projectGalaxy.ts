/**
 * Project galaxy: every canvas of the workspace as a solar system.
 * The "sun" is the canvas, its planets are the planets of that canvas's galaxy file
 * ("<canvas>.excalidraw.galaxy.json"). Read only: it never writes anything.
 */
import { listProjects, loadWorkspaces, queryWorkspacePermission } from "./workspace";

import type { GalaxyData, Planet, Thread } from "./galaxy";

export type SystemInfo = {
  /** key of the canvas in the Projects panel: "<root>/<folders>/<file>" */
  key: string;
  canvas: string;
};

export type ProjectGalaxy = {
  data: GalaxyData;
  /** planet id (sun or planet) -> the canvas it belongs to */
  owner: Map<string, SystemInfo>;
  canvases: number;
};

const MAX_SYSTEMS = 60;
const SUN_HUE = 38;

/** position of system number i: a wide spiral, systems are far apart */
const systemPos = (i: number): [number, number, number] => {
  if (i === 0) {
    return [0, 0, 0];
  }
  const a = i * 2.399963;
  const r = 26 * Math.sqrt(i);
  return [Math.cos(a) * r, Math.sin(i * 1.3) * 3, Math.sin(a) * r];
};

export const loadProjectGalaxy = async (): Promise<ProjectGalaxy> => {
  const planets: Planet[] = [];
  const threads: Thread[] = [];
  const owner = new Map<string, SystemInfo>();
  let n = 0;

  const dirs = await loadWorkspaces();
  const entries: Awaited<ReturnType<typeof listProjects>> = [];
  for (let i = 0; i < dirs.length; i++) {
    try {
      if ((await queryWorkspacePermission(dirs[i])) === "granted") {
        entries.push(...(await listProjects(dirs[i], i)));
      }
    } catch {
      // an unreadable folder just has no systems
    }
  }
  // most recently used canvases first: they end up near the centre
  entries.sort((a, b) => b.lastModified - a.lastModified);

  for (const entry of entries.slice(0, MAX_SYSTEMS)) {
    const info: SystemInfo = { key: entry.key, canvas: entry.name };
    const centre = systemPos(n);
    const sunId = `sun:${n}`;
    planets.push({
      id: sunId,
      name: entry.name.replace(/\.excalidraw$/i, ""),
      hue: SUN_HUE,
      pos: centre,
      pieces: [],
    });
    owner.set(sunId, info);

    let galaxy: Partial<GalaxyData> | null = null;
    try {
      const h = await entry.parent.getFileHandle(`${entry.name}.galaxy.json`);
      galaxy = JSON.parse(await (await h.getFile()).text());
    } catch {
      // this canvas has no galaxy yet: a lonely sun
    }
    const own = Array.isArray(galaxy?.planets) ? (galaxy!.planets as Planet[]) : [];
    own.forEach((p, k) => {
      const ring = Math.floor(k / 6);
      const a = ((k % 6) / 6) * Math.PI * 2 + ring * 0.5;
      const r = 9 + ring * 5.5;
      const id = `${n}:${p.id}`;
      planets.push({
        id,
        name: p.name,
        hue: p.hue,
        pos: [centre[0] + Math.cos(a) * r, centre[1] + Math.sin(k * 1.7) * 1.2, centre[2] + Math.sin(a) * r],
        // only what is drawn: the thumbnail cards (no elements, no image files: they can be huge)
        pieces: (p.pieces ?? []).map((x) => ({ ...x, elements: [], files: {} })),
      });
      owner.set(id, info);
      threads.push({ id: `t${n}:${k}`, a: sunId, b: id });
    });
    n++;
  }

  return {
    data: { type: "atlas-galaxy", version: 1, planets, threads },
    owner,
    canvases: n,
  };
};
