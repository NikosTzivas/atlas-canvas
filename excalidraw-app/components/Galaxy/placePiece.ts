import { randomId } from "@excalidraw/common";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";

import type { ExcalidrawElement } from "@excalidraw/element/types";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

import type { Piece } from "../../data/galaxy";

/** puts a copy of a piece back on the canvas, in the middle of what you are looking at */
export const placePieceOnCanvas = (api: ExcalidrawImperativeAPI, piece: Piece) => {
  if (!piece.elements.length) {
    return false;
  }
  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();
  for (const el of piece.elements) {
    idMap.set(el.id, randomId());
    el.groupIds?.forEach((g) => groupMap.has(g) || groupMap.set(g, randomId()));
  }
  const remap = (id: string | null | undefined) => (id ? idMap.get(id) ?? null : null);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of piece.elements) {
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + el.width);
    maxY = Math.max(maxY, el.y + el.height);
  }
  const s = api.getAppState();
  const centreX = -s.scrollX + s.width / 2 / s.zoom.value;
  const centreY = -s.scrollY + s.height / 2 / s.zoom.value;
  const dx = centreX - (minX + maxX) / 2;
  const dy = centreY - (minY + maxY) / 2;

  const copies = piece.elements.map((el) => {
    const c: any = JSON.parse(JSON.stringify(el));
    c.id = idMap.get(el.id);
    c.x = el.x + dx;
    c.y = el.y + dy;
    c.groupIds = (el.groupIds || []).map((g) => groupMap.get(g) ?? g);
    c.frameId = remap((el as any).frameId);
    if ("containerId" in c) {
      c.containerId = remap(c.containerId);
    }
    if (Array.isArray(c.boundElements)) {
      c.boundElements = c.boundElements
        .map((b: { id: string; type: string }) => ({ ...b, id: idMap.get(b.id) }))
        .filter((b: { id?: string }) => b.id);
    }
    for (const k of ["startBinding", "endBinding"]) {
      if (c[k]) {
        const target = idMap.get(c[k].elementId);
        c[k] = target ? { ...c[k], elementId: target } : null;
      }
    }
    c.index = null;
    c.version = 1;
    c.versionNonce = Math.floor(Math.random() * 2 ** 31);
    c.seed = Math.floor(Math.random() * 2 ** 31);
    c.updated = Date.now();
    return c as ExcalidrawElement;
  });

  const files = Object.values(piece.files);
  if (files.length) {
    api.addFiles(files);
  }
  api.updateScene({
    elements: [...api.getSceneElementsIncludingDeleted(), ...copies],
    appState: { selectedElementIds: Object.fromEntries(copies.map((c) => [c.id, true])) } as any,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return true;
};

