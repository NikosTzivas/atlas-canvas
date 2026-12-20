import clsx from "clsx";
import { useEffect, useRef, useState } from "react";

import { getLazyFile, readLazyBase64 } from "@excalidraw/element";
import { isImageElement } from "@excalidraw/element";

import { exportScene } from "../../scene/export";
import { t } from "../../i18n";
import { useApp } from "../App.context";

import "./Minimap.scss";

import type { BinaryFileData, BinaryFiles } from "../../types";

/**
 * The minimap isn't available in editors shorter than this (px): it shares
 * the left edge with the styles panel, which would be left with no room.
 */
export const MINIMAP_MIN_EDITOR_HEIGHT = 500;

const SIZES = [
  { w: 200, h: 140 },
  { w: 320, h: 220 },
  { w: 480, h: 320 },
] as const;

const getLang = () =>
  (document.documentElement.lang || navigator.language || "en")
    .toLowerCase()
    .startsWith("el")
    ? "el"
    : "en";

const LABELS = {
  en: { export: "PNG", exportTitle: "Export the whole canvas as PNG (Shift+click: include images)", size: "Change size", busy: "…" },
  el: { export: "PNG", exportTitle: "Εξαγωγή όλου του καμβά σε PNG (Shift+κλικ: με εικόνες)", size: "Αλλαγή μεγέθους", busy: "…" },
};

export const Minimap = ({ className }: { className?: string }) => {
  const app = useApp();
  const containerRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [sizeIndex, setSizeIndex] = useState(() => {
    const w = parseInt(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--atlas-minimap-w",
      ),
      10,
    );
    const i = SIZES.findIndex((s) => s.w === w);
    return i === -1 ? 0 : i;
  });
  const L = LABELS[getLang()];

  useEffect(() => {
    const container = containerRef.current!;
    let controller: { destroy: () => void } | null = null;
    let isUnmounted = false;

    // the minimap is off by default, so what drives it isn't part of the
    // initial bundle
    import("./minimap-controller.chunk")
      .then(({ MinimapController }) => {
        if (!isUnmounted) {
          controller = new MinimapController(app, container);
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load the minimap", error);
      });

    return () => {
      isUnmounted = true;
      controller?.destroy();
    };
  }, [app]);

  const cycleSize = () => {
    const next = (sizeIndex + 1) % SIZES.length;
    setSizeIndex(next);
    const root = document.documentElement;
    root.style.setProperty("--atlas-minimap-w", `${SIZES[next].w}px`);
    root.style.setProperty("--atlas-minimap-h", `${SIZES[next].h}px`);
    window.dispatchEvent(new CustomEvent("atlas-minimap-size", { detail: SIZES[next] }));
  };

  const exportPng = async (withImages: boolean) => {
    const elements = app.scene.getNonDeletedElements();
    if (!elements.length || busy) {
      return;
    }
    setBusy(true);
    try {
      let files: BinaryFiles = app.files;
      if (withImages) {
        // images that are still only on disk (lazy files) are read one by one
        files = { ...files };
        for (const el of elements) {
          if (!isImageElement(el) || !el.fileId || files[el.fileId]) {
            continue;
          }
          const src = getLazyFile(el.fileId);
          const base64 = src ? await readLazyBase64(el.fileId) : null;
          if (src && base64) {
            files[el.fileId] = {
              id: el.fileId,
              mimeType: src.mimeType,
              dataURL: `data:${src.mimeType};base64,${base64}`,
              created: Date.now(),
            } as BinaryFileData;
          }
        }
      }
      const blob = await exportScene({
        type: "png",
        data: { elements, appState: app.state, files },
        config: {
          maxWidthOrHeight: 4096,
          padding: 40,
          canvasBackgroundColor: app.state.viewBackgroundColor || "#ffffff",
        },
      });
      if (blob) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${(app.getName() || "canvas").replace(/[^\w.-]+/g, "_")}-map.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
    } catch (error) {
      console.error("Minimap export failed", error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className={clsx("minimap", className)}
      role="img"
      aria-label={t("labels.minimap")}
    >
      <div className="minimap__tools" data-minimap-ui>
        <button
          type="button"
          className="minimap__btn"
          title={L.size}
          aria-label={L.size}
          onClick={cycleSize}
        >
          <svg viewBox="0 0 24 24">
            <path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7" />
          </svg>
        </button>
        <button
          type="button"
          className="minimap__btn"
          title={L.exportTitle}
          aria-label={L.exportTitle}
          disabled={busy}
          onClick={(e) => exportPng(e.shiftKey)}
        >
          <svg viewBox="0 0 24 24">
            <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
          </svg>
          {busy ? L.busy : L.export}
        </button>
      </div>
    </div>
  );
};
