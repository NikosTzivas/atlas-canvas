#!/usr/bin/env bash
# Builds "Atlas Canvas.app" and "Atlas Canvas.dmg" on this Mac.
# Run inside the folder that holds main.js, package.json, web/ and node_modules/:   bash build-installer.sh
# Idea taken from Atlas Charts' scripts/mac-app/build-app.sh: one script, optional icon + DMG background,
# ad-hoc codesign, a styled DMG (app + Applications shortcut), hdiutil UDRW -> UDZO.
#
# Optional files next to this script:
#   icon.png            1024x1024 PNG, becomes the app icon
#   dmg-background.png  660x428 PNG with an arrow between the two icons
# Output: dist-app/Atlas Canvas.app and dist-app/Atlas Canvas.dmg
set -euo pipefail

if [[ "$(uname)" != "Darwin" ]]; then echo "This builds a macOS app and has to run on the Mac." >&2; exit 2; fi
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NAME="Atlas Canvas"
OUT="${1:-$ROOT/dist-app}"
APP="$OUT/$NAME.app"
DMG="$OUT/$NAME.dmg"
ICON="$ROOT/icon.png"
BACKGROUND="$ROOT/dmg-background.png"
WORK="$(mktemp -d -t atlas-canvas)"
RW_DMG="$(mktemp -u -t atlas-rw).dmg"
trap 'rm -rf "$WORK" "$RW_DMG"' EXIT

[[ -f "$ROOT/main.js" && -f "$ROOT/package.json" ]] || { echo "main.js / package.json not found next to this script." >&2; exit 2; }
[[ -f "$ROOT/web/index.html" ]] || { echo "web/index.html not found: copy the 'pnpm build:app' output to web/ first." >&2; exit 2; }

# 1) Electron runtime. npm's own unzip silently fails on this Mac, so unzip the cached download with ditto.
VERSION="$(node -p "require('$ROOT/node_modules/electron/package.json').version")"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
if [[ ! -d "$ELECTRON_APP/Contents/Frameworks" ]]; then
  ZIP="$(find "$HOME/Library/Caches/electron" -name "electron-v${VERSION}-darwin-arm64.zip" 2>/dev/null | head -1)"
  [[ -n "$ZIP" ]] || { echo "Electron $VERSION zip not found in ~/Library/Caches/electron. Run 'npm install' first." >&2; exit 2; }
  ditto -xk "$ZIP" "$WORK/electron"
  ELECTRON_APP="$WORK/electron/Electron.app"
fi

# 2) Assemble the app
mkdir -p "$OUT"
rm -rf "$APP" "$DMG"
ditto "$ELECTRON_APP" "$APP"
mkdir "$APP/Contents/Resources/app"
for f in main.js preload.js fsbridge.js telegram.js reminders.js backup.js sync.js package.json; do [[ -f "$ROOT/$f" ]] && cp "$ROOT/$f" "$APP/Contents/Resources/app/"; done
ditto "$ROOT/web" "$APP/Contents/Resources/app/web"
PLIST="$APP/Contents/Info.plist"
plutil -replace CFBundleName -string "$NAME" "$PLIST"
plutil -replace CFBundleDisplayName -string "$NAME" "$PLIST"
plutil -replace CFBundleIdentifier -string "com.atlascanvas.app" "$PLIST"

# 3) Icon (optional)
if [[ -f "$ICON" ]]; then
  ICONSET="$WORK/Atlas.iconset"
  mkdir -p "$ICONSET"
  for size in 16 32 128 256 512; do
    sips -z $size $size "$ICON" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
    sips -z $((size * 2)) $((size * 2)) "$ICON" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/electron.icns"
else
  echo "No icon.png next to the script: the app keeps the default Electron icon."
fi

# 4) Ad-hoc signature (not a Developer ID: the first launch from another Mac may need right-click > Open)
codesign --force --deep --sign - "$APP"
touch "$APP"

# 5) DMG: the app, a shortcut to Applications and an optional background
STAGE="$WORK/dmg"
mkdir -p "$STAGE"
ditto "$APP" "$STAGE/$NAME.app"
ln -s /Applications "$STAGE/Applications"
if [[ -f "$BACKGROUND" ]]; then
  mkdir "$STAGE/.background"
  cp "$BACKGROUND" "$STAGE/.background/background.png"
fi

[[ -d "/Volumes/$NAME" ]] && hdiutil detach "/Volumes/$NAME" -force >/dev/null 2>&1 || true
hdiutil create -volname "$NAME" -srcfolder "$STAGE" -fs HFS+ -format UDRW -ov "$RW_DMG" >/dev/null
hdiutil attach "$RW_DMG" -readwrite -noverify -noautoopen >/dev/null

# Finder lays out the window. If it refuses, the DMG still works, only plain.
osascript <<APPLESCRIPT || echo "Could not style the DMG window (Finder did not allow it). The DMG still works."
tell application "Finder"
	tell disk "$NAME"
		open
		delay 1
		set current view of container window to icon view
		set toolbar visible of container window to false
		set statusbar visible of container window to false
		set viewOptions to the icon view options of container window
		set arrangement of viewOptions to not arranged
		set icon size of viewOptions to 128
		set text size of viewOptions to 13
		$( [[ -f "$BACKGROUND" ]] && echo 'set background picture of viewOptions to file ".background:background.png"' )
		set position of item "$NAME.app" of container window to {180, 205}
		set position of item "Applications" of container window to {480, 205}
		try
			set position of item ".background" of container window to {1000, 1000}
		end try
		try
			set position of item ".fseventsd" of container window to {1000, 1000}
		end try
		set the bounds of container window to {200, 120, 860, 548}
		delay 1
		set the bounds of container window to {200, 120, 860, 548}
		update without registering applications
		delay 2
		close
	end tell
end tell
APPLESCRIPT

rm -rf "/Volumes/$NAME/.fseventsd" 2>/dev/null || true
sync
hdiutil detach "/Volumes/$NAME" >/dev/null 2>&1 || hdiutil detach "/Volumes/$NAME" -force >/dev/null
hdiutil convert "$RW_DMG" -format UDZO -imagekey zlib-level=9 -o "$DMG" >/dev/null

echo "Built: $APP"
echo "Built: $DMG"
