// Atlas Canvas – thin Electron shell around the built excalidraw-app.
// The web app is served from a private origin (atlas://app) so IndexedDB
// (saved workspace folder handle) keeps working across restarts.
const { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain, protocol, net, session, shell, dialog } = require("electron");
const telegram = require("./telegram");
const reminders = require("./reminders");
const backup = require("./backup");
const fsbridge = require("./fsbridge");
const sync = require("./sync");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");

const ORIGIN = "atlas://app";
let mainWindow = null;
let tray = null;
let quitting = false;
app.on("before-quit", () => {
  quitting = true;
});
const WEB_DIR = [path.join(__dirname, "web"), path.join(__dirname, "..", "excalidraw-app", "build")].find(
  (p) => fs.existsSync(path.join(p, "index.html")),
);

protocol.registerSchemesAsPrivileged([
  {
    scheme: "atlas",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
  {
    scheme: fsbridge.FS_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
  },
]);

const isOurs = (url) => typeof url === "string" && url.startsWith(ORIGIN);

// A closed window is really closed, so the canvas and its images leave the memory. The menu bar
// process stays for reminders, backups and tablet sync.
const TABLET_IDLE_MS = 5 * 60 * 1000;
let lastTabletRequest = 0;
let waking = null;

/** closes a hidden window, but only when the page says nothing can be lost */
async function releaseWindow(win) {
  if (win.releasing) return;
  win.releasing = true;
  try {
    const safe = await win.webContents.executeJavaScript(
      "window.__atlasPrepareClose ? window.__atlasPrepareClose() : false",
    );
    if (safe === true && !win.isDestroyed() && !win.isVisible()) {
      win.background = true;
      win.close();
    }
  } catch (e) {
    console.warn("window kept open", e.message);
  } finally {
    win.releasing = false;
  }
}

/** the tablet asked for something: load the last canvas in a window that is not shown */
function wakeForTablet() {
  lastTabletRequest = Date.now();
  if (waking) return waking;
  if (mainWindow && !mainWindow.isDestroyed()) return Promise.resolve();
  const win = createWindow({ show: false });
  win.forTablet = true;
  waking = (async () => {
    const start = Date.now();
    while (Date.now() - start < 30000) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (win.isDestroyed() || sync.hasCanvas()) break;
      if (!win.webContents.isLoading() && Date.now() - start > 10000) break;
    }
    waking = null;
  })();
  return waking;
}

