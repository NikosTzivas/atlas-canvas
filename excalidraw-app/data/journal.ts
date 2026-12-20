/**
 * Autosave journal: a small side file "<canvas>.excalidraw.journal" next to the
 * canvas in the workspace folder. It holds the current elements (a few MB at
 * most, no image bytes of the big file) plus images added since the file was
 * opened. The big .excalidraw is only rewritten on Ctrl+S / idle / switch.
 */
import type {
  BinaryFileData,
  BinaryFiles,
} from "@excalidraw/excalidraw/types";
import type { ExcalidrawElement } from "@excalidraw/element/types";

import { activeProject, queryWorkspacePermission } from "./workspace";

const VERSION = 1;
export const journalName = (canvasName: string) => `${canvasName}.journal`;

export type JournalData = {
  type: "atlas-journal";
  version: number;
  canvas: string;
  savedAt: number;
  elements: readonly ExcalidrawElement[];
  /** only images that are NOT already inside the canvas file */
  newFiles: Record<string, BinaryFileData>;
};

/** the folder that holds the open canvas, only if we may write there */
export const getWorkspaceDirFor = async (canvasName: string) => {
  const { name, parent, root } = activeProject;
  if (!parent || !root || name !== canvasName) {
    return null;
  }
  return (await queryWorkspacePermission(root)) === "granted" ? parent : null;
};

export const writeJournal = async (
  dir: FileSystemDirectoryHandle,
  canvasName: string,
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles,
) => {
  const newFiles: Record<string, BinaryFileData> = {};
  for (const el of elements) {
    if (el.type === "image" && el.fileId && !el.isDeleted) {
      const f = files[el.fileId];
      // lazy images have an empty dataURL: they live in the canvas file
      if (f && f.dataURL) {
        newFiles[el.fileId] = f;
      }
    }
  }
  const data: JournalData = {
    type: "atlas-journal",
    version: VERSION,
    canvas: canvasName,
    savedAt: Date.now(),
    elements,
    newFiles,
  };
  const handle = await dir.getFileHandle(journalName(canvasName), {
    create: true,
  });
  const writable = await handle.createWritable(); // atomic: swapped on close()
  await writable.write(new Blob([JSON.stringify(data)]));
  await writable.close();
};

export const readJournal = async (
  dir: FileSystemDirectoryHandle,
  canvasName: string,
): Promise<JournalData | null> => {
  try {
    const handle = await dir.getFileHandle(journalName(canvasName));
    const data = JSON.parse(await (await handle.getFile()).text());
    return data?.type === "atlas-journal" && data.canvas === canvasName
      ? data
      : null;
  } catch {
    return null;
  }
};

export const removeJournal = async (
  dir: FileSystemDirectoryHandle,
  canvasName: string,
) => {
  try {
    await dir.removeEntry(journalName(canvasName));
  } catch {
    // no journal: nothing to do
  }
};
