/** Pure merge rules shared by the tablet side of sync (kept free of app imports). */
export type SyncElement = {
  id: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  index?: string | null;
};

export const isNewer = (a: SyncElement, b: SyncElement) =>
  a.version > b.version || (a.version === b.version && a.versionNonce < b.versionNonce);

/**
 * Merge after being apart: the newer copy of each element wins, an element that only one side has
 * is kept. Deletions travel as elements with isDeleted (the Mac remembers them), so "missing" never
 * means "delete".
 */
export const mergeSnapshot = <T extends SyncElement>(
  local: readonly T[],
  remote: readonly T[],
): { elements: T[]; toPush: T[] } => {
  const mine = new Map(local.map((el) => [el.id, el]));
  const elements: T[] = [];
  const toPush: T[] = [];
  for (const r of remote) {
    const l = mine.get(r.id);
    mine.delete(r.id);
    if (l && isNewer(l, r)) {
      elements.push(l);
      toPush.push(l);
    } else {
      elements.push(r);
    }
  }
  for (const l of mine.values()) {
    elements.push(l);
    toPush.push(l);
  }
  elements.sort((a, b) => {
    const x = a.index ?? "";
    const y = b.index ?? "";
    return x < y ? -1 : x > y ? 1 : 0;
  });
  return { elements, toPush };
};
