/**
 * Streams through a big `.excalidraw` file WITHOUT loading it into memory and
 * builds
 *   - `skeleton`: the JSON text with every image payload replaced by "" (small)
 *   - `ranges`:   byte range of each stripped base64 payload, in file order
 *
 * Only raster image payloads (`data:image/png|jpeg|webp|gif|avif|bmp;base64,`)
 * are stripped. Everything else (svg, text, elements) stays in the skeleton.
 */

export type LazyRange = {
  start: number;
  end: number;
  mimeType: string;
};

export type LazyScanResult = {
  skeleton: string;
  ranges: LazyRange[];
};

const CHUNK_SIZE = 16 * 1024 * 1024;
/** bytes kept back between chunks so a marker split across chunks is found */
const CARRY = 256;

const MARKER =
  /("dataURL"\s*:\s*")data:(image\/(?:png|jpeg|jpg|webp|gif|avif|bmp));base64,/g;

const latin1 = new TextDecoder("latin1");

const concat = (
  a: Uint8Array<ArrayBufferLike>,
  b: Uint8Array<ArrayBufferLike>,
): Uint8Array<ArrayBufferLike> => {
  if (!a.length) {
    return b;
  }
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

export const scanExcalidrawBlob = async (
  blob: Blob,
  onProgress?: (fraction: number) => void,
  /** only overridden by tests, to exercise chunk boundaries */
  chunkSize = CHUNK_SIZE,
): Promise<LazyScanResult> => {
  const emitted: Uint8Array[] = [];
  const ranges: LazyRange[] = [];

  /** bytes not yet emitted/consumed, `pending[0]` is at absolute `pendingBase` */
  let pending: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  let pendingBase = 0;

  let inPayload = false;
  let payloadStart = 0;
  let payloadMime = "";

  const total = blob.size;

  for (let offset = 0; offset < total; offset += chunkSize) {
    const chunk = new Uint8Array(
      await blob.slice(offset, Math.min(offset + chunkSize, total)).arrayBuffer(),
    );

    if (inPayload) {
      const q = latin1.decode(chunk).indexOf('"');
      if (q === -1) {
        // whole chunk is still payload
        pendingBase = offset + chunk.length;
        continue;
      }
      ranges.push({
        start: payloadStart,
        end: offset + q,
        mimeType: payloadMime,
      });
      inPayload = false;
      pending = chunk.subarray(q);
      pendingBase = offset + q;
    } else {
      pending = concat(pending, chunk);
    }

    // consume markers inside `pending` (decode once, then walk a cursor)
    const text = latin1.decode(pending);
    let cursor = 0;
    /** index in `pending` up to which bytes are already emitted */
    let emitFrom = 0;

    while (!inPayload) {
      MARKER.lastIndex = cursor;
      const m = MARKER.exec(text);

      if (!m) {
        // hold back the tail: a marker may continue in the next chunk
        const cut = Math.max(emitFrom, pending.length - CARRY);
        if (cut > emitFrom) {
          emitted.push(pending.slice(emitFrom, cut));
        }
        pendingBase += cut;
        pending = pending.slice(cut);
        break;
      }

      // keep everything up to and including the opening quote of the value
      const keepUntil = m.index + m[1].length;
      emitted.push(pending.slice(emitFrom, keepUntil));
      const payloadStartInPending = m.index + m[0].length;
      const q = text.indexOf('"', payloadStartInPending);

      if (q !== -1) {
        ranges.push({
          start: pendingBase + payloadStartInPending,
          end: pendingBase + q,
          mimeType: m[2],
        });
        emitFrom = q;
        cursor = q;
      } else {
        inPayload = true;
        payloadStart = pendingBase + payloadStartInPending;
        payloadMime = m[2];
        pending = new Uint8Array(0);
        pendingBase = offset + chunk.length;
      }
    }

    onProgress?.(Math.min(1, (offset + chunk.length) / total));
  }

  if (inPayload) {
    throw new Error("Unterminated image payload");
  }
  if (pending.length) {
    emitted.push(pending);
  }

  const skeleton = new TextDecoder("utf-8").decode(
    await new Blob(emitted as BlobPart[]).arrayBuffer(),
  );

  return { skeleton, ranges };
};
