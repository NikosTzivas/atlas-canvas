# Atlas Canvas – desktop app (macOS)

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
