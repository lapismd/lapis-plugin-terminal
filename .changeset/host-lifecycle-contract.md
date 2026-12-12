---
"@lapis-notes/lapis-plugin-terminal": minor
---

Hosts can now control when plain terminals start shells and reconnect to retained ones, so one Terminal plugin serves both the hosted server and Lapis Desktop.

- `TerminalSessionClient.launch: "explicit"`: restored, remounted or seeded views show a "No running shell" Start action instead of starting a shell, and no default leaf is seeded (LPT-045). The default `"auto"` is unchanged.
- `TerminalSessionClient.attach(sessionId)`: re-follows a retained session and replays its output after the renderer restarts, instead of the `resize` probe (LPT-046).
- `createCommandTerminalClient(transport, options)`: a plain-session client over a command transport with ordered writes, cursor-resumed output, an admission fence, `suspend()` for guarded reloads, `closeAll()` and multiplexer stream routing (LPT-047).
- A restored session is bound only after it reconnects, so fit-time resizes no longer close a tab whose session is gone before LPT-017 can replace it.
- `createHostTerminalSessionClient` and its `desktop_terminal_session_*` bridge are deprecated and will be removed in the next major release (LPT-048).
