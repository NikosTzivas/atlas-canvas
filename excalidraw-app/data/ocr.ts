/**
 * Reads the text inside images (OCR) so the search panel can find it.
 *
 * - Runs fully offline: the Tesseract engine, its worker and the English + Greek models are
 *   shipped with the app (see scripts/copy-ocr-assets.mjs).
 * - Works in the background, one image at a time, only while the page is idle.
 * - The result for every image is stored once (IndexedDB, keyed by the image's content hash),
 *   so an image is never read twice.
 */
import { getLazyFile, lazyFileToObjectURL } from "@excalidraw/element";
import { registerImageTextProvider } from "@excalidraw/excalidraw";
import { createStore, entries, setMany } from "idb-keyval";
import { useSyncExternalStore } from "react";

import { getSettings, subscribeSettings } from "./settings";
import { tr } from "./i18n";

import type { ImageTextHit, ImageTextStatus } from "@excalidraw/excalidraw";
import type { FileId } from "@excalidraw/element/types";

const MAX_SIDE = 2600;
const MIN_SIDE = 28;

type Source = () => Promise<Blob | null>;

const store = createStore("atlas-ocr-v1-db", "texts");
const texts = new Map<string, string>(); // fileId → recognised text ("" = no text found)
const norm = new Map<string, string>(); // fileId → normalised text used for matching
const sources = new Map<string, Source>(); // images of the open canvas that are not read yet
const sceneFiles = new Set<string>(); // every image file of the open canvas
const listeners = new Set<() => void>();

let worker: any = null;
let workerFailed: string | null = null;
let running = false;
let paused = false;
let loaded = false;
let notifyTimer = 0;
let pendingSave: [string, string][] = [];
let saveTimer = 0;

/** lower-case, no accents (Greek tonos included), final sigma folded; one output unit per input unit */
export const normalizeText = (input: string) => {
  let out = "";
  for (const ch of input) {
    let c = ch.normalize("NFD").replace(/\p{M}/gu, "") || ch;
    c = c.toLowerCase();
    if (c === "ς") {
      c = "σ";
    }
    out += c.length === ch.length ? c : ch.toLowerCase().slice(0, ch.length);
  }
  return out;
};

const emit = () => {
  window.clearTimeout(notifyTimer);
  notifyTimer = window.setTimeout(() => listeners.forEach((cb) => cb()), 350);
};

const status = (): ImageTextStatus => {
  let done = 0;
  sceneFiles.forEach((id) => {
    if (texts.has(id)) {
      done++;
    }
  });
  return {
    enabled: getSettings().ocr,
    total: sceneFiles.size,
    done,
    running: running && getSettings().ocr,
    error: workerFailed,
  };
};

let cachedStatus: { key: string; value: ImageTextStatus } | null = null;
const statusSnapshot = () => {
  const s = status();
  const key = `${s.enabled}|${s.total}|${s.done}|${s.running}|${s.error}`;
  if (cachedStatus?.key !== key) {
    cachedStatus = { key, value: s };
  }
  return cachedStatus.value;
};

export const useOcrStatus = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    statusSnapshot,
  );

const loadStored = async () => {
  if (loaded) {
    return;
  }
  loaded = true;
  try {
    for (const [key, value] of await entries<string, string>(store)) {
      texts.set(String(key), value);
    }
  } catch (e) {
    console.warn("ocr cache unavailable", e);
  }
  emit();
};

const persist = (fileId: string, text: string) => {
  pendingSave.push([fileId, text]);
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const batch = pendingSave;
    pendingSave = [];
    setMany(batch, store).catch(() => undefined);
  }, 1500);
};

const assetUrl = (rel: string) => new URL(rel, document.baseURI).href;

const getWorker = async () => {
  if (worker) {
    return worker;
  }
  const { createWorker } = await import("tesseract.js");
  worker = await createWorker(["eng", "ell"], 1, {
    workerPath: assetUrl("ocr/worker.min.js"),
    corePath: assetUrl("ocr/core"),
    langPath: assetUrl("ocr/lang"),
    workerBlobURL: false,
    gzip: true,
    cacheMethod: "none",
  });
  return worker;
};

const idle = () =>
  new Promise<void>((resolve) => {
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, o?: { timeout: number }) => void)
      | undefined;
    if (ric) {
      ric(() => resolve(), { timeout: 3000 });
    } else {
      window.setTimeout(resolve, 60);
    }
  });

