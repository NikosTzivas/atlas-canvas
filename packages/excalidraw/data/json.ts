import {
  EXPORT_DATA_TYPES,
  getExportSource,
  MIME_TYPES,
  VERSIONS,
} from "@excalidraw/common";

import { getLazyFile, getSceneVersion, hasLazyFiles } from "@excalidraw/element";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import type { MaybePromise } from "@excalidraw/common/utility-types";

import { cleanAppStateForExport, clearAppStateForDatabase } from "../appState";

import {
  isImageFileHandle,
  loadFromBlob,
  reindexLazyFilesFromBlob,
} from "./blob";
import { fileOpen, fileSave } from "./filesystem";

import type { AppState, BinaryFiles, LibraryItems } from "../types";
import type { BinaryFileData as FileData } from "../types";
import type { ExportedDataState, ExportedLibraryData } from "./types";

export type JSONExportData = {
  elements: readonly ExcalidrawElement[];
  appState: AppState;
  files: BinaryFiles;
};

/**
 * Strips out files which are only referenced by deleted elements
 */
const filterOutDeletedFiles = (
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles,
) => {
  const nextFiles: BinaryFiles = {};
  for (const element of elements) {
    if (
      !element.isDeleted &&
      "fileId" in element &&
      element.fileId &&
      files[element.fileId]
    ) {
      nextFiles[element.fileId] = files[element.fileId];
    }
  }
  return nextFiles;
};

const LAZY_TOKEN_PREFIX = "__XL__";
const LAZY_TOKEN_SUFFIX = "__LX__";
const LAZY_TOKEN_REGEX = /"__XL__([^"]+?)__LX__"/g;

/** swaps empty (lazy, still on disk) payloads for placeholders we can splice */
const tokenizeLazyFiles = (files: BinaryFiles): BinaryFiles => {
  const out: BinaryFiles = {};
  for (const [id, file] of Object.entries(files)) {
    out[id] =
      !file.dataURL && getLazyFile(id as FileData["id"])
        ? {
            ...file,
            dataURL: `${LAZY_TOKEN_PREFIX}${id}${LAZY_TOKEN_SUFFIX}` as any,
          }
        : file;
  }
  return out;
};

/**
 * Serializes the scene as Blob parts. Images that were never loaded into
 * memory are spliced in straight from the original file (`Blob.slice` is
 * lazy), so saving a 500 MB scene never builds a 500 MB string.
 */
export const serializeAsJSONBlob = (
  elements: readonly ExcalidrawElement[],
  appState: Partial<AppState>,
  files: BinaryFiles,
): Blob => {
  if (!hasLazyFiles()) {
    return new Blob([serializeAsJSON(elements, appState, files, "local")], {
      type: MIME_TYPES.excalidraw,
    });
  }
  const text = serializeAsJSON(elements, appState, files, "local", true);
  const parts: BlobPart[] = [];
  let last = 0;
  for (const match of text.matchAll(LAZY_TOKEN_REGEX)) {
    const source = getLazyFile(match[1] as FileData["id"]);
    parts.push(text.slice(last, match.index));
    if (source) {
      parts.push(
        `"data:${source.mimeType};base64,`,
        source.blob.slice(source.start, source.end),
        `"`,
      );
    } else {
      parts.push(`""`);
    }
    last = match.index! + match[0].length;
  }
  parts.push(text.slice(last));
  return new Blob(parts, { type: MIME_TYPES.excalidraw });
};

export const serializeAsJSON = (
  elements: readonly ExcalidrawElement[],
  appState: Partial<AppState>,
  files: BinaryFiles,
  type: "local" | "database",
  /** internal: see `serializeAsJSONBlob` */
  keepLazyPlaceholders = false,
): string => {
  const data: ExportedDataState = {
    type: EXPORT_DATA_TYPES.excalidraw,
    version: VERSIONS.excalidraw,
    source: getExportSource(),
    elements,
    appState:
      type === "local"
        ? cleanAppStateForExport(appState)
        : clearAppStateForDatabase(appState),
    files:
      type === "local"
        ? keepLazyPlaceholders
          ? tokenizeLazyFiles(filterOutDeletedFiles(elements, files))
          : filterOutDeletedFiles(elements, files)
        : // will be stripped from JSON
          undefined,
  };

  return JSON.stringify(data, null, 2);
};

let lastSavedSceneVersion: number | null = null;

/** remembers the scene as "saved" (after opening or saving it to a file) */
export const markSceneSaved = (elements: readonly ExcalidrawElement[]) => {
  lastSavedSceneVersion = getSceneVersion(elements);
  forcedDirty = false;
};

/** something that is saved in the file but is not an element changed (e.g. the bookmarks) */
let forcedDirty = false;
export const markSceneDirty = () => {
  forcedDirty = true;
};

/** whether the scene changed since it was last opened or saved to a file */
export const isSceneDirty = (elements: readonly ExcalidrawElement[]) =>
  lastSavedSceneVersion !== null &&
  (forcedDirty || getSceneVersion(elements) !== lastSavedSceneVersion);

export const saveAsJSON = async ({
  data,
  filename,
  fileHandle,
}: {
  data: MaybePromise<JSONExportData>;
  filename: string;
  fileHandle: AppState["fileHandle"];
}) => {
  let savedElements: readonly ExcalidrawElement[] | null = null;
  const blob = Promise.resolve(data).then(({ elements, appState, files }) => {
    savedElements = elements;
    return serializeAsJSONBlob(elements, appState, files);
  });

  const savedFileHandle = await fileSave(blob, {
    name: filename,
    extension: "excalidraw",
    description: "Excalidraw file",
    fileHandle: isImageFileHandle(fileHandle) ? null : fileHandle,
  });
  if (savedElements) {
    markSceneSaved(savedElements);
  }
  if (hasLazyFiles() && savedFileHandle) {
    // the file on disk was replaced: point lazy images at the new one
    try {
      await reindexLazyFilesFromBlob(await savedFileHandle.getFile());
    } catch (error: any) {
      console.warn("could not re-index saved file", error);
    }
  }
  return { fileHandle: savedFileHandle };
};

export const loadFromJSON = async (
  localAppState: AppState,
  localElements: readonly ExcalidrawElement[] | null,
) => {
  const file = await fileOpen({
    description: "Excalidraw files",
    // ToDo: Be over-permissive until https://bugs.webkit.org/show_bug.cgi?id=34442
    // gets resolved. Else, iOS users cannot open `.excalidraw` files.
    // extensions: ["json", "excalidraw", "png", "svg"],
  });
  return loadFromBlob(file, localAppState, localElements, file.handle);
};

export const serializeLibraryAsJSON = (libraryItems: LibraryItems) => {
  const data: ExportedLibraryData = {
    type: EXPORT_DATA_TYPES.excalidrawLibrary,
    version: VERSIONS.excalidrawLibrary,
    source: getExportSource(),
    libraryItems,
  };
  return JSON.stringify(data, null, 2);
};

export const saveLibraryAsJSON = async (libraryItems: LibraryItems) => {
  const serialized = serializeLibraryAsJSON(libraryItems);
  await fileSave(
    new Blob([serialized], {
      type: MIME_TYPES.excalidrawlib,
    }),
    {
      name: "library",
      extension: "excalidrawlib",
      description: "Excalidraw library file",
    },
  );
};
