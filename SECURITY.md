# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private reporting:
**Security → Report a vulnerability** on this repository. Include the version or commit, what you did, and what happened.

You can expect an answer within a few days.

## Scope

- The Electron main process (file bridge, IPC handlers, Telegram integration).
- Handling of the Telegram bot token, which is stored with Electron `safeStorage` and never sent to the page.
- Path handling: access is limited to folders the user added.

## Out of scope

- Vulnerabilities in upstream Excalidraw that are not specific to this fork; report those upstream.
- The macOS app is not signed with an Apple Developer ID; the resulting Gatekeeper warning is known.
