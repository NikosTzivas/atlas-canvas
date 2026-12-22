// Folder access for the desktop app, done in the main process with Node's fs.
// The web page never sees real paths: it gets "root ids" and relative paths, and every
// operation is checked to stay inside one of the folders the user added.
const { app, dialog, protocol, net } = require("electron");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const { pathToFileURL } = require("url");

const FS_SCHEME = "atlas-fs";
const rootsFile = () => path.join(app.getPath("userData"), "workspaces.json");
let roots = null;

function loadRoots() {
  if (roots) return roots;
  try {
    roots = JSON.parse(fs.readFileSync(rootsFile(), "utf8")).filter(
      (r) => r && typeof r.id === "string" && typeof r.path === "string",
    );
  } catch {
    roots = [];
  }
  return roots;
}
const saveRoots = () => fs.writeFileSync(rootsFile(), JSON.stringify(loadRoots(), null, 2));
const publicRoot = (r) => ({ id: r.id, name: path.basename(r.path), path: r.path });

// realpath of a folder the user added, remembered for a few seconds (a scan asks thousands of times)
const realRoots = new Map();
async function realRootOf(root) {
  const hit = realRoots.get(root.path);
  if (hit && Date.now() - hit.at < 10000) return hit.real;
  const real = await fsp.realpath(root.path);
  realRoots.set(root.path, { real, at: Date.now() });
  return real;
}

async function resolveSafe(rootId, rel) {
  const root = loadRoots().find((r) => r.id === rootId);
  if (!root) throw new Error("unknown folder");
  const parts = String(rel || "").split("/").filter(Boolean);
  if (parts.some((p) => p === ".." || p === "." || p.includes("\\") || p.includes("\0"))) {
    throw new Error("bad path");
  }
  const abs = path.join(root.path, ...parts);
  // follow symlinks: the deepest existing part must still be inside the folder
  const realRoot = await realRootOf(root);
  let probe = abs;
  for (;;) {
    try {
      const real = await fsp.realpath(probe);
      if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new Error("outside the folder");
      break;
    } catch (e) {
      if (e.code === "ENOENT") {
        const up = path.dirname(probe);
        if (up === probe) throw e;
        probe = up;
        continue;
      }
      throw e;
    }
  }
  return abs;
}

const writers = new Map();

