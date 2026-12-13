# Host lifecycle for plain terminals

Hosts differ in when a shell may start and whether it outlives the renderer.
Lapis Server stops shells with the page; Lapis Desktop keeps them across a
guarded reload and never starts one on a cold restart. These optional,
provider-neutral contracts let one `TerminalPlugin` serve both. Clients that
omit them keep the existing behaviour (LPT-004, LPT-013, LPT-017).

## Requirements

| ID      | Requirement |
| ------- | ----------- |
| LPT-045 | `TerminalSessionClient.launch` MAY be `"auto"` (the default) or `"explicit"`. Under `"explicit"` a terminal view MUST start a shell only for Open Terminal, New Terminal, the ribbon or its own Start action. A view restored from layout, remounted or seeded with no live session MUST instead show a Design Core empty state titled "No running shell" with a Start button, keeping its subscribed renderer, and MUST NOT call `create` until Start. The start request MUST NOT be persisted in view state or in the leaf's saved state: commands MUST deliver it to the view, and a `start` key in restored state MUST be ignored. The plugin MUST NOT seed a default leaf (LPT-004) under `"explicit"`. |
| LPT-046 | `TerminalSessionClient.attach(sessionId)` MAY re-follow a retained session after the renderer restarts: the client MUST replay the output it retains and then live output through `onOutput`, and resolve `false` (or reject) when the session is gone. With `attach`, the panel MUST use it instead of the `resize` probe, after subscribing (LPT-013), and then send its fitted size. A gone session follows LPT-045 under `"explicit"` and LPT-017 otherwise. |
| LPT-047 | The package MUST export `createCommandTerminalClient(transport, options?)` and the snake_case wire types `TerminalWireCommand` (`create`, `write`, `resize`, `stop`, `close_all`), `TerminalWireValue` and `TerminalWireOutput`, shaped after `lapis-app-protocol`. The client MUST serialize writes and resizes per session, reject sessions it does not own, follow each owned session with bounded `output` reads that resume at the returned cursor and validate each read, report truncation, and emit exit once a finished read carries no bytes. It MUST stop a shell whose creation completed after its admission gate closed. `forwardCwd: false` MUST send no cwd. `attach` MUST replay from cursor 0. `suspend()` MUST stop every read and make `stop` a local unsubscribe so a guarded reload keeps shells; `closeAll()` MUST send `close_all`; `dispose()` MUST stop reads without stopping shells. An optional `mux` (`createCommandMuxClient`) MUST receive the I/O of the pane streams it owns. |
| LPT-048 | `createHostTerminalSessionClient` and the `desktop_terminal_session_*` bridge it calls are deprecated and MUST be removed in the next major release. Hosts MUST inject their `TerminalSessionClient` through the `TerminalPlugin` constructor; until removal the constructor default keeps the bridge. |
| LPT-049 | Closing a view's last terminal tab MUST retire that tab's shell before the leaf leaves the workspace, because removing a leaf does not unload its View. A later unload MUST NOT stop it again. |
