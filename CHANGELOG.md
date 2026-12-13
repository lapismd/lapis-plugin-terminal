# @lapis-notes/lapis-plugin-terminal

## 0.10.3

### Patch Changes

- b7acb2a: Publish the release that 0.10.2 was meant to be: the last Terminal tab's shell now stops when its leaf closes, and close confirmation icons stay readable. The 0.10.2 tag never reached npm.

## 0.10.2

### Patch Changes

- 253ae42: Keep close confirmation icons white on the red destructive background for Terminal and Rex tabs and panes.
- a7332f4: Stop a Terminal tab's shell when closing it also closes its leaf, instead of leaving the shell running until the app exits.

## 0.10.1

### Patch Changes

- 16fa455: Use Add shortcut to start recording and Cancel to discard the draft. Terminal and Rex show each saved binding in a removable chip above the command row and add confirmed shortcuts alongside existing bindings. On macOS, the preview, chips and command list show ⌥ and ⌃ for Option and Control.
- e67e1d6: Refresh saved shortcut chips on command registry events and keep Normal Terminal pane headers visible at short bottom-panel heights.

## 0.10.0

### Minor Changes

- 5e75b41: Move Rex tabs within a session or transfer running tabs to another session on compatible hosts.
- 3555156: Share the Rex workspace layout, command palette, activity list and appearance settings across the Terminal and Rex plugins. Terminal tabs now use the Rex tab strip and pane styling. Both plugins can change the terminal font, cursor shape and blinking in place.
  
  Terminal and Rex now keep their tabs inside one Lapis view by default. Enable “Open terminal tabs as Lapis tabs” to open separate workspace tabs.
  
  The plugin that owns Rex contributes the lapis-rex agent skill. Use the palette to switch between tabs and sessions or close the active tab.
- 1d3d83b: Support Lapis Server’s Notes API 0.13 host while retaining Desktop compatibility.

### Patch Changes

- 897ab66: Show tab move commands according to the connected Rex Server revision.
- e025e43: Keep a Terminal's start request out of saved leaf state, so disabling and re-enabling the plugin shows Start instead of launching a shell (LPT-045).
- e29972a: Show current shortcuts and preview changes in the Terminal and Rex command palettes. Pair the selected command with a Press hotkey control and keep Save binding legible in light and dark themes. Preserve Ctrl in recorded shortcuts and keep the save, cancel and remove actions visible.

## 0.9.0

### Minor Changes

- 846cda3: Hosts can now control when plain terminals start shells and reconnect to retained ones, so one Terminal plugin serves both the hosted server and Lapis Desktop.
  
  - `TerminalSessionClient.launch: "explicit"`: restored, remounted or seeded views show a "No running shell" Start action instead of starting a shell, and no default leaf is seeded (LPT-045). The default `"auto"` is unchanged.
  - `TerminalSessionClient.attach(sessionId)`: re-follows a retained session and replays its output after the renderer restarts, instead of the `resize` probe (LPT-046).
  - `createCommandTerminalClient(transport, options)`: a plain-session client over a command transport with ordered writes, cursor-resumed output, an admission fence, `suspend()` for guarded reloads, `closeAll()` and multiplexer stream routing (LPT-047).
  - A restored session is bound only after it reconnects, so fit-time resizes no longer close a tab whose session is gone before LPT-017 can replace it.
  - `createHostTerminalSessionClient` and its `desktop_terminal_session_*` bridge are deprecated and will be removed in the next major release (LPT-048).
- e4f4f5a: Admit the current host cohorts: `@lapis-notes/api` 0.10, 0.11 and 0.12 and `@lapismd/design-core` 0.14, 0.15 and 0.16, alongside the existing API 0.2/0.4/0.6 and Design Core 0.12/0.13 ranges. Lapis Desktop and Lapis Server no longer install the plugin with unmet peers. The package is validated against Server's cohort (API 0.12.0, UI 0.2.11, Design Core 0.16.0); Desktop proves its API 0.10 / Design Core 0.14 cohort in its own acceptance, and Design Core 0.17 waits for a validating consumer.

## 0.8.0

### Minor Changes

- 41a6d3e: Add `TerminalMuxPlugin`, which registers only the Rex features under the `rex`
  plugin id for hosts that keep their own `terminal` plugin, and
  `createCommandMuxClient`, a `TerminalMuxClient` over a snake_case command
  transport with exported wire types. `terminal-mux` now has one owner per App.

