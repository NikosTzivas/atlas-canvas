# Contributing

Thanks for your interest in Atlas Canvas.

## Setup

Requires Node 22.13 or newer and pnpm 11 or newer.

```bash
pnpm install
pnpm start
```

## Before opening a pull request

```bash
pnpm test:typecheck
pnpm test:code
pnpm test:other
pnpm test:app --watch=false
```

CI runs the type check and a production build on every pull request.

## Guidelines

- Keep a change focused on one problem. Describe what it does and why.
- Do not change public interfaces, configuration or defaults without discussing it in an issue first.
- UI text goes through `tr("English text")`; add the Greek string to `excalidraw-app/data/i18n.ts`.
- Colours come from theme tokens (CSS variables), never hard-coded, so every theme keeps working.
- Never commit tokens, API keys or personal data. The Telegram bot token is entered inside the app and stored encrypted by the operating system; it must never appear in the repository.
- Files stay plain `.excalidraw` and must keep opening in upstream Excalidraw.

## Desktop app

See [`desktop/README.md`](desktop/README.md). Changes to the Electron main process need a manual test on macOS: folder dialog, autosave, tray, and quitting with unsaved work.

## Licence

By contributing you agree that your contribution is released under the MIT licence of this project.
