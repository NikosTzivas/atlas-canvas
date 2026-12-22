// Telegram bot access, main process only. The bot token is encrypted with the
// macOS Keychain (safeStorage) and never sent back to the page.
const { app, safeStorage } = require("electron");
const fs = require("fs");
const path = require("path");

const API = process.env.ATLAS_TELEGRAM_API || "https://api.telegram.org";
const file = () => path.join(app.getPath("userData"), "telegram.json");

function read() {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    return {};
  }
}
// TEST ONLY: the Linux CI sandbox has no keyring. Never active in a packaged app.
const INSECURE_TEST = process.env.ATLAS_TEST_INSECURE_STORE === "1" && !app.isPackaged;
const canEncrypt = () => INSECURE_TEST || safeStorage.isEncryptionAvailable();
function tokenOf(cfg) {
  if (!cfg.token || !canEncrypt()) return "";
  try {
    if (INSECURE_TEST) return Buffer.from(cfg.token, "base64").toString("utf8");
    return safeStorage.decryptString(Buffer.from(cfg.token, "base64"));
  } catch {
    return "";
  }
}

function status() {
  const cfg = read();
  return {
    configured: !!tokenOf(cfg),
    chatId: cfg.chatId || "",
    botName: cfg.botName || "",
    encryptionAvailable: canEncrypt(),
  };
}

async function call(method, { json, form, timeoutMs } = {}) {
  const token = tokenOf(read());
  if (!token) throw new Error("Δεν έχει οριστεί token του bot.");
  return callWith(token, method, { json, form, timeoutMs });
}

async function callWith(token, method, { json, form, timeoutMs = 30000 } = {}) {
  let res;
  try {
    res = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      headers: json ? { "content-type": "application/json" } : undefined,
      body: json ? JSON.stringify(json) : form,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new Error("Δεν έγινε σύνδεση με το Telegram (" + String(e.message).split(token).join("***") + ")");
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Μη έγκυρη απάντηση από το Telegram (" + res.status + ")");
  }
  if (!data.ok) throw new Error(data.description || "Σφάλμα Telegram " + res.status);
  return data.result;
}

async function saveConfig({ token, chatId } = {}) {
  const cfg = read();
  if (typeof token === "string" && token.trim()) {
    if (!canEncrypt()) {
      throw new Error("Το Keychain δεν είναι διαθέσιμο, το token δεν αποθηκεύτηκε.");
    }
    const me = await callWith(token.trim(), "getMe"); // validates the token
    cfg.token = (INSECURE_TEST ? Buffer.from(token.trim()) : safeStorage.encryptString(token.trim())).toString("base64");
    cfg.botName = me.username ? "@" + me.username : "";
  }
  if (typeof chatId === "string") cfg.chatId = chatId.trim();
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cfg), { mode: 0o600 });
  return status();
}

// the person writes /start to the bot once; the latest chat is then the one to notify
async function detectChat() {
  const updates = await call("getUpdates", { json: { limit: 20, timeout: 0 } });
  const last = [...updates].reverse().find((u) => u.message && u.message.chat);
  if (!last) throw new Error("Δεν βρέθηκε μήνυμα. Γράψε /start στο bot σου στο Telegram και ξαναδοκίμασε.");
  const chat = last.message.chat;
  await saveConfig({ chatId: String(chat.id) });
  return { chatId: String(chat.id), name: chat.first_name || chat.title || chat.username || "" };
}

function needChat() {
  const cfg = read();
  if (!cfg.chatId) throw new Error("Δεν έχει οριστεί Chat ID.");
  return cfg.chatId;
}

async function sendMessage(text) {
  return call("sendMessage", { json: { chat_id: needChat(), text } });
}

// original: send the PNG as a file, untouched. As a photo Telegram recompresses it
// to about 1280 px, which blurs small text. The file limit is 50 MB.
async function sendImage(buffer, caption, { original = false } = {}) {
  const chat_id = needChat();
  const blob = new Blob([buffer], { type: "image/png" });
  if (original) {
    const doc = new FormData();
    doc.append("chat_id", chat_id);
    if (caption) doc.append("caption", caption);
    doc.append("document", blob, "reminder.png");
    return call("sendDocument", { form: doc, timeoutMs: 5 * 60 * 1000 });
  }
  const photo = new FormData();
  photo.append("chat_id", chat_id);
  if (caption) photo.append("caption", caption);
  photo.append("photo", blob, "drawing.png");
  try {
    return await call("sendPhoto", { form: photo });
  } catch (e) {
    // too large / odd dimensions for a photo: send it as a file instead
    const doc = new FormData();
    doc.append("chat_id", chat_id);
    if (caption) doc.append("caption", caption);
    doc.append("document", blob, "drawing.png");
    return call("sendDocument", { form: doc });
  }
}

// Bot API limit for uploads is 50 MB; callers must stay below that.
async function sendDocument(buffer, filename, caption) {
  const form = new FormData();
  form.append("chat_id", needChat());
  if (caption) form.append("caption", caption.slice(0, 900));
  form.append("document", new Blob([buffer]), filename);
  return call("sendDocument", { form, timeoutMs: 15 * 60 * 1000 });
}

module.exports = { status, saveConfig, detectChat, sendMessage, sendImage, sendDocument };