/** downscale very large screenshots so recognition stays fast and light on memory */
const prepare = async (blob: Blob): Promise<Blob | null> => {
  const bmp = await createImageBitmap(blob);
  try {
    const longest = Math.max(bmp.width, bmp.height);
    if (Math.min(bmp.width, bmp.height) < MIN_SIDE) {
      return null;
    }
    if (longest <= MAX_SIDE) {
      return blob;
    }
    const k = MAX_SIDE / longest;
    const canvas = new OffscreenCanvas(
      Math.round(bmp.width * k),
      Math.round(bmp.height * k),
    );
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    bmp.close();
  }
};

const readOne = async (fileId: string, source: Source) => {
  const blob = await source();
  if (!blob) {
    return "";
  }
  const input = await prepare(blob);
  if (!input) {
    return "";
  }
  const w = await getWorker();
  const { data } = await w.recognize(input);
  const words: { text: string; confidence: number }[] | undefined = data.words;
  const text = (
    words
      ? words.filter((x) => x.confidence >= 45).map((x) => x.text).join(" ")
      : String(data.text || "")
  )
    .replace(/\s+/g, " ")
    .trim();
  return text;
};

/** heavy full-screen views (the galaxy) ask OCR to stand still while they are open */
export const setOcrPaused = (value: boolean) => {
  paused = value;
  if (!value && sources.size) {
    void pump();
  }
};

const pump = async () => {
  if (running) {
    return;
  }
  running = true;
  emit();
  try {
    await loadStored();
    while (getSettings().ocr && sources.size && !paused) {
      const [fileId, source] = sources.entries().next().value as [string, Source];
      sources.delete(fileId);
      if (texts.has(fileId)) {
        continue;
      }
      await idle();
      try {
        const text = await readOne(fileId, source);
        texts.set(fileId, text);
        persist(fileId, text);
      } catch (e: any) {
        if (!worker) {
          workerFailed = String(e?.message || e);
          console.warn("OCR engine failed to start", e);
          break;
        }
        // one unreadable image must not stop the rest
        texts.set(fileId, "");
      }
      emit();
    }
  } finally {
    running = false;
    emit();
  }
};

let sceneTimer = 0;
let lastKey = "";

/** call from the editor's onChange; cheap when nothing about the images changed */
export const noteScene = (
  elements: readonly { type: string; isDeleted: boolean; fileId?: string | null }[],
  getFiles: () => Record<string, { dataURL?: string; mimeType?: string }>,
) => {
  window.clearTimeout(sceneTimer);
  sceneTimer = window.setTimeout(() => {
    const ids: string[] = [];
    for (const el of elements) {
      if (el.type === "image" && !el.isDeleted && el.fileId) {
        ids.push(String(el.fileId));
      }
    }
    const key = ids.join("|");
    if (key === lastKey) {
      return;
    }
    lastKey = key;
    sceneFiles.clear();
    sources.clear();
    const files = getFiles();
    for (const id of new Set(ids)) {
      sceneFiles.add(id);
      if (texts.has(id)) {
        continue;
      }
      sources.set(id, async () => {
        const lazy = getLazyFile(id as FileId);
        if (lazy) {
          const url = await lazyFileToObjectURL(id as FileId);
          if (!url) {
            return null;
          }
          try {
            return await (await fetch(url)).blob();
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        const dataURL = getFiles()[id]?.dataURL ?? files[id]?.dataURL;
        return dataURL ? await (await fetch(dataURL)).blob() : null;
      });
    }
    // the stored results may not be loaded yet: loadStored() runs inside pump()
    emit();
    if (getSettings().ocr && sources.size) {
      void pump();
    }
  }, 1200);
};

const search = (
  query: string,
  images: readonly { id: string; fileId: string }[],
): ImageTextHit[] => {
  const q = normalizeText(query.trim());
  if (!q) {
    return [];
  }
  const out: ImageTextHit[] = [];
  for (const img of images) {
    const text = texts.get(img.fileId);
    if (!text) {
      continue;
    }
    let n = norm.get(img.fileId);
    if (n === undefined) {
      n = normalizeText(text);
      norm.set(img.fileId, n);
    }
    const at = n.indexOf(q);
    if (at < 0) {
      continue;
    }
    const from = Math.max(0, at - 24);
    out.push({
      elementId: img.id,
      fileId: img.fileId,
      snippet: text.slice(from, at + q.length + 60),
      matchStart: at - from,
    });
  }
  return out;
};

export const startOcr = () => {
  void loadStored();
  registerImageTextProvider({
    search,
    getStatus: statusSnapshot,
    labels: () => ({
      title: tr("Text in images"),
      progress: tr("Reading images in the background…"),
      paused: tr("Image reading is paused"),
    }),
    subscribe: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  });
  subscribeSettings(() => {
    if (getSettings().ocr && sources.size) {
      void pump();
    }
    emit();
  });
};
