# Rex in other hosts

Some hosts already ship their own plain-shell terminal plugin with runtime id
`terminal`, so they cannot register `TerminalPlugin`. This chapter defines how
such a host loads only the multiplexer features of the
[Terminal plugin](terminal.md) under a different plugin identity, and how any
host can build a `TerminalMuxClient` from a command transport instead of
writing the client by hand.

## Requirements

| ID      | Requirement |
| ------- | ----------- |
| LPT-042 | The package MUST export `TerminalMuxPlugin`, default runtime id `rex` and name `Rex`, constructed as `(app, manifest?, sessions?, options?)` with the host's `TerminalSessionClient`, whose `mux` and `write`, `resize`, `onOutput` and `onExit` serve the provider's pane streams. It MUST register the `terminal-mux` view (LPT-021), the multiplexer commands under their LPT-022 local IDs, a "Rex" settings section with `rex.placement`, `rex.followActiveWindow` and `rex.claimMode` (LPT-030 values and defaults), and the Rex hosts section (LPT-036) with itself as source plugin. It MUST NOT register the `terminal` view, Open Terminal, New Terminal, a ribbon icon, the `terminal` settings section, shell or cwd settings, or seed a terminal leaf. It MUST persist only its three Rex settings in its own plugin data. New sessions MUST use the host's optional `sessionDefaults` shell and cwd, and none when omitted. `TerminalPlugin` MUST keep its id, commands, settings and stored data unchanged. The multiplexer commands, window view and host settings MUST depend on a small host interface rather than on either plugin class.  The plugin owning the Rex view MUST contribute the lapis-rex agent skill to the App and expose its SKILL.md to plugin skill installation. |
| LPT-043 | `terminal-mux` MUST have one owner per App. `TerminalMuxPlugin` is for hosts that do not load `TerminalPlugin`. When either plugin loads while another plugin already registers `terminal-mux`, it MUST NOT register the view, the multiplexer commands, the Rex hosts section or, for `TerminalMuxPlugin`, the Rex section, and MUST report the conflict as a warning notification. `TerminalPlugin` then keeps its plain terminal features. |
| LPT-044 | The package MUST export `createCommandMuxClient(transport, options?)` and the snake_case wire types `MuxCommand`, `MuxValue`, `MuxEvents`, `MuxEvent`, `MuxOutputs`, `MuxStreamOutput` and `MuxTerminalOutput`, matching the Lapis Server Rex protocol. The transport MUST provide `command`, `outputs(streams, signal, accept)` over `[streamId, cursor]` pairs, and `events(cursor, signal, accept)`; each read is bounded and MAY deliver several batches before it settles. The client MUST map every `TerminalMuxClient` method to one command and reject a reply of the wrong kind. It MUST learn availability, `location` and `rexHostId` from `status`. It MUST follow every opened pane stream through one shared output read, replay from cursor 0, deliver bytes in order, resume at each returned cursor, and restart the read when the stream set changes. A `null` output MUST end that stream with exit code `null`, and a stopped stream with no bytes MUST end it with its `exit_code`. Invalid output MUST fail the read and end every followed stream. Events MUST be followed only while a listener exists, fanned out to every listener, and forget a closed session's streams. The result MUST expose `mux`, a stream-only `sessions` client, `owns`, `write`, `resize`, `stop`, `onOutput`, `onExit`, `probe`, `close` (release streams and detach held sessions) and `dispose` (stop every read without detaching). |

The optional `moveWindow` command takes a source session, window, destination session on the same host, and optional before-window anchor. The command transport exposes it only when status advertises `window_moves`. Reordering preserves focus. Transferring keeps the window and pane IDs and follows the destination in the originating workspace tab by default.

## Hosting notes

The Lapis desktop app is the intended first host for `TerminalMuxPlugin`: it
keeps its own `terminal` plugin and adds Rex beside it. Command IDs are
namespaced by plugin id, so the same commands appear as `rex:rex-attach-session`
and so on. `terminal-mux` leaf state is identical under both plugins, so a
saved layout restores under either owner.

`createCommandMuxClient` is transport-neutral. Lapis Server can move its HTTP
client onto it by passing its `POST /terminal/mux` call as `command` and its
event-stream readers as `outputs` and `events`. A host that merges Rex streams
into its own session client routes a stream through `owns`, `write`, `resize`
and `stop`; a host with no other sessions passes the returned `sessions`
client straight to `TerminalMuxPlugin`. The client does not implement
`TerminalMuxHosts`; a host that has one passes it as the `hosts` option.

The published peer ranges stay unchanged. The source dependency-intake gate
(LPT-SPEC-002) rejects any public peer contract change, so admitting the
desktop cohort needs a reviewed intake policy change first. Compatibility was
qualified by swapping the locked development dependencies to API 0.10.1, UI
0.2.10 and Design Core 0.14.0 (the desktop cohort), then API 0.12.0, UI 0.2.11
and Design Core 0.16.0. In each, Svelte checks, every unit test, the package
build with publint, and every Storybook interaction and accessibility test
passed. The committed lockfile keeps API 0.6.5, UI 0.2.5 and Design Core
0.13.4.

Release 0.8.0 adds `TerminalMuxPlugin`, the single-owner rule and the command
transport client (LPT-042 to LPT-044). npm, runtime and manifest versions must
match.
