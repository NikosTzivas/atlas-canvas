/**
 * Bridge between the search panel and an optional "text found inside images" index.
 * The host app (see excalidraw-app/data/ocr.ts) registers a provider; when none is
 * registered the search behaves exactly like upstream Excalidraw.
 */
export type ImageTextHit = {
  elementId: string;
  fileId: string;
  /** a short piece of the recognised text around the match */
  snippet: string;
  /** where the query starts inside the snippet */
  matchStart: number;
};

export type ImageTextStatus = {
  enabled: boolean;
  /** images in the scene that still need reading, or were read */
  total: number;
  done: number;
  running: boolean;
  error: string | null;
};

export type ImageTextProvider = {
  search(
    query: string,
    images: readonly { id: string; fileId: string }[],
  ): ImageTextHit[];
  getStatus(): ImageTextStatus;
  /** translated texts, supplied by the host app */
  labels(): { title: string; progress: string; paused: string };
  /** called when new text became available or the status changed */
  subscribe(cb: () => void): () => void;
};

let provider: ImageTextProvider | null = null;
const listeners = new Set<() => void>();

export const registerImageTextProvider = (next: ImageTextProvider | null) => {
  provider = next;
  listeners.forEach((cb) => cb());
};

export const getImageTextProvider = () => provider;

export const subscribeImageTextProvider = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
