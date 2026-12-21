# Atlas Canvas – desktop app (macOS, Windows, Linux)

Electron shell around the web app. The web build is served from the private `atlas://app` origin; folder access is handled in the main process (`fsbridge.js`), Telegram, reminders and backups in `telegram.js` / `reminders.js` / `backup.js`.

## Run from source

```bash
pnpm build:app            # in the repository root
cd desktop
npm install
npm start
```

## Build the .app and a .dmg

```bash
pnpm build:app
rm -rf desktop/web
cp -R excalidraw-app/build desktop/web
cd desktop
npm install
bash build-installer.sh
```

Output: `desktop/dist-app/Atlas Canvas.app` and `.dmg`. Optional files next to the script: `icon.png` (1024×1024 PNG) and `dmg-background.png` (660×428).

The script unzips the cached Electron download itself, because `npm install` can leave `Electron.app` empty on some Macs, and signs the bundle ad-hoc (no Apple Developer ID).

## Telegram reminders

1. Create a bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. In the app: Reminders → Telegram → paste the token, then press the detect-chat button after sending your bot a message.
3. The token is stored encrypted in the macOS Keychain. It is never written to this repository or to the web page.

## Environment variables (testing only)

| Variable | Effect |
| --- | --- |
| `ATLAS_TICK_MS` | Reminder scheduler interval (default 15 000 ms). |
| `ATLAS_TELEGRAM_API` | Override the Telegram API base URL (point it at a mock server). |
| `ATLAS_TEST_INSECURE_STORE=1` | Bypass Keychain. Ignored in packaged builds. |
| `ATLAS_TEST_PICK=<dir>` | Skip the native folder dialog. Ignored in packaged builds. |

## Windows and Linux builds

The packaging config lives in the `build` section of `package.json` (electron-builder). Each platform has to be built on that platform; the easiest way is the `Desktop builds` GitHub Actions workflow, which builds all three and attaches them to a release when you push a tag:

```bash
git tag v1.1.0
git push origin v1.1.0
```

To build on your own machine instead (from the repository root):

```bash
pnpm build:app
node -e "require('fs').cpSync('excalidraw-app/build','desktop/web',{recursive:true})"
cd desktop
npm install
npx electron-builder
```

Output goes to `desktop/release/`: `.dmg` on macOS, `.exe` and `.zip` on Windows, `.AppImage` and `.tar.gz` on Linux. `assets/icon.png` is the installer icon and `assets/tray.png` the tray icon used on Windows and Linux.
