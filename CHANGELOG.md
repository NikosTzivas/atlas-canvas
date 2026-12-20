# Changelog

## Unreleased

### Added
- Backups: pick files and folders and an interval; changed canvases are sent to Telegram automatically, large files in parts.
- Reminders board uses a two-column layout (canvas left, panel right) that stays centred.
- Save prompt for canvases that were never saved: name, folder and save after every 5 edits.
- Confirmation when closing with unsaved work.
- Drag handles built into the drawing toolbar and the properties panel.
- "Edit layout" mode in Settings.
- Autosave switch next to the status button.
- GitHub Pages documentation site.

### Changed
- Appearance settings list the basic options first; themes show 36 at a time.
- Liquid Glass no longer uses backdrop blur, which removes the lag on large canvases.

### Fixed
- Reminders board layout (a stray `position: relative` rule broke the full-screen board).
- Preferences menu freezing when Liquid Glass was on.
- Square glass box behind the autosave controls.
- Overlapping labels in the lazy-loading and architecture diagrams.

## Initial public version

- Lazy image loading for canvases of 500 MB and more, project browser, autosave with journal, Reminders with Telegram, 233 themes, English and Greek, minimap with PNG export, macOS desktop app.