## 0.7.0

### Minor Changes

- fa71bef: Show each Rex terminal's application icon and live program status. Panes and window tabs show the program a terminal runs, such as Claude Code, Codex or Neovim. A compact indicator shows OSC 7501 status: working, blocked for permission, a question or sign-in, done, or failed. The session menu shows which sessions need attention. Status updates never remount a terminal renderer.

## 0.6.2

### Patch Changes

- 90dcb48: Disable the Rex float toggle on a window's only tiled pane, with a tooltip that says why, so floating it can no longer empty the tiled layout. Docking a floating pane stays available.

## 0.6.1

### Patch Changes

- f536b8e: Draw a Rex pane that another client sizes at its imposed grid instead of a stale 80x24 canvas, so prompts no longer garble and long lines wrap at the owner's width.
  
  Rex panes another client controls are now claimed when you focus them by default (`terminal.rex.claimMode` `focus`), so the pane fits and wraps to its Lapis pane. Choose `manual` to keep the other client's size until you use Take control.

## 0.6.0

### Minor Changes

- Rex panes that run on another host now stream and accept input like local panes when the provider gives them a `streamId`, and keep a remote badge. Only a pane with no stream, or an unsupported one, still shows a placeholder (LPT-029).
- 7175173: A declarative Rex hosts settings section shows the server's own Rex with a copyable host ID and, when the mux client offers the optional `hosts` capability, lets the owner add SSH hosts, verify their host keys, connect and remove them. Each added host mirrors through its own client and leaves, and attaching or creating a session picks across every available Rex.

## 0.5.0

### Minor Changes

- b9effd0: Terminal text reads lighter: plain and Rex terminal surfaces draw with grayscale font smoothing, Rex pane titles use regular weight, and a login shell's leading "Last login:" line is drawn faint. The Terminal panel's first row now sits a small inset below the panel edge, with the New Terminal button still floating over the surface.

## 0.4.0

### Minor Changes

- 4e0af6e: Rex sessions and tabs can be renamed: the session menu offers "Rename session…", and double-clicking a tab or pressing F2 on it renames its window. The mux client contract gains optional `renameSession` and `renameWindow` methods; hosts without them hide renaming. The pane close icon now matches the other header icons in size and weight. A pane that holds keyboard focus after Rex focused another pane now shows the idle cursor instead of blinking. Window tabs sit in a grey rounded track with a white pill for the active tab and dividers between the rest, share their width evenly as windows are added, and show a green prompt tile with white-edged cards stacked behind it for windows with several panes.

## 0.3.0

### Minor Changes

- a5fd2dc: Rex windows gain a header with a searchable session picker (switch sessions, or create a named one), window tabs with a terminal tile (stacked when a window has several panes), a fading label and a close button on hover, and a new-window button; leaf titles show the session name. Rex sessions now open in the main area by default. Docked panes render as separate rounded cards with gaps; floating layers stay flat. Only the focused terminal blinks a block cursor; other terminals show a steady dotted cell outline, and unfocused Rex panes, header included, recede behind a light grey tint. Pane controls appear when hovering anywhere on a pane, and "Take control" is an icon-only header action with a tooltip. Panes another client sizes keep that client's grid at the shared terminal font, so prompts no longer wrap into stray `%` marks, and a pane mounting in the background no longer moves the provider's focused pane. Rex panes use the Terminal panel's font and spacing, and the Terminal panel's New Terminal button floats over the surface instead of taking a row.

### Patch Changes

- 1cf4ff4: The terminal's overlay scrollbar track and thumb now have fully rounded ends, like native overlay scrollbars.
- fbf4d3b: Terminal settings registration no longer rewrites each setting at startup when the host already holds the same value, so hosts stop persisting their settings file several times while loading.

## 0.2.0

### Minor Changes

- a0104d6: Add a provider-neutral terminal multiplexer view. Hosts that pass a `mux` client (`TerminalMuxClient`) on their `TerminalSessionClient` can attach multiplexer sessions such as Rex: each window opens as a `terminal-mux` leaf that renders split layouts, zoom, floating and minimized layers, ownership letterboxing and remote or unsupported placeholders, and sends every layout action back to the provider.
