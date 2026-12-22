/**
 * In the desktop app, folders are read and written by the main process (see desktop/fsbridge.js).
 * These classes look like the browser's FileSystem*Handle objects, so the rest of the app
 * (Projects panel, autosave, Excalidraw's own save) works unchanged.
 */
type FsBridge = NonNullable<Window["atlas"]>["fs"];

const CHUNK = 8 * 1024 * 1024;

const notFound = (name: string) =>
  new DOMException(`${name} was not found`, "NotFoundError");

const urlFor = (rootId: string, rel: string) =>
  `atlas-fs://f/${encodeURIComponent(rootId)}/${rel
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/")}`;

export class DesktopFileHandle {
  readonly kind = "file" as const;
  private cache: { key: string; file: File } | null = null;

  constructor(
    private b: FsBridge,
    readonly rootId: string,
    readonly rel: string,
    readonly name: string,
  ) {}

  /** size and date without reading the file (used for listings and autosave decisions) */
  async getMeta() {
    const st = await this.b.stat(this.rootId, this.rel);
    if (!st.exists) {
      throw notFound(this.name);
    }
    return { size: st.size ?? 0, lastModified: st.mtimeMs ?? 0 };
  }

  async getFile(): Promise<File> {
    const meta = await this.getMeta();
    const key = `${meta.size}:${meta.lastModified}`;
    if (this.cache?.key === key) {
      return this.cache.file; // unchanged on disk: no second read
    }
    const res = await fetch(urlFor(this.rootId, this.rel), { cache: "no-store" });
    if (!res.ok) {
      throw res.status === 404 ? notFound(this.name) : new Error(await res.text());
    }
    const file = new File([await res.blob()], this.name, {
      lastModified: meta.lastModified,
      type: "",
    });
    this.cache = { key, file };
    return file;
  }

  async createWritable() {
    const b = this.b;
    const wid = await b.writeBegin(this.rootId, this.rel);
    let closed = false;
    const push = async (data: any) => {
      if (data && typeof data === "object" && data.type === "write" && "data" in data) {
        data = data.data;
      }
      const blob =
        data instanceof Blob ? data : new Blob([data as BlobPart]);
      for (let i = 0; i < blob.size; i += CHUNK) {
        const buf = await blob.slice(i, i + CHUNK).arrayBuffer();
        await b.writeChunk(wid, new Uint8Array(buf));
      }
    };
    return {
      write: push,
      close: async () => {
        if (!closed) {
          closed = true;
          await b.writeEnd(wid);
        }
      },
      abort: async () => {
        closed = true;
        await b.writeAbort(wid);
      },
    };
  }

  async isSameEntry(other: any) {
    return other instanceof DesktopFileHandle && other.rootId === this.rootId && other.rel === this.rel;
  }
  async queryPermission() {
    return "granted" as const;
  }
  async requestPermission() {
    return "granted" as const;
  }
}

export class DesktopDirHandle {
  readonly kind = "directory" as const;

  constructor(
    private b: FsBridge,
    readonly rootId: string,
    readonly rel: string,
    readonly name: string,
  ) {}

  private child(name: string) {
    return this.rel ? `${this.rel}/${name}` : name;
  }

  async *entries(): AsyncGenerator<[string, DesktopFileHandle | DesktopDirHandle]> {
    for (const e of await this.b.readdir(this.rootId, this.rel)) {
      yield [
        e.name,
        e.kind === "file"
          ? new DesktopFileHandle(this.b, this.rootId, this.child(e.name), e.name)
          : new DesktopDirHandle(this.b, this.rootId, this.child(e.name), e.name),
      ];
    }
  }

  async getFileHandle(name: string, opts?: { create?: boolean }) {
    const rel = this.child(name);
    const st = await this.b.stat(this.rootId, rel);
    if (!st.exists) {
      if (!opts?.create) {
        throw notFound(name);
      }
      await this.b.touch(this.rootId, rel);
    }
    return new DesktopFileHandle(this.b, this.rootId, rel, name);
  }

  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    const rel = this.child(name);
    const st = await this.b.stat(this.rootId, rel);
    if (!st.exists) {
      if (!opts?.create) {
        throw notFound(name);
      }
      await this.b.mkdir(this.rootId, rel);
    }
    return new DesktopDirHandle(this.b, this.rootId, rel, name);
  }

  async removeEntry(name: string) {
    await this.b.remove(this.rootId, this.child(name));
  }

  async isSameEntry(other: any) {
    return other instanceof DesktopDirHandle && other.rootId === this.rootId && other.rel === this.rel;
  }
  async queryPermission() {
    return "granted" as const;
  }
  async requestPermission() {
    return "granted" as const;
  }
}

const rootHandle = (b: FsBridge, r: { id: string; name: string }) =>
  new DesktopDirHandle(b, r.id, "", r.name);

export const desktopFs = () => {
  const b = window.atlas?.fs;
  if (!b) {
    return null;
  }
  return {
    roots: async () => (await b.roots()).map((r) => rootHandle(b, r)),
    pick: async () => {
      const r = await b.pick();
      return r ? rootHandle(b, r) : null;
    },
    removeRoot: (dir: DesktopDirHandle) => b.removeRoot(dir.rootId),
  };
};

/**
 * Desktop only: every .excalidraw file below a folder in a single call to the main process.
 * Returns null when this is not a desktop folder (the caller then walks it the slow way).
 */
export const scanDesktopRoot = async (
  root: unknown,
  maxDepth: number,
  skip: string[],
) => {
  const b = window.atlas?.fs;
  if (!b?.scan || !(root instanceof DesktopDirHandle)) {
    return null;
  }
  const found = await b.scan(root.rootId, maxDepth, skip);
  // one directory handle per folder, shared by the files inside it
  const dirs = new Map<string, DesktopDirHandle>([["", root]]);
  const dirFor = (rel: string): DesktopDirHandle => {
    let d = dirs.get(rel);
    if (!d) {
      const i = rel.lastIndexOf("/");
      d = new DesktopDirHandle(b, root.rootId, rel, rel.slice(i + 1));
      dirs.set(rel, d);
    }
    return d;
  };
  return found.map((f) => ({
    subPath: f.dir,
    size: f.size,
    lastModified: f.mtimeMs,
    handle: new DesktopFileHandle(b, root.rootId, f.rel, f.name),
    parent: dirFor(f.dir) as unknown as FileSystemDirectoryHandle,
    name: f.name,
  }));
};

/** size + date without reading a (possibly huge) file */
export const fileMeta = async (handle: FileSystemFileHandle) => {
  if (handle instanceof DesktopFileHandle) {
    return handle.getMeta();
  }
  const f = await handle.getFile();
  return { size: f.size, lastModified: f.lastModified };
};
