# Atlas Canvas

[![CI](https://github.com/NikosTzivas/atlas-canvas/actions/workflows/ci.yml/badge.svg)](https://github.com/NikosTzivas/atlas-canvas/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f9d6b.svg)](LICENSE)
[![Docs](https://img.shields.io/badge/docs-interactive-2878cc.svg)](https://nikostzivas.github.io/atlas-canvas/)

Atlas Canvas is a fork of [Excalidraw](https://github.com/excalidraw/excalidraw) designed for very large, image-heavy canvases: files of hundreds of megabytes with thousands of embedded images. It adds on-demand image loading, a project browser, crash-safe autosave, search that reads the text inside images, a 3D "Galaxy" for organising notes, a themable interface in English and Greek, and a desktop app for macOS, Windows and Linux with Telegram reminders.

Interactive documentation (memory model, theme preview, autosave walkthrough): <https://nikostzivas.github.io/atlas-canvas/>. The same page is in [`docs/index.html`](docs/index.html).

![Editor](docs/img/screenshot-editor-dark.png)

**Contents:** [Why](#why-it-exists) · [Features](#features) · [Lazy loading](#how-lazy-loading-works) · [Image search](#search-text-inside-images) · [Galaxy](#galaxy-move-to-planet) · [Autosave](#autosave-and-journal) · [Themes](#themes-and-appearance) · [Quick start](#quick-start) · [Repository layout](#repository-layout) · [Security](#security-model) · [Limitations](#limitations) · [Contributing](CONTRIBUTING.md)

## Why it exists

Upstream Excalidraw reads every embedded image into memory when a file is opened. A canvas of about 500 MB with roughly 1,300 images is enough to freeze or crash a browser tab. Atlas Canvas keeps the file on disk, remembers where each image lives, and decodes an image only when it is about to be drawn.

![Architecture](docs/img/architecture.svg)

## Features

| Area | Description |
| --- | --- |
| Lazy images | Files of 32 MB or more are stream-scanned once; images are read from disk on demand. Files stay plain `.excalidraw` and open in upstream Excalidraw. |
| Projects | Add several folders; every `.excalidraw` file is listed automatically with filter, size and modification time. |
| Autosave | Every change is saved to the open file. A canvas that was never saved shows a prompt (name, folder, save) after every 5 edits. The switch next to the status button turns autosave off; the reminder then repeats. Large canvases append to a journal side file and merge into the real file when idle. |
| Undo and redo | Unlimited history. `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`. |
| Backups | A Backups button on the main canvas: choose files and folders, set how often (15 minutes to weekly), and changed `.excalidraw` files are sent to Telegram. Files above 45 MB are compressed and split into parts that rejoin with `cat name.gz.part* \| gunzip > name`. |
| Reminders | Boards where each box can carry a time and repeat rule. You can keep as many reminder canvases as you like (tabs: add, rename with a double-click, delete), each with its own boxes. A reminder can repeat daily, weekly or as a **spaced review** (the message again after 1, 3, 7 and 21 days). Each reminder has its own title and message (the box text is the default). Notifications go to Telegram, optionally with a full-quality picture of the box (drawn up to 4x, about 3600 px, sent as a file so Telegram does not recompress it); reminders from extra canvases carry the canvas name. |
| Layout | The drawing toolbar and the properties panel have a built-in drag handle and can be placed anywhere. Positions are remembered; "Edit layout" in Settings outlines what can move. |
| Minimap | Three sizes, plus export of the whole canvas to PNG from the minimap toolbar. |
| Settings | 233 colour themes, a custom colour editor with contrast check, theme import and export, Liquid Glass surfaces, an animated colour wash, motion level, corner radius, density. |
| Languages | English and Greek, switchable at runtime or following the system language. |
| Image search | The search panel also finds text inside pictures (English and Greek), using OCR that runs locally in the background. |
| Bookmarks | Save named views (position and zoom) of a canvas and jump back with a click or Alt+1 … Alt+9. They are stored inside the .excalidraw file. |
| Galaxy | Right-click a selection and choose Move to Planet: it becomes a card on a planet in a 3D galaxy, or a satellite tied to the planet by a rope. Planets can be joined with threads. Every canvas has its own galaxy; the **Whole project** switch shows every canvas of your folders as a solar system (the canvas is the sun, its planets orbit it) and opens a canvas from there. |
| Android tablet | APK with the same editor. Read-only by default, keeps its own copy for offline use, and exchanges changes with the computer when you ask. See [Tablet sync](#tablet-sync-android). |
| Desktop app | Electron shell for macOS, Windows and Linux: native folder dialog, tray icon, closing the window frees its memory (reminders, backups and tablet sync stay in the menu bar), launch at login. |

## How lazy loading works

![Lazy loading](docs/img/lazy-loading.svg)

1. The file is read in 16 MB chunks. Image payloads are located by pattern and their byte ranges recorded; they are not kept in memory.
2. The remaining JSON (elements without image data) is parsed normally.
3. When an image enters the viewport it is read from its byte range, decoded through a temporary blob URL, and drawn. The URL is revoked as soon as the image has loaded.

Limitation: exporting the whole canvas to PNG with every image needs those images in memory. The minimap export therefore draws placeholders by default and loads image data only when you hold Shift while clicking the button.

## Search text inside images

![Search inside images](docs/img/screenshot-ocr-search.png)

Open the search panel (`Ctrl/Cmd+F`). Matches in text elements are listed as before; below them, **Text in images** lists pictures whose content matches. Clicking a result selects the image and zooms to it. Matching ignores case and accents, so `κινδυνου` finds `κινδύνου`.

![OCR pipeline](docs/img/ocr.svg)

Recognition runs with [Tesseract.js](https://github.com/naptha/tesseract.js) in a worker, one image at a time and only while the browser is idle. Results are cached per image (by content hash), so each picture is read once. A progress line in the panel and a switch in Settings → Search control it. It is paused while the Galaxy is open.

## Galaxy: Move to Planet

Select something, right-click, and choose **Move to Planet**.

![Move to Planet in the context menu](docs/img/screenshot-move-to-planet.png)

A copy of the selection (the canvas keeps the original) is rendered into a card and added to a planet in the 3D Galaxy. Choose an existing planet or create a new one, and decide whether the card sits **on the planet** or orbits it as a **satellite** on a rope.

![Galaxy overview with threads](docs/img/screenshot-galaxy.png)

Drag to orbit, scroll to zoom, drag planets to rearrange them. **Connect planets** joins two planets with a thread; click the same pair again to remove it. Double-click a planet to enter it.

![Inside a planet: a card on the surface and a satellite on a rope](docs/img/screenshot-planet.png)

Cards can be dragged to any spot on the planet or around it, resized, renamed, and put back on the canvas with **Place on canvas**. The galaxy is stored next to the canvas as `<name>.galaxy.json` (or in the browser when the canvas has no folder).

![Galaxy flow](docs/img/galaxy.svg)

## Autosave and journal

![Autosave](docs/img/autosave.svg)

Small canvases are rewritten atomically. For large ones, rewriting hundreds of megabytes on every change would be too slow, so changes go into a small `.journal` file next to the canvas (elements plus images added since opening). The journal is merged into the file when you stop editing or press `Ctrl/Cmd+S`. If the app closes unexpectedly, the next open of that canvas offers to restore the newer journal.

## Themes and appearance

![Settings, themes](docs/img/screenshot-settings-themes.png)

![Theme pipeline](docs/img/themes.svg)

A theme is five colours. `deriveTokens()` computes borders, hover and pressed states, muted text and status colours, and writes them as CSS variables. Excalidraw's own variables are mapped onto the same tokens, so the editor and the Atlas panels always match. Glass, wash, motion and density are data attributes on `<html>`.

![Settings, glass and wash](docs/img/screenshot-settings-glass.png)

The wash background is visible behind the Reminders board, the Settings window and menus. The drawing canvas itself is opaque; an optional tint overlay colours it without ever being saved into files or exports.

## Quick start

Requires Node 22.13 or newer and pnpm 11 or newer.

```bash
pnpm install
pnpm start
pnpm build:app
```

The production build is written to `excalidraw-app/build`. The desktop app is described in [`desktop/README.md`](desktop/README.md).

## Download

Desktop builds for macOS (`.dmg`), Windows (`.exe` installer and portable `.zip`) and Linux (`.AppImage` and `.tar.gz`) are attached to each [release](../../releases). They are built by the [`Desktop builds`](.github/workflows/desktop.yml) workflow when a `v*` tag is pushed, or on demand from the Actions tab.

![Desktop builds](docs/img/desktop-builds.svg)

The builds are not code-signed: macOS asks you to right-click and choose Open the first time, and Windows SmartScreen shows an "unknown publisher" notice.

## Tablet sync (Android)

The computer is the host: it shares the canvas that is open in it. The tablet keeps its own copy of every
canvas it has opened.

**[Download the APK](../../releases/download/android-latest/AtlasCanvas.apk)**

1. Computer: ⇅ button → “Share the open canvas with my tablet”. Leave it on.
2. Tablet: install the APK, then ⇅ (or ⟳ Connect) → type the address and the code shown on the computer.
3. Tablet: 📁 lists the canvases of the computer. Choosing one opens it on both.

| Button on the tablet | What it does |
| --- | --- |
| 🔒 Read only | The default at every start. Switching to writing asks twice. |
| ⟳ Sync | Takes the computer's changes. Sends nothing. |
| ⬆ Merge (n) | Appears when something was written on the tablet. Asks twice, then sends it to the computer. |

- Both must be on the same Wi-Fi, or both on Tailscale. The connection is plain HTTP: use it on your own
  network or over Tailscale (which encrypts it), not on public Wi-Fi.
- Images reach the tablet scaled down (1280 px by default); the originals stay on the computer.
- When both devices changed the same element, the newer change is kept.
- Reminders and the Galaxy are not synced.
- Before a canvas is shared, a copy is kept in `.sync-backup` inside its folder (one per day).

The APK is built by the [`Android APK`](.github/workflows/android.yml) workflow (Actions → Run workflow). It is
a debug-signed build for your own devices.

## Repository layout

| Path | Contents |
| --- | --- |
| `excalidraw-app/` | The web application: entry point, Atlas panels (`components/`), settings, themes, i18n and layout logic (`data/`), theme and motion styles. |
| `packages/excalidraw/` | The editor library (upstream code with Atlas changes such as the minimap and Greek locale). |
| `desktop/` | Electron shell for macOS, Windows and Linux: main process, file bridge, Telegram reminders, packaging config. |
| `mobile/` | Capacitor wrapper that turns the web build into the Android APK. |
| `docs/` | Interactive documentation page (served by GitHub Pages) and diagrams in `docs/img/`. |
| `.github/` | CI, Pages deployment, issue and pull request templates. |

## Security model

| Concern | Approach |
| --- | --- |
| Backup sources | Chosen only through the native file dialog in the main process; the page cannot name a path. Only `.excalidraw` files are read. |
| Telegram bot token | Entered inside the app only. Encrypted with Electron `safeStorage` (macOS Keychain) in the main process; never sent back to the page. |
| File access | The main process shows the folder dialog and performs all reads and writes, limited to folders you added. Path traversal and symlink escapes are rejected. Writes use a temporary file and rename. |
| IPC | Handlers verify the sender URL. |
| Telemetry | Analytics and error-reporting endpoints removed. No account, no cloud. |
| Tablet sync | Off until you switch it on. Every request needs the pairing code; after many wrong codes the server stops answering for a minute. |
| Repository | No secrets. Environment files hold only public upstream endpoints. |

## Limitations

- The desktop builds are not signed (no Apple Developer ID, no Windows certificate).
- Windows and Linux builds are produced by CI and have had less hands-on testing than the macOS app. On Linux the tray icon needs a desktop that supports it, and the Telegram token is stored through the system keyring when one is available.
- Greek translations of Excalidraw's own menus are complete only where upstream provides them; Atlas panels are fully translated.
- Online collaboration and Excalidraw+ features are removed; tablet sync works only with your own computer.
- The Android app has had little testing, and opening, saving and exporting files from its menu is not supported.
- Electron main-process messages (menus, tray, Telegram errors) are not yet translated.

## Roadmap

- Translate the Electron-side strings (menus, tray, Telegram errors).
- Full-canvas PNG and SVG export that includes lazily loaded images.
- Search across the text of all canvases in a project folder.

## Contributing

Issues and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first; report vulnerabilities as described in [`SECURITY.md`](SECURITY.md). Release notes are in [`CHANGELOG.md`](CHANGELOG.md).

## Credits and license

Built on [Excalidraw](https://github.com/excalidraw/excalidraw) by its contributors. MIT license, see [`LICENSE`](LICENSE) and [`NOTICE.md`](NOTICE.md).