function register({ ipcMain, guard, getWindow }) {
  const h = (name, fn) => ipcMain.handle(name, guard(fn));

  h("fs:roots", () => loadRoots().map(publicRoot));

  h("fs:pick", async () => {
    let dir = null;
    if (process.env.ATLAS_TEST_PICK && !app.isPackaged) {
      dir = process.env.ATLAS_TEST_PICK; // tests only: no native dialog
    } else {
      const res = await dialog.showOpenDialog(getWindow() || undefined, {
        title: "Διάλεξε φάκελο με καμβάδες",
        properties: ["openDirectory", "createDirectory"],
      });
      if (res.canceled || !res.filePaths[0]) return null;
      dir = res.filePaths[0];
    }
    const real = await fsp.realpath(dir);
    const list = loadRoots();
    const known = list.find((r) => r.path === real);
    if (known) return publicRoot(known);
    const root = { id: crypto.randomBytes(6).toString("hex"), path: real };
    list.push(root);
    saveRoots();
    return publicRoot(root);
  });

  h("fs:removeRoot", (id) => {
    roots = loadRoots().filter((r) => r.id !== id);
    saveRoots();
    return true;
  });

  h("fs:readdir", async (id, rel) => {
    const abs = await resolveSafe(id, rel);
    const out = [];
    for (const d of await fsp.readdir(abs, { withFileTypes: true })) {
      let kind = d.isDirectory() ? "directory" : d.isFile() ? "file" : null;
      if (!kind && d.isSymbolicLink()) {
        try {
          const st = await fsp.stat(path.join(abs, d.name));
          kind = st.isDirectory() ? "directory" : st.isFile() ? "file" : null;
        } catch {}
      }
      if (kind) out.push({ name: d.name, kind });
    }
    return out;
  });

  // every .excalidraw file below a folder in ONE call (the page used to ask once per folder
  // and once per file). A folder that cannot be read, or a link that leads outside the
  // added folder, is skipped; it must not hide all the other canvases.
  h("fs:scan", async (id, maxDepth, skip) => {
    const maxD = Number.isInteger(maxDepth) ? Math.max(0, Math.min(maxDepth, 8)) : 4;
    const skipSet = new Set(Array.isArray(skip) ? skip.map(String) : []);
    await resolveSafe(id, ""); // unknown folder id: throws
    const found = [];
    let level = [{ rel: "", depth: 0 }];
    while (level.length) {
      const next = [];
      await Promise.all(
        level.map(async ({ rel, depth }) => {
          let abs;
          let list;
          try {
            abs = await resolveSafe(id, rel);
            list = await fsp.readdir(abs, { withFileTypes: true });
          } catch (e) {
            if (rel === "") throw e; // the folder itself is the problem: tell the page
            return;
          }
          await Promise.all(
            list.map(async (d) => {
              const childRel = rel ? `${rel}/${d.name}` : d.name;
              let kind = d.isDirectory() ? "directory" : d.isFile() ? "file" : null;
              if (d.isSymbolicLink()) {
                try {
                  await resolveSafe(id, childRel); // stays inside the folder?
                  const st = await fsp.stat(path.join(abs, d.name));
                  kind = st.isDirectory() ? "directory" : st.isFile() ? "file" : null;
                } catch {
                  return;
                }
              }
              if (kind === "directory") {
                if (depth < maxD && !d.name.startsWith(".") && !skipSet.has(d.name)) {
                  next.push({ rel: childRel, depth: depth + 1 });
                }
                return;
              }
              if (kind !== "file" || !/\.excalidraw$/i.test(d.name)) return;
              try {
                const st = await fsp.stat(path.join(abs, d.name));
                found.push({ rel: childRel, name: d.name, dir: rel, size: st.size, mtimeMs: st.mtimeMs });
              } catch {
                // vanished while scanning
              }
            }),
          );
        }),
      );
      level = next;
    }
    return found;
  });

  h("fs:stat", async (id, rel) => {
    try {
      const st = await fsp.stat(await resolveSafe(id, rel));
      return { exists: true, kind: st.isDirectory() ? "directory" : "file", size: st.size, mtimeMs: st.mtimeMs };
    } catch (e) {
      if (e.code === "ENOENT") return { exists: false };
      throw e;
    }
  });

  h("fs:touch", async (id, rel) => {
    const abs = await resolveSafe(id, rel);
    await (await fsp.open(abs, "a")).close();
    return true;
  });

  h("fs:mkdir", async (id, rel) => {
    await fsp.mkdir(await resolveSafe(id, rel), { recursive: true });
    return true;
  });

  h("fs:remove", async (id, rel) => {
    await fsp.rm(await resolveSafe(id, rel), { recursive: true, force: true });
    return true;
  });

  // writes go to a temp file next to the target and are renamed over it at the end:
  // a crash in the middle can never leave a half-written canvas
  h("fs:writeBegin", async (id, rel) => {
    const target = await resolveSafe(id, rel);
    const wid = crypto.randomBytes(8).toString("hex");
    const tmp = `${target}.${wid}.tmp`;
    writers.set(wid, { tmp, target, handle: await fsp.open(tmp, "w") });
    return wid;
  });
  h("fs:writeChunk", async (wid, chunk) => {
    const w = writers.get(wid);
    if (!w) throw new Error("no such write");
    await w.handle.write(Buffer.from(chunk.buffer ? chunk : new Uint8Array(chunk)));
    return true;
  });
  h("fs:writeEnd", async (wid) => {
    const w = writers.get(wid);
    if (!w) throw new Error("no such write");
    writers.delete(wid);
    await w.handle.sync();
    await w.handle.close();
    await fsp.rename(w.tmp, w.target);
    return true;
  });
  h("fs:writeAbort", async (wid) => {
    const w = writers.get(wid);
    if (!w) return true;
    writers.delete(wid);
    await w.handle.close().catch(() => {});
    await fsp.rm(w.tmp, { force: true });
    return true;
  });
}

// atlas-fs://f/<rootId>/<path…> : read-only file access for the page (fetch → Blob)
function registerProtocol(isOurs) {
  protocol.handle(FS_SCHEME, async (request) => {
    try {
      if (!isOurs(request.headers.get("origin") || "atlas://app")) {
        return new Response("forbidden", { status: 403 });
      }
      const parts = new URL(request.url).pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const [rootId, ...rel] = parts;
      const abs = await resolveSafe(rootId, rel.join("/"));
      const res = await net.fetch(pathToFileURL(abs).toString(), { headers: request.headers });
      const headers = new Headers(res.headers);
      headers.set("Access-Control-Allow-Origin", "atlas://app");
      headers.set("Cache-Control", "no-store");
      return new Response(res.body, { status: res.status, headers });
    } catch (e) {
      return new Response(String((e && e.message) || e), { status: e && e.code === "ENOENT" ? 404 : 400 });
    }
  });
}

module.exports = { register, registerProtocol, FS_SCHEME };
