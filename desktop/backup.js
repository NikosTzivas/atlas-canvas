// Scheduled backups to Telegram, main process only.
// The person picks files and folders in a native dialog; only those paths are ever read.
// Only changed .excalidraw files are sent. Files above the Bot API limit are gzip-compressed
// and split into parts that can be joined again with `cat name.gz.part* | gunzip > name`.
const { app, dialog } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { pipeline } = require("stream/promises");
const telegram = require("./telegram");

const PART = 45 * 1024 * 1024;
const INTERVALS = [15, 30, 60, 180, 360, 720, 1440, 10080];
const MAX_DEPTH = 6;
const file = () => path.join(app.getPath("userData"), "backups.json");

let cfg = { enabled: false, intervalMin: 1440, sources: [], sent: {}, lastRun: 0, lastResult: null };
let run = null; // { startedAt, file, done, total }
let timer = null;
let getWindow = () => null;

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), "utf8"));
    cfg = { ...cfg, ...raw, sources: Array.isArray(raw.sources) ? raw.sources : [], sent: raw.sent || {} };
  } catch {
    /* first start */
  }
}
function save() {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = file() + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(cfg), { mode: 0o600 });
  fs.renameSync(tmp, file());
}

function walk(dir, depth, out) {
  if (depth > MAX_DEPTH) return;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, depth + 1, out);
    else if (e.isFile() && e.name.endsWith(".excalidraw")) out.push(full);
  }
}

function expand() {
  const out = [];
  for (const s of cfg.sources) {
    try {
      const st = fs.statSync(s.path);
      if (st.isDirectory()) walk(s.path, 0, out);
      else if (st.isFile()) out.push(s.path);
    } catch {
      /* missing source is reported in status */
    }
  }
  return [...new Set(out)];
}

function describeSource(s) {
  try {
    const st = fs.statSync(s.path);
    if (st.isDirectory()) {
      const files = [];
      walk(s.path, 0, files);
      const size = files.reduce((a, f) => a + (fs.statSync(f).size || 0), 0);
      return { path: s.path, kind: "folder", exists: true, files: files.length, size };
    }
    return { path: s.path, kind: "file", exists: true, files: 1, size: st.size };
  } catch {
    return { path: s.path, kind: s.kind, exists: false, files: 0, size: 0 };
  }
}

function status() {
  const tg = telegram.status();
  return {
    enabled: cfg.enabled,
    intervalMin: cfg.intervalMin,
    intervals: INTERVALS,
    sources: cfg.sources.map(describeSource),
    lastRun: cfg.lastRun,
    lastResult: cfg.lastResult,
    running: run ? { file: run.file, done: run.done, total: run.total } : null,
    telegramReady: tg.configured && !!tg.chatId,
    nextRun: cfg.enabled && cfg.lastRun ? cfg.lastRun + cfg.intervalMin * 60000 : 0,
  };
}

async function pick() {
  const win = getWindow();
  const r = await dialog.showOpenDialog(win || undefined, {
    title: "Επιλογή αρχείων ή φακέλων για backup",
    properties: ["openFile", "openDirectory", "multiSelections"],
    filters: [{ name: "Excalidraw", extensions: ["excalidraw"] }, { name: "All", extensions: ["*"] }],
  });
  if (r.canceled) return status();
  for (const p of r.filePaths) {
    if (cfg.sources.some((s) => s.path === p)) continue;
    try {
      const st = fs.statSync(p);
      if (st.isDirectory() || (st.isFile() && p.endsWith(".excalidraw"))) {
        cfg.sources.push({ path: p, kind: st.isDirectory() ? "folder" : "file" });
      }
    } catch {
      /* ignore */
    }
  }
  save();
  return status();
}

function removeSource(p) {
  cfg.sources = cfg.sources.filter((s) => s.path !== p);
  save();
  return status();
}

function setConfig({ enabled, intervalMin } = {}) {
  if (typeof enabled === "boolean") cfg.enabled = enabled;
  if (INTERVALS.includes(intervalMin)) cfg.intervalMin = intervalMin;
  if (cfg.enabled && !cfg.lastRun) cfg.lastRun = Date.now();
  save();
  return status();
}

