// Reminder scheduler, main process. Runs while the app is alive (also with the
// window closed, the app stays in the menu bar). Sends due reminders to Telegram.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");
const telegram = require("./telegram");

const file = () => path.join(app.getPath("userData"), "reminders.json");
const DAY = 86400000;
// spaced repetition: the first message, then these many days after it
const SPACED_DAYS = [0, 1, 3, 7, 21];
let items = [];
let timer = null;
let busy = false;

function load() {
  try {
    items = JSON.parse(fs.readFileSync(file(), "utf8")).items || [];
  } catch {
    items = [];
  }
}
function persist() {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify({ items }));
}

// each reminder canvas ("board") sends its own full list whenever it changes;
// only the items of that board are replaced, the other boards stay untouched
const boardOf = (i) => i.board || "main";
function sync(list, board, label) {
  const b = typeof board === "string" && /^[a-z0-9-]{1,40}$/.test(board) ? board : "main";
  const name = typeof label === "string" ? label.slice(0, 60) : "";
  const keep = items.filter((i) => boardOf(i) !== b);
  const mine = items.filter((i) => boardOf(i) === b);
  const next = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r.id !== "string" || !Number.isFinite(r.at)) continue;
    const repeat = r.repeat === "daily" || r.repeat === "weekly" || r.repeat === "spaced" ? r.repeat : "none";
    const text = String(r.text || "Reminder").slice(0, 500);
    const body = typeof r.body === "string" ? r.body.slice(0, 3000) : "";
    const original = r.original !== false;
    // optional picture of the box (base64 PNG, max ~30 MB as a file, Telegram allows 50 MB)
    const image =
      r.withImage && typeof r.image === "string" && r.image.length < 40_000_000 ? r.image : "";
    const old = mine.find((i) => i.id === r.id);
    if (old && old.origAt === r.at && old.repeat === repeat) {
      next.push({ ...old, text, body, original, image, board: b, label: name });
    } else {
      next.push({ id: r.id, text, body, original, repeat, image, origAt: r.at, at: r.at, step: 0, done: false, board: b, label: name });
    }
  }
  items = keep.concat(next);
  persist();
  return next.length;
}

function nextAt(item, now) {
  const step = item.repeat === "weekly" ? 7 * DAY : DAY;
  let at = item.at;
  while (at <= now) at += step;
  return at;
}

// next review of a spaced reminder; reviews that are already in the past are skipped
function advanceSpaced(item, now) {
  let step = (item.step || 0) + 1;
  while (step < SPACED_DAYS.length && item.origAt + SPACED_DAYS[step] * DAY <= now) step++;
  if (step >= SPACED_DAYS.length) {
    item.done = true;
  } else {
    item.step = step;
    item.at = item.origAt + SPACED_DAYS[step] * DAY;
  }
}

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const now = Date.now();
    for (const item of items) {
      if (item.done || item.at > now) continue;
      const late = now - item.at > 2 * 60 * 1000;
      try {
        // the default canvas sends plain messages; other canvases say where the reminder comes from
        const tag = item.label && item.label !== "Reminders" ? `[${item.label}] ` : "";
        const rev = item.repeat === "spaced" ? `🔁 ${(item.step || 0) + 1}/${SPACED_DAYS.length} ` : "";
        const head = `⏰ ${late ? "(καθυστερημένο) " : ""}${rev}${tag}${item.text}`;
        const full = item.body ? `${head}\n${item.body}` : head;
        if (item.image) {
          // a caption holds ~1000 characters: a longer message goes out as text after the picture
          const long = full.length > 1000;
          await telegram.sendImage(Buffer.from(item.image, "base64"), long ? head.slice(0, 900) : full, {
            original: item.original !== false,
          });
          if (long) await telegram.sendMessage(full.slice(0, 4000));
        } else {
          await telegram.sendMessage(full.slice(0, 4000));
        }
      } catch {
        break; // no network / not configured: try again on the next tick
      }
      if (item.repeat === "none") item.done = true;
      else if (item.repeat === "spaced") advanceSpaced(item, now);
      else item.at = nextAt(item, now);
      persist();
    }
  } finally {
    busy = false;
  }
}

function start() {
  load();
  const every = Number(process.env.ATLAS_TICK_MS) || 15000;
  timer = setInterval(tick, every);
  tick();
}
function stop() {
  clearInterval(timer);
}

module.exports = { start, stop, sync, _advanceSpaced: advanceSpaced };
