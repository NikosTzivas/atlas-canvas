// LAN / Tailscale sync hub. The Mac is the host: the open canvas is published here by the page,
// tablets read it over HTTP + Server-Sent Events and post their changes back. No dependencies.
const { app } = require("electron");
const http = require("http");
const os = require("os");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = 8787;
const MAX_BODY = 60 * 1024 * 1024;
const FILE_TIMEOUT = 60000;

let getWindow = () => null;
let wake = async () => {};
let server = null;
let lastError = "";
let failedAuth = 0;
let blockedUntil = 0;
const clients = new Map(); // response -> clientId
const waiting = new Map(); // request id -> resolve
let hub = { canvasId: null, name: "", elements: new Map() };

// deleted elements are not saved in .excalidraw files, so they are remembered here: without this
// a tablet that was away would bring them back
const MAX_DELETED = 5000;
const deletedFile = (id) =>
  path.join(app.getPath("userData"), "sync-deleted", crypto.createHash("sha1").update(id).digest("hex") + ".json");
const readDeleted = (id) => {
  try {
    return JSON.parse(fs.readFileSync(deletedFile(id), "utf8"));
  } catch {
    return [];
  }
};
let writeTimer = null;
function writeDeleted() {
  clearTimeout(writeTimer);
  writeTimer = null;
  if (!hub.canvasId) return;
  const list = [...hub.elements.values()].filter((el) => el.isDeleted).slice(-MAX_DELETED);
  const file = deletedFile(hub.canvasId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list));
}

const cfgFile = () => path.join(app.getPath("userData"), "sync.json");
const newCode = () => crypto.randomBytes(8).toString("hex");
function readCfg() {
  try {
    const c = JSON.parse(fs.readFileSync(cfgFile(), "utf8"));
    return { enabled: c.enabled === true, code: typeof c.code === "string" ? c.code : newCode() };
  } catch {
    return { enabled: false, code: newCode() };
  }
}
let cfg = null;
const saveCfg = () => fs.writeFileSync(cfgFile(), JSON.stringify(cfg), { mode: 0o600 });

const newer = (a, b) => a.version > b.version || (a.version === b.version && a.versionNonce < b.versionNonce);

function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family !== "IPv4" || i.internal) continue;
      // Tailscale uses 100.64.0.0/10
      const [a, b] = i.address.split(".").map(Number);
      const tailscale = a === 100 && b >= 64 && b <= 127;
      out.push({ url: `http://${i.address}:${PORT}`, label: tailscale ? "Tailscale" : name });
    }
  }
  return out;
}

const status = () => ({
  enabled: cfg.enabled,
  running: !!server && server.listening,
  code: cfg.code,
  addresses: addresses(),
  clients: clients.size,
  error: lastError,
});

const toPage = (channel, payload) => {
  const win = getWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  return !!win && !win.isDestroyed();
};

function broadcast(message, except) {
  const data = `data: ${JSON.stringify(message)}\n\n`;
  for (const [res, id] of clients) if (id !== except) res.write(data);
}

/** keeps the newer copy of every element, returns the ones that changed the hub */
function merge(elements) {
  const changed = [];
  for (const el of elements) {
    if (!el || typeof el.id !== "string" || typeof el.version !== "number") continue;
    const current = hub.elements.get(el.id);
    if (!current || newer(el, current)) {
      hub.elements.set(el.id, el);
      changed.push(el);
      if (el.isDeleted && !writeTimer) writeTimer = setTimeout(writeDeleted, 1000);
    }
  }
  return changed;
}

/** called by the page on the Mac */
function publish({ canvasId, name, elements, reset }) {
  if (typeof canvasId !== "string" || !Array.isArray(elements)) return false;
  const switched = reset === true || canvasId !== hub.canvasId;
  if (switched) {
    if (writeTimer) writeDeleted();
    hub = { canvasId, name: String(name || ""), elements: new Map() };
    merge(elements);
    merge(readDeleted(canvasId));
    broadcast({ type: "scene", canvasId });
    return true;
  }
  const changed = merge(elements);
  if (changed.length) broadcast({ type: "elements", canvasId, elements: changed });
  return true;
}

/** no canvas is shared (nothing open, or the Mac is switching canvases) */
function unpublish() {
  if (writeTimer) writeDeleted();
  hub = { canvasId: null, name: "", elements: new Map() };
  broadcast({ type: "scene", canvasId: null });
}

// images and the canvas list are not kept here: the page is asked (it reads them from disk)
function askPage(request) {
  return new Promise((resolve) => {
    const reqId = crypto.randomBytes(8).toString("hex");
    const timer = setTimeout(() => {
      waiting.delete(reqId);
      resolve(null);
    }, FILE_TIMEOUT);
    waiting.set(reqId, (answer) => {
      clearTimeout(timer);
      waiting.delete(reqId);
      resolve(answer);
    });
    if (!toPage("sync:needFile", { reqId, ...request })) waiting.get(reqId)(null);
  });
}
const fileReply = (reqId, file) => {
  const done = waiting.get(reqId);
  if (done) done(file || null);
};