const human = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

async function sendFile(f, stamp) {
  const name = path.basename(f);
  const size = fs.statSync(f).size;
  if (size <= PART) {
    await telegram.sendDocument(fs.readFileSync(f), name, `${name} · ${stamp}`);
    return 1;
  }
  const gz = path.join(os.tmpdir(), `atlas-backup-${process.pid}-${Date.now()}.gz`);
  try {
    await pipeline(fs.createReadStream(f), zlib.createGzip({ level: 6 }), fs.createWriteStream(gz));
    const gzSize = fs.statSync(gz).size;
    if (gzSize <= PART) {
      await telegram.sendDocument(fs.readFileSync(gz), name + ".gz", `${name}.gz · ${stamp}`);
      return 1;
    }
    const parts = Math.ceil(gzSize / PART);
    const fd = fs.openSync(gz, "r");
    try {
      for (let i = 0; i < parts; i++) {
        const len = Math.min(PART, gzSize - i * PART);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, i * PART);
        const label = String(i + 1).padStart(3, "0");
        const cap = `${name}.gz.part${label} (${i + 1}/${parts}) · ${stamp}\ncat ${name}.gz.part* | gunzip > ${name}`;
        await telegram.sendDocument(buf, `${name}.gz.part${label}`, cap);
        if (run) run.file = `${name} (${i + 1}/${parts})`;
      }
    } finally {
      fs.closeSync(fd);
    }
    return parts;
  } finally {
    try {
      fs.unlinkSync(gz);
    } catch {
      /* temp file already gone */
    }
  }
}

async function runNow({ all = false } = {}) {
  if (run) throw new Error("Το backup τρέχει ήδη.");
  const tg = telegram.status();
  if (!tg.configured || !tg.chatId) throw new Error("Το Telegram δεν έχει ρυθμιστεί (Settings → Telegram).");
  const files = expand();
  const todo = files.filter((f) => {
    if (all) return true;
    try {
      const st = fs.statSync(f);
      const prev = cfg.sent[f];
      return !prev || prev.mtimeMs !== st.mtimeMs || prev.size !== st.size;
    } catch {
      return false;
    }
  });
  run = { startedAt: Date.now(), file: "", done: 0, total: todo.length };
  const result = { at: Date.now(), sent: 0, parts: 0, unchanged: files.length - todo.length, errors: [], bytes: 0 };
  const stamp = new Date().toLocaleString("el-GR");
  try {
    for (const f of todo) {
      run.file = path.basename(f);
      try {
        const st = fs.statSync(f);
        result.parts += await sendFile(f, stamp);
        result.sent += 1;
        result.bytes += st.size;
        cfg.sent[f] = { mtimeMs: st.mtimeMs, size: st.size, at: Date.now() };
      } catch (e) {
        result.errors.push(`${path.basename(f)}: ${e.message}`);
      }
      run.done += 1;
    }
    if (result.sent) {
      try {
        await telegram.sendMessage(`Atlas Canvas backup: ${result.sent} αρχεία (${human(result.bytes)})`);
      } catch {
        /* the files themselves were delivered */
      }
    }
  } finally {
    cfg.lastRun = Date.now();
    cfg.lastResult = result;
    run = null;
    save();
  }
  return status();
}

function tick() {
  if (!cfg.enabled || run || !cfg.sources.length) return;
  if (Date.now() - cfg.lastRun < cfg.intervalMin * 60000) return;
  runNow().catch((e) => {
    cfg.lastRun = Date.now();
    cfg.lastResult = { at: Date.now(), sent: 0, parts: 0, unchanged: 0, errors: [e.message], bytes: 0 };
    save();
  });
}

function start(opts = {}) {
  getWindow = opts.getWindow || getWindow;
  load();
  if (!timer) timer = setInterval(tick, 60000);
}

module.exports = { start, status, pick, removeSource, setConfig, runNow };
