/**
 * Lazy image files.
 *
 * Big `.excalidraw` files embed every image as a base64 `dataURL` inside the
 * JSON. Loading that eagerly keeps hundreds of MB of strings (plus the
 * browser's decoded copies) in memory.
 *
 * Instead, when a big file is opened we only keep an *index*: for every image
 * the byte range of its base64 payload inside the original File. The encoded
 * bytes are read from disk on demand, only when an image is actually needed.
 */
import type { FileId } from "./types";

export type LazyFileSource = {
  /** the original File/Blob the payload lives in (disk backed) */
  blob: Blob;
  /** byte range of the base64 payload (excluding `data:...;base64,` and quotes) */
  start: number;
  end: number;
  mimeType: string;
};

const sources = new Map<FileId, LazyFileSource>();

export const registerLazyFile = (id: FileId, source: LazyFileSource) => {
  sources.set(id, source);
};

export const getLazyFile = (id: FileId) => sources.get(id);

export const hasLazyFiles = () => sources.size > 0;

export const clearLazyFiles = () => {
  sources.clear();
};

/** reads the base64 payload of a lazy file from disk */
export const readLazyBase64 = async (id: FileId): Promise<string | null> => {
  const source = sources.get(id);
  if (!source) {
    return null;
  }
  return source.blob.slice(source.start, source.end).text();
};

const base64ToBytes = (base64: string) => {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
};

/**
 * Decodes one lazy file into a short-lived `blob:` URL that an <img> can load.
 * Caller should `URL.revokeObjectURL()` it once the image has loaded.
 */
export const lazyFileToObjectURL = async (
  id: FileId,
): Promise<string | null> => {
  const source = sources.get(id);
  if (!source) {
    return null;
  }
  const base64 = await source.blob.slice(source.start, source.end).text();
  return URL.createObjectURL(
    new Blob([base64ToBytes(base64) as BlobPart], { type: source.mimeType }),
  );
};
