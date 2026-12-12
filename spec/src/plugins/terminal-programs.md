# Terminal applications and program status

A mux provider such as Rex may report what each terminal runs and what that
program says about itself. The plugin turns those facts into an application
icon and an activity indicator on panes, window tabs and session navigation.
This chapter extends the [Terminal plugin](terminal.md) multiplexer
requirements.

## Requirements

| ID      | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LPT-038 | A mux pane MAY carry `program` and a view event MAY carry `paneId` with the whole new `program` (or `null` when the provider forgets it): the foreground process (`name`, and `path`, `invokedPath`, `argv0` and `script` when known), its `ancestors`, `title`, OSC 7501 `statuses`, `exit`, `processKnown`, `statusUnsupported` and a monotonic `version`. The session store MUST apply a program event without refetching or replacing the view, MUST keep for each pane only the program with the highest `version` across views and events, so a late view or event never overwrites a newer one, MUST ignore program events for sessions it does not hold, and MUST forget a session's programs when it disowns it. Program metadata MUST NOT remount or write to a renderer.                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| LPT-039 | A central, extensible application registry MUST give each terminal application a canonical ID, display name, kind, exact executable names, package script segments, OSC 7501 app IDs and a bundled icon. It MUST cover Claude Code, OpenAI Codex, OpenCode, Cursor Agent, Gemini CLI, GitHub Copilot CLI, Pi, Goose, Aider, bash, zsh, fish, Node.js, Deno, Bun, Python, Neovim, Vim, Git, Jujutsu, Docker, SSH and common build tools. Identity MUST be resolved, strongest first, from (1) an applicable status record's `effectiveApp` or `app` — a working or blocked record, or one whose owner is the foreground process or an ancestor, so a `done` or `error` record left by an exited program never overrides a newly running one; (2) an agent among the foreground's ancestors, so a tool an agent runs keeps the agent's identity; (3) the foreground's script, `argv0`, name, invoked path and path; (4) the terminal title, only while no process is known and only as a whole, case-insensitive match; and (5) a generic executable or terminal icon. Matching MUST be exact on names and path segments, never on substrings. Icons MUST be bundled with the package, with licences recorded beside them, and MUST NOT be fetched. |
| LPT-040 | Activity MUST be derived from status records only, never from output: no record is `unknown`; a terminal's activity is its most urgent record, by `blocked` > `error` > `working` > `done` > `idle` > `unknown` and then the newest; a blocked activity MUST carry its reason (`permission`, `question`, `auth` or `unspecified`), and activity MUST carry the record's progress, title and message. Window activity MUST aggregate every pane of the window, floating layers included, and session activity every pane of the session or of a session summary's `programs`, with counts of terminals needing attention (blocked) and working, while each terminal keeps its own records. Identity and activity MUST be independent, and no record expires by time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| LPT-041 | Each mux pane header MUST show its application icon in place of the generic terminal glyph and a trailing compact activity indicator after its unchanged label. Each window tab MUST show its focused pane's application icon and a trailing indicator of the window's activity, with a slot reserved so the tab keeps its size. The session menu trigger MUST show the session's activity, and each listed session MUST show its activity and counts; the attach picker MUST name those counts. Indicators MUST show nothing for `unknown` and `idle`, an animated spinner for `working` that stops under `prefers-reduced-motion`, an attention mark for `blocked`, green for `done` and red for `error`, and MUST be dimmed with an "out of date" label while the client is unavailable. Each shown indicator MUST have an accessible label and tooltip naming the application, the state or blocked reason, progress, and the program's title and message as plain text; program text MUST NOT be rendered as HTML or Markdown.                                                                                                                                                                                                               |

## Sources and limits

Rex is the source of truth for what runs in a terminal and what it reports:
its foreground process inspection and the OSC 7501 Program Status Protocol.
The plugin consumes those facts through the provider-neutral mux contract
(LPT-038) and never inspects processes, parses screens, intercepts output or
opens a connection of its own. The registry, identity resolution and activity
selectors live in `app-registry.ts` and `program-activity.ts`, separate from
transport.

Bundled icons: Lobe Icons (`@lobehub/icons-static-svg` 1.107.0, MIT) for
Claude Code, Codex, OpenCode, Cursor, Gemini CLI, GitHub Copilot and Goose, and
Simple Icons (`simple-icons` 16.40.0, CC0 1.0) for shells, runtimes, editors,
Git, Docker and build tools. Their licence text is kept in `app-icons.ts`.
Simple Icons has no OpenAI mark, so Codex uses the Lobe glyph. Pi, Aider,
Jujutsu, SSH and other shells use Lucide icons from Design Core.

Compatibility and limits:

- Desktop Lapis has no Rex provider; its `lapis-terminal` PTY host reports no
  `program`, so terminals keep the generic icon there. A desktop Rex provider
  would reuse `lapis-terminal-rex` unchanged.
- An older Rex without the `process` or `program_status` method keeps working:
  the provider reports `statusUnsupported`, panes show unknown activity, and
  identity falls back to the title.
- A process that lives under about a second and a half may never appear in
  `process_changed`, so its icon may not show.
- Live program events reach only sessions the client holds. Session menu and
  picker counts for other sessions come from `listSessions` when the menu
  opens, not live.
- No coding agent is known to emit OSC 7501 by itself. Rex's own
  `rex skill setup` installs Claude Code and Codex hooks for terminal context
  and resume on the Rex host; status for any agent appears only when the agent
  or a hook the user installed reports it. Lapis installs nothing and never
  changes agent configuration; identity still works from the process alone.
- Release 0.7.0 adds application icons and live program status (LPT-038 to
  LPT-041). npm, runtime and manifest versions must match.