function createWindow({ show = true } = {}) {
  const win = new BrowserWindow({
    show,
    width: 1440,
    height: 900,
    backgroundColor: "#ffffff",
    title: "Atlas Canvas",
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  // links to other sites open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isOurs(url)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });

  // Excalidraw asks "leave site?" when there are unsaved changes
  win.webContents.on("will-prevent-unload", (event) => {
    if (win.background) {
      // something is not saved after all: stay open in the background, ask nothing
      win.background = false;
      return;
    }
    const choice = dialog.showMessageBoxSync(win, {
      type: "warning",
      buttons: ["Μένω", "Έξοδος χωρίς αποθήκευση"],
      defaultId: 0,
      cancelId: 0,
      message: "Υπάρχουν μη αποθηκευμένες αλλαγές.",
      detail: "Ό,τι δεν έχει αποθηκευτεί σε αρχείο project θα χαθεί. Μένουν μόνο όσα έχουν γραφτεί στο journal.",
    });
    if (choice === 1) event.preventDefault(); // allow closing
  });

  // closing hides at once, then frees the window; the app stays in the menu bar. Cmd+Q really quits
  win.on("close", (e) => {
    if (!quitting && !win.background) {
      e.preventDefault();
      win.hide();
      releaseWindow(win);
    }
  });
  win.on("show", () => {
    win.forTablet = false;
  });
  win.on("closed", () => {
    if (mainWindow !== win) return;
    mainWindow = null;
    // no page: nothing is shared, so a tablet cannot send changes that nobody would save
    sync.unpublish();
  });

  win.loadURL(`${ORIGIN}/index.html`);
  mainWindow = win;
  return win;
}

// only one copy may run: two copies would both send every reminder and backup
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!app.isReady()) return;
    if (!mainWindow) createWindow();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(() => {
  if (!gotLock) return;
  if (!WEB_DIR) {
    dialog.showErrorBox("Atlas Canvas", "Δεν βρέθηκε το build της εφαρμογής (web/ ή ../excalidraw-app/build).");
    app.quit();
    return;
  }

  protocol.handle("atlas", (request) => {
    const url = new URL(request.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/" || rel === "") rel = "/index.html";
    const file = path.normalize(path.join(WEB_DIR, rel));
    if (!file.startsWith(WEB_DIR)) return new Response("forbidden", { status: 403 });
    const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(WEB_DIR, "index.html");
    return net.fetch(pathToFileURL(target).toString());
  });

  fsbridge.registerProtocol(isOurs);

  // file system (folder picker + persistent access), clipboard: only for our own origin
  const allowed = new Set(["fileSystem", "clipboard-read", "clipboard-sanitized-write", "fullscreen"]);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) =>
    cb(allowed.has(permission) && isOurs(details.requestingUrl || wc.getURL())),
  );
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) =>
    allowed.has(permission) && isOurs(origin),
  );

  // local-first: no analytics / tracking requests
  const blocked = ["simpleanalyticscdn.com", "simpleanalytics.com", "sentry.io"];
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    cb({ cancel: blocked.some((h) => details.url.includes(h)) });
  });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: "appMenu" },
      { role: "editMenu" },
      {
        label: "Προβολή",
        submenu: [{ role: "reload" }, { role: "togglefullscreen" }, { role: "toggleDevTools" }],
      },
      { role: "windowMenu" },
    ]),
  );

  // only our own page may talk to the main process
  const guard = (fn) => async (event, ...args) => {
    if (!isOurs(event.senderFrame && event.senderFrame.url)) throw new Error("forbidden");
    return fn(...args);
  };
  fsbridge.register({ ipcMain, guard, getWindow: () => mainWindow });
  const boardFile = () => path.join(app.getPath("userData"), "reminder-board.json");
  ipcMain.handle("telegram:status", guard(() => telegram.status()));
  ipcMain.handle("telegram:saveConfig", guard((cfg) => telegram.saveConfig(cfg)));
  ipcMain.handle("telegram:detectChat", guard(() => telegram.detectChat()));
  ipcMain.handle("telegram:test", guard(async () => {
    await telegram.sendMessage("✅ Atlas Canvas: η σύνδεση με το Telegram δουλεύει.");
    return true;
  }));
  ipcMain.handle("telegram:sendImage", guard(async (buf, caption, original) => {
    await telegram.sendImage(Buffer.from(buf), typeof caption === "string" ? caption.slice(0, 900) : "", {
      original: original === true,
    });
    return true;
  }));
  ipcMain.handle("backup:status", guard(() => backup.status()));
  ipcMain.handle("backup:pick", guard(() => backup.pick()));
  ipcMain.handle("backup:remove", guard((p) => backup.removeSource(String(p))));
  ipcMain.handle("backup:config", guard((c) => backup.setConfig(c || {})));
  ipcMain.handle("backup:run", guard((all) => backup.runNow({ all: all === true })));
  ipcMain.handle("reminders:sync", guard((list, board, label) => reminders.sync(list, board, label)));
  // reminder canvases: "main" is the original file, every other canvas has its own file
  const boardsDir = () => path.join(app.getPath("userData"), "reminder-boards");
  const boardId = (id) => {
    const v = id === undefined || id === null ? "main" : id;
    if (typeof v !== "string" || !/^[a-z0-9-]{1,40}$/.test(v)) throw new Error("bad board id");
    return v;
  };
  const boardPath = (id) => (id === "main" ? boardFile() : path.join(boardsDir(), id + ".json"));
  const indexPath = () => path.join(boardsDir(), "index.json");
  const writeAtomic = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  };
  const readOrNull = (file) => {
    try {
      return fs.readFileSync(file, "utf8");
    } catch {
      return null;
    }
  };
  ipcMain.handle("board:load", guard((id) => readOrNull(boardPath(boardId(id)))));
  ipcMain.handle("board:save", guard((json, id) => {
    if (typeof json !== "string") throw new Error("bad data");
    writeAtomic(boardPath(boardId(id)), json);
    return true;
  }));
  ipcMain.handle("board:index", guard(() => readOrNull(indexPath())));
  ipcMain.handle("board:saveIndex", guard((json) => {
    if (typeof json !== "string" || json.length > 100000) throw new Error("bad data");
    writeAtomic(indexPath(), json);
    return true;
  }));
  ipcMain.handle("board:remove", guard((id) => {
    try {
      fs.unlinkSync(boardPath(boardId(id)));
    } catch {
      // already gone
    }
    return true;
  }));

  ipcMain.handle("sync:status", guard(() => sync.status()));
  ipcMain.handle("sync:setEnabled", guard((on) => sync.setEnabled(on)));
  ipcMain.handle("sync:resetCode", guard(() => sync.resetCode()));
  ipcMain.handle("sync:publish", guard((msg) => sync.publish(msg || {})));
  ipcMain.handle("sync:unpublish", guard(() => sync.unpublish()));
  ipcMain.handle("sync:fileReply", guard((reqId, file) => sync.fileReply(String(reqId), file)));

  createWindow();
  sync.init({ getWindow: () => mainWindow, wake: wakeForTablet });
  // a window opened only for the tablet goes away again when the tablet is quiet
  setInterval(() => {
    const win = mainWindow;
    if (win && win.forTablet && !win.isVisible() && Date.now() - lastTabletRequest > TABLET_IDLE_MS) {
      releaseWindow(win);
    }
  }, 60000);
  reminders.start();
  backup.start({ getWindow: () => mainWindow });

  const showWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) createWindow();
    else {
      mainWindow.show();
      mainWindow.focus();
    }
  };
  try {
    if (process.platform === "darwin") {
      tray = new Tray(nativeImage.createEmpty());
      tray.setTitle("✎");
    } else {
      // Windows and Linux need a real icon, an empty one is invisible
      tray = new Tray(nativeImage.createFromPath(require("path").join(__dirname, "assets", "tray.png")));
    }
    tray.setToolTip("Atlas Canvas");
    const rebuild = () =>
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "Άνοιγμα Atlas Canvas", click: showWindow },
          {
            label: "Άνοιγμα κατά το login",
            type: "checkbox",
            checked: app.getLoginItemSettings().openAtLogin,
            click: (item) => {
              app.setLoginItemSettings({ openAtLogin: item.checked });
              rebuild();
            },
          },
          { type: "separator" },
          { label: "Έξοδος", click: () => app.quit() },
        ]),
      );
    rebuild();
    tray.on("click", showWindow);
  } catch (e) {
    console.warn("tray not available", e.message);
  }
  app.on("activate", showWindow);
});

app.on("window-all-closed", () => {
  // stay alive: reminders, backups and tablet sync run from here
});
