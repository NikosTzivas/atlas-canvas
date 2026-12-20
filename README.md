# Atlas Canvas

Atlas Canvas is a fork of [Excalidraw](https://github.com/excalidraw/excalidraw) designed for very large, image-heavy canvases: files of hundreds of megabytes with thousands of embedded images. It adds on-demand image loading, a project browser, crash-safe autosave, a themable interface in English and Greek, and a macOS desktop app with Telegram reminders.

Interactive documentation (memory model, theme preview, autosave walkthrough): <https://nikostzivas.github.io/atlas-canvas/>. The same page is in [`docs/index.html`](docs/index.html).

![Editor](docs/img/screenshot-editor-dark.png)

## Why it exists

Upstream Excalidraw reads every embedded image into memory when a file is opened. A canvas of about 500 MB with roughly 1,300 images is enough to freeze or crash a browser tab. Atlas Canvas keeps the file on disk, remembers where each image lives, and decodes an image only when it is about to be drawn.

![Architecture](docs/img/architecture.svg)

## Features

| Area | Description |
| --- | --- |
| Lazy images | Files of 32 MB or more are stream-scanned once; images are read from disk on demand. Files stay plain `.excalidraw` and open in upstream Excalidraw. |
| Projects | Add several folders; every `.excalidraw` file is listed automatically with filter, size and modification time. |
| Autosave | Every change is saved, or turn it off with the switch next to the status button; a reminder appears when a canvas opens and after every 5 edits while it is off. Large canvases append to a journal side file and merge into the real file when idle. A status button shows the state. |
| Undo and redo | Unlimited history. `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`. |
| Reminders | A second board where each box can carry a time and repeat rule. Notifications go to Telegram, optionally with a picture of the box. |
| Layout | Toolbars, menus and panels can be dragged anywhere (hold Alt/Option, or use layout editing in Settings). Positions are remembered. |
| Minimap | Three sizes, plus export of the whole canvas to PNG from the minimap toolbar. |
| Settings | 233 colour themes, a custom colour editor with contrast check, theme import and export, Liquid Glass surfaces, an animated colour wash, motion level, corner radius, density. |
| Languages | English and Greek, switchable at runtime or following the system language. |
| Desktop app | Electron shell for macOS: native folder dialog, menu-bar tray, hide on close, launch at login. |

## How lazy loading works

![Lazy loading](docs/img/lazy-loading.svg)

1. The file is read in 16 MB chunks. Image payloads are located by pattern and their byte ranges recorded; they are not kept in memory.
2. The remaining JSON (elements without image data) is parsed normally.
3. When an image enters the viewport it is read from its byte range, decoded through a temporary blob URL, and drawn. The URL is revoked as soon as the image has loaded.

Limitation: exporting the whole canvas to PNG with every image needs those images in memory. The minimap export therefore draws placeholders by default and loads image data only when you hold Shift while clicking the button.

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

The production build is written to `excalidraw-app/build`. The macOS app is described in [`desktop/README.md`](desktop/README.md).

## Security model

| Concern | Approach |
| --- | --- |
| Telegram bot token | Entered inside the app only. Encrypted with Electron `safeStorage` (macOS Keychain) in the main process; never sent back to the page. |
| File access | The main process shows the folder dialog and performs all reads and writes, limited to folders you added. Path traversal and symlink escapes are rejected. Writes use a temporary file and rename. |
| IPC | Handlers verify the sender URL. |
| Telemetry | Analytics and error-reporting endpoints removed. No account, no cloud. |
| Repository | No secrets. Environment files hold only public upstream endpoints. |

## Limitations

- The macOS app is not signed with an Apple Developer ID.
- Greek translations of Excalidraw's own menus are complete only where upstream provides them; Atlas panels are fully translated.
- Real-time collaboration and Excalidraw+ features are removed.
- Electron main-process messages (menus, tray, Telegram errors) are not yet translated.

## Credits and license

Built on [Excalidraw](https://github.com/excalidraw/excalidraw) by its contributors. MIT license, see [`LICENSE`](LICENSE) and [`NOTICE.md`](NOTICE.md).
