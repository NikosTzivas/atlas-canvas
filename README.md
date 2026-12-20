# Atlas Canvas

A fork of [Excalidraw](https://github.com/excalidraw/excalidraw) tuned for **very large, image-heavy canvases** (hundreds of MB, thousands of images), with a native macOS app, a project browser, crash-safe autosave and Telegram reminders.

> Upstream Excalidraw loads every embedded image into memory when you open a file. A 500 MB canvas with ~1,300 images is enough to freeze or crash a normal browser tab. Atlas Canvas keeps images on disk and decodes only the ones you can actually see.

## Features

| Area | What it does |
| --- | --- |
| **Lazy images** | Large `.excalidraw` files are stream-scanned once; images are decoded on demand from the file. Plain `.excalidraw` stays fully compatible with upstream Excalidraw. |
| **Projects sidebar** | Add one or more folders, all `.excalidraw` files are listed automatically (sub-folders included), with filter, size and "modified" info. |
| **Autosave** | Every change is saved. Small canvases rewrite the file; big ones append to a `.journal` file next to it and merge into the real file when you stop. A status button shows the state. |
| **Unlimited undo/redo** | `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y`. |
| **Reminders** | A second board where each box can carry a reminder time and repeat rule. Notifications go to Telegram, optionally with a picture of the box, even when the window is closed (menu-bar app). |
| **Desktop app** | Electron shell for macOS: native folder dialog, menu-bar tray, hide-on-close, launch at login. |
| **No tracking** | Analytics/telemetry hosts are blocked; there is no account and no cloud. |

## Quick start (web)

Requires Node ≥ 22.13 and pnpm ≥ 11.

```bash
pnpm install
pnpm start          # dev server
pnpm build:app      # production build -> excalidraw-app/build
```

## Desktop app (macOS)

See [`desktop/README.md`](desktop/README.md).

## Privacy and security

- The Telegram bot token is typed **inside the app only**. It is stored encrypted with Electron `safeStorage` (macOS Keychain) in the main process and is never sent back to the page.
- The page cannot read arbitrary files: folder access goes through the main process, is limited to folders you added, rejects `..` and symlink escapes, and writes are atomic (temp file + rename).
- No secrets live in this repository. `.env*` files contain only upstream's public, non-secret endpoints; Firebase/collaboration keys were removed.

## Limitations

- The UI text is currently Greek; there is no language switch yet.
- The desktop app is macOS-focused. It is not code-signed with an Apple Developer ID (ad-hoc signature only).
- Real-time collaboration and Excalidraw+ features of upstream are removed or inactive.

## Credits and license

Built on [Excalidraw](https://github.com/excalidraw/excalidraw) by the Excalidraw contributors. Released under the MIT license, see [`LICENSE`](LICENSE) and [`NOTICE.md`](NOTICE.md).