function authorised(req, url) {
  if (Date.now() < blockedUntil) return false;
  const given = Buffer.from(String(req.headers["x-atlas-code"] || url.searchParams.get("code") || ""));
  const real = Buffer.from(cfg.code);
  if (given.length === real.length && crypto.timingSafeEqual(given, real)) {
    failedAuth = 0;
    return true;
  }
  if (++failedAuth >= 20) {
    failedAuth = 0;
    blockedUntil = Date.now() + 60000;
  }
  return false;
}

const reply = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });

async function handle(req, res) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, x-atlas-code");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, "http://hub");
  if (!authorised(req, url)) return reply(res, 401, { error: "code" });
  const client = url.searchParams.get("client") || "";

  if (req.method === "GET" && url.pathname === "/v1/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    clients.set(res, client);
    res.write(`data: ${JSON.stringify({ type: "scene", canvasId: hub.canvasId })}\n\n`);
    req.on("close", () => clients.delete(res));
    return;
  }
  // the window may be closed to save memory: open it again (hidden) before answering
  await wake();
  if (req.method === "GET" && url.pathname === "/v1/snapshot") {
    return reply(res, 200, { canvasId: hub.canvasId, name: hub.name, elements: [...hub.elements.values()] });
  }
  if (req.method === "POST" && url.pathname === "/v1/elements") {
    const body = await readBody(req);
    if (!body || !Array.isArray(body.elements)) return reply(res, 400, { error: "bad" });
    if (body.canvasId !== hub.canvasId || !hub.canvasId) return reply(res, 409, { error: "canvas" });
    const changed = merge(body.elements);
    if (changed.length) {
      toPage("sync:remote", { canvasId: hub.canvasId, elements: changed });
      broadcast({ type: "elements", canvasId: hub.canvasId, elements: changed }, client);
    }
    return reply(res, 200, { ok: true });
  }
  if (req.method === "GET" && url.pathname.startsWith("/v1/file/")) {
    const id = decodeURIComponent(url.pathname.slice("/v1/file/".length));
    const file = await askPage({ id, max: Number(url.searchParams.get("max")) || 0 });
    return file ? reply(res, 200, file) : reply(res, 404, { error: "file" });
  }
  if (req.method === "GET" && url.pathname === "/v1/projects") {
    const list = await askPage({ list: true });
    return list ? reply(res, 200, list) : reply(res, 503, { error: "page" });
  }
  if (req.method === "POST" && url.pathname === "/v1/open") {
    const body = await readBody(req);
    if (!body || typeof body.key !== "string") return reply(res, 400, { error: "bad" });
    toPage("sync:needFile", { open: body.key });
    return reply(res, 200, { ok: true });
  }
  if (req.method === "POST" && url.pathname === "/v1/file") {
    const body = await readBody(req);
    if (!body || typeof body.id !== "string" || !/^data:image\//.test(body.dataURL || "")) {
      return reply(res, 400, { error: "bad" });
    }
    if (body.canvasId !== hub.canvasId || !hub.canvasId) return reply(res, 409, { error: "canvas" });
    const { id, mimeType, dataURL, created } = body;
    toPage("sync:remote", { canvasId: hub.canvasId, file: { id, mimeType, dataURL, created } });
    return reply(res, 200, { ok: true });
  }
  return reply(res, 404, { error: "not found" });
}

let heartbeat = null;
function start() {
  if (server) return;
  lastError = "";
  server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) reply(res, 400, { error: "bad" });
    });
  });
  server.on("error", (e) => {
    lastError = e.code === "EADDRINUSE" ? `port ${PORT} is busy` : e.message;
    server = null;
  });
  server.listen(PORT, "0.0.0.0");
  heartbeat = setInterval(() => {
    for (const res of clients.keys()) res.write(": ping\n\n");
  }, 15000);
}
function stop() {
  clearInterval(heartbeat);
  for (const res of clients.keys()) res.end();
  clients.clear();
  if (server) server.close();
  server = null;
}

module.exports = {
  init(opts) {
    getWindow = opts.getWindow;
    wake = opts.wake || wake;
    cfg = readCfg();
    saveCfg();
    if (cfg.enabled) start();
  },
  status,
  setEnabled(on) {
    cfg.enabled = on === true;
    saveCfg();
    if (cfg.enabled) start();
    else stop();
    return status();
  },
  resetCode() {
    cfg.code = newCode();
    saveCfg();
    for (const res of clients.keys()) res.end();
    clients.clear();
    return status();
  },
  publish,
  unpublish,
  hasCanvas: () => !!hub.canvasId,
  fileReply,
};
