---
"@lapis-notes/lapis-plugin-terminal": minor
---

Add `TerminalMuxPlugin`, which registers only the Rex features under the `rex`
plugin id for hosts that keep their own `terminal` plugin, and
`createCommandMuxClient`, a `TerminalMuxClient` over a snake_case command
transport with exported wire types. `terminal-mux` now has one owner per App.
