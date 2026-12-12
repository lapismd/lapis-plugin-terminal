# Terminal plugin

The plugin registers a movable `terminal` view whose default surface is the
workspace bottom panel.

When the host also provides a terminal multiplexer (for example Rex), the
plugin mirrors its sessions. Each multiplexer window gets its own
`terminal-mux` leaf, and that window's splits, zoom, and floating layers render
inside the leaf. The provider owns all layout state. Lapis sends every layout
action to the provider as a command and re-renders from the next revision.
A host that keeps its own `terminal` plugin loads only these multiplexer
features through `TerminalMuxPlugin` ([Rex in other hosts](terminal-rex-embedding.md)).

## Requirements

| ID      | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LPT-001 | `@lapis-notes/lapis-plugin-terminal` MUST ship runtime id `terminal`, distribution `first-party-external`, provenance `official`, and `enabledByDefault: true`.                                                                                                                                                                                                                                                                                                                                                                                     |
| LPT-002 | The plugin MUST register view type `terminal` with `ViewAccess.command` opener Open Terminal. That command MUST reveal a retained terminal when none is visible, and create a new bottom-panel terminal when a terminal is already visible or none exists. |
| LPT-003 | The global New Terminal command MUST create a new bottom-panel leaf and host session. The plus button in a Terminal view MUST create a session inside that view by default. Each inner tab MUST retain its PTY across tab switches. Multi-tab layouts MUST restore their sessions and selected tab. Terminal tabs MUST have stable numbered labels. |
| LPT-004 | After layout restore, if no `terminal` leaf exists, the plugin MUST seed one bottom-panel leaf and open the dock. Persisted terminal leaves MUST win. Clients with `launch: "explicit"` seed no leaf (LPT-045). |
| LPT-005 | Production source MUST receive `App` explicitly or from API context and MUST NOT read `globalThis.app`. The plugin MUST NOT depend on `@lapismd/terminal-host` at runtime. |
| LPT-006 | When `terminal-runtime` is unavailable the panel MUST stay usable and explain that Terminal sessions require a supported native host with terminal access enabled. When a `terminal-mux` leaf has no usable multiplexer client for its provider, it MUST stay usable and show provider-neutral unavailable text: the client's own `reason` when present, otherwise text that names no specific provider or host binary. |
| LPT-007 | Package Storybook MUST cover `Plugins/Terminal/*` placements and show every registered application icon (LPT-039) at tab and pane header sizes. Rex stories MUST use the full-viewport Lapis WorkspaceShell. Both production plugins and the catalog MUST use the same terminal surface with a page-centered Design Core action palette, registered plugin hotkeys, terminal-only fonts, plugin settings, one live placement selector for the four shell toolbar positions, Activity in a horizontal-toolbar popover or inline sidebar list, per-pane tab icons and optional inline close confirmation using in-memory services. The Lapis workspace tab MUST use the active session name and follow session changes and renames. The pane close button MUST share the size, padding and round hover treatment of the other pane header actions. The horizontal tab close button MUST use the same inline confirmation as the pane button, with an independent default-on switch for tabs. Each terminal appearance control MUST describe its effect in the declarative settings schema. Expanded sidebars MUST use the same gap to the panes on either side. Closing a sidebar MUST release that space. The Activity footer MUST provide separate host and grouping menu and text search controls. Menu labels MUST stay on one line. Inline naming and command fields MUST show the caret without a focus ring. Command context chips MUST return to the parent menu. The keybinding editor MUST pair the selected command with a trailing Press hotkey control in one field, list all current bindings, preview the pressed modifiers and key, and save only on explicit confirmation. Cancel MUST preserve the bindings. The icon-only Remove binding action MUST have an accessible name. All controls MUST fit within the palette. The Save binding label MUST maintain at least 4.5:1 contrast in its enabled and disabled states in light and dark themes. The palette MUST support previous and next tab, previous and next Rex session on the current host, and closing the selected tab using its confirmation preference. Normal Terminal Activity and palette search MUST list and select the same terminal tabs as the tab strip. Normal Terminal and Rex MUST keep their tabs within the current workspace leaf by default. Both plugins MUST provide a declarative, default-off Open terminal tabs as Lapis tabs switch for separate workspace tabs. Both sidebars MUST highlight the Activity toggle while its list is open. Left sidebar tab cards MUST align activity indicators to their right padding. Changed visual stories MUST remain `visual-pending`. |
| LPT-008 | The plugin MUST own one VT renderer: packaged Ghostty WASM through a privately bundled, version-pinned `ghostty-web` build. It MUST NOT ship or load xterm.js, and MUST NOT import `@lapismd/terminal-host`. Host output MUST remain raw `Uint8Array` bytes until Ghostty receives it. |
| LPT-009 | The plugin MUST NOT register or persist a renderer setting. Legacy `renderer` and `terminal.renderer` values MUST be ignored while shell and cwd settings remain readable. |
| LPT-010 | When Ghostty WASM fails to load or construct, the panel MUST show its existing terminal error empty state. Plugin load MUST NOT fail and MUST NOT load a fallback VT renderer.                                                                                                                                                                                                                                                                                                                                                                      |
| LPT-011 | The session client MUST read the current `terminal-runtime` capability on each use. When that capability becomes available, live panels MUST remount.                                                                                                                                                                                                                                                                                                                                                                                               |
| LPT-012 | Unavailable and error Terminal panels MUST compose `@lapismd/design-core/shadcn/empty` with a title, description, and icon. They MUST keep the existing unavailable and error test ids.                                                                                                                                                                                                                                                                                                                                                             |
| LPT-013 | The panel MUST subscribe to session output before create or reuse so restore and early echoes remain visible.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| LPT-014 | Ghostty MUST receive workspace view colors before `open()`. Theme writes after open MUST NOT assign Ghostty `options.theme`. Ghostty MUST NOT keep a hardcoded dark canvas when the theme is light, and MUST hide helper and contenteditable carets.                                                                                                                                                                                                                                                                                                |
| LPT-015 | The plugin MUST persist optional `terminal.shell` and `terminal.cwd`. Empty shell MUST use the host default. Empty cwd MUST use the desktop vault path when available, otherwise the host workspace. Live sessions MUST send those values on create. The live panel MUST fill its available width without outer content padding; the overlay scrollbar MUST reach the right viewport edge, and its track and thumb MUST have fully rounded ends. Empty states MUST remain flush. Plugin chrome MUST use the `square-terminal` icon.                 |
| LPT-016 | When the bound host session exits, or a later write or resize reports that session unavailable, the affected inner terminal tab MUST close (the leaf closes with its last tab) and the workspace MUST commit that layout so the dock tab is removed. The panel MUST NOT keep an in-place process-exited banner. In a `terminal-mux` leaf, a pane whose stream exits or reports itself unavailable MUST NOT close the leaf. The pane MUST resync and disappear when the provider's next revision drops it. The leaf MUST close only when the provider closes its window or session (LPT-023). |
| LPT-017 | When a persisted session cannot be resized or attached, the panel MUST create a replacement session instead of keeping a dead leaf; under `launch: "explicit"` it MUST show Start instead (LPT-045, LPT-046).                                                                                                                                                                                                                                                                                                                                                                                                                 |
| LPT-018 | The Ghostty adapter MUST debounce container fit, chunk writes, and swallow a Ghostty write RangeError. Create and reuse MUST use the fitted size and MUST NOT send a host resize when cols and rows are unchanged.                                                                                                                                                                                                                                                                                                                                  |

| LPT-019 | Embedding hosts MAY supply optional font family and size through the TerminalPlugin constructor. Omitted options MUST preserve the existing appearance. Custom regular and bold fonts MUST finish loading or fail before Ghostty constructs and fits the viewport; a font-load failure MUST retain a usable fallback. The plugin’s 12-point Menlo default MUST render at 12 CSS pixels at default zoom. Increases, decreases and host-provided sizes MUST use that same logical scale. Fonts and shell policy remain host-owned. |
| LPT-020 | The plugin MUST define a provider-neutral multiplexer contract in `src/lib/mux/mux-types.ts`, exported from the package entry. `MuxSessionView` carries `provider`, `sessionId`, `revision`, `label`, `activeWindowId`, provider-ordered `windows`, and `panes` keyed by pane ID. `MuxWindow` carries `windowId`, `label`, `focusedPaneId`, `zoomedPaneId`, and `layers`. `MuxLayer` carries `layerId`, `floating`, `bounds`, `minimized`, and a `root` node. A node is either a pane (`paneId`, `rect`) or a split (`splitId`, `direction` `row` or `column`, `ratio`, `before`, `after`, `rect`). Every `rect` and floating `bounds` is `{x, y, width, height}` in fractions (0..1) of the window, and the tiled layer's `bounds` is `null`. Cell sizes come only from `MuxPane.size`. `MuxPane` carries `paneId`, `streamId`, `label`, `kind` (`terminal` or `unsupported`), `remote`, and `ownership` (`self`, `other`, or `none`). `TerminalMuxClient` exposes `provider`, `available`, `reason`, `listSessions`, `createSession`, `attach`, `detach`, `view`, `onViewChanged`, `newWindow`, `closeWindow`, `split`, `closePane`, `resizeSplit`, `focusPane`, `zoomPane`, `claimPane`, `floatPane`, `moveLayer`, `movePane`, `minimizeLayer`, and optional `openStream`. `TerminalSessionClient` MAY carry it as `mux`. Pane I/O MUST reuse the session client's `write`, `resize`, `onOutput`, and `onExit`, keyed by `streamId`. Plugin source MUST NOT import `@lapismd/terminal-host`, `rex-client`, or Rex-specific types. |
| LPT-021 | The plugin MUST register internal view type `terminal-mux`, whose persisted state is exactly `{provider, sessionId, windowId}`, plus `hostId` for a session on an added Rex host (LPT-037). The view MUST render that window from the latest provider view and MUST NOT persist layout, pane, or ratio data in leaf state. |
| LPT-022 | The plugin MUST register `rex-attach-session`, `rex-new-session`, `rex-split-right`, `rex-split-down`, `rex-close-pane`, `rex-new-window`, `rex-close-window`, and `rex-zoom-pane`. They MUST be available only while a usable multiplexer client exists. Pane and window commands MUST act on the active `terminal-mux` leaf and its focused pane. `rex-attach-session` MUST open a picker over `listSessions`. `rex-new-session` MUST create a session with the shell and cwd settings, then attach it. `rex-close-pane` and `rex-close-window` MUST ask for confirmation before sending the command. |
| LPT-023 | In the default mode, attaching a session MUST show its active window in a Rex view. Switching windows or sessions MUST reuse the originating leaf, including across trusted hosts. Removing its selected window MUST select a surviving window if available. In separate-workspace-tabs mode, attaching a session MUST open one `terminal-mux` leaf per provider window, in provider order, at the placement setting, and then reveal the active window. When the provider adds a window, its leaf MUST open. When the provider closes a window or session, its leaves MUST close. Each of those changes MUST commit the workspace layout. A leaf the user closed MUST NOT reopen while its window still exists. Restored leaves MUST NOT open leaves for other windows. A restored leaf whose window or session no longer exists MUST close itself. |
| LPT-024 | Splits MUST render inside the window's single leaf as nested two-child flex containers sized by the split ratio, never as workspace splits. Layout MUST come from split ratios and fractional rects, never from cell counts. Each divider MUST be a focusable separator that can be dragged and moved with the arrow keys. Releasing a drag or pressing a key MUST send `resizeSplit` with the first pane of each subtree, so the provider resolves the innermost split between them. Each terminal pane MUST own one renderer from `renderers/`. It MUST subscribe to output and exit before calling `openStream` or sending its fitted size. |
| LPT-025 | The provider MUST be the source of truth for layout. Layout actions MUST be sent as provider commands, and the leaf MUST re-render only from a newer view revision. A change event MUST cause a refetch only when its revision is newer than the held view. A fetched view older than or equal to the held view MUST be dropped, except that an explicit resync MAY replace an equal revision. A dragged divider ratio MAY stay optimistic until the command settles and a newer revision arrives. A rejected command MUST drop that optimistic value and resync the view. Moving a leaf within the Lapis workspace MUST stay local. |
| LPT-026 | Closing a `terminal-mux` leaf MUST NOT send `closeWindow`, `closePane`, or `stop`. When the last leaf for a session closes and no leaf for that session reloads in the same turn, the plugin MUST call `detach` for that session and forget its view. |
| LPT-027 | A pane whose ownership is `other` MUST NOT send `resize`. Its renderer MUST hold the provider-reported `MuxPane.size` grid instead of fitting its element, from its first frame and with a canvas sized to that grid rather than to any earlier fit, at the shared terminal font and clipped by the pane, and MUST offer an icon-only "Take control" header action with a tooltip that sends `claimPane` with mode `take`. With claim mode `focus`, focusing a pane this client does not control MUST send that claim. Focus the user moves into a pane MUST send `focusPane`; focus a renderer takes while mounting MUST NOT. |
| LPT-028 | When a window has `zoomedPaneId`, that pane MUST fill the whole window. Floating layers that are not minimized MUST be positioned absolutely over the tiled layer, with their fractional bounds applied as percentages of the window view. Panes in a floating layer MUST accept input and resize like tiled panes. Minimized floating layers MUST render as labelled chip buttons that restore their layer through `minimizeLayer`. |
| LPT-029 | A pane that is `unsupported`, or has no `streamId`, MUST render a labelled placeholder instead of a renderer, and MUST NOT write, resize, or open a stream. A terminal pane without a stream that is `remote` MUST say it runs on another host. A `remote` terminal pane with a `streamId` MUST render and stream like a local pane, and MUST show that it runs on another host. |
| LPT-030 | The plugin MUST persist `terminal.rex.placement` (`main` by default, or `bottom`), `terminal.rex.followActiveWindow` (`false` by default), and `terminal.rex.claimMode` (`focus` by default, so a pane the user focuses fits and wraps to its Lapis pane, or `manual`). Unknown values MUST fall back to these defaults. Following the provider's active window MUST happen only while `terminal.rex.followActiveWindow` is on. Startup MUST NOT write a setting the host already holds with the same value. |
| LPT-031 | Tiled panes MUST render as separate rounded cards separated by the window gap; a floating layer's panes MUST sit flush inside its card, separated by 1px dividers. Each divider MUST mirror the Lapis workspace split handle: its line widens to `--ui-workspace-resize-handle-active-size` in the accent colour while hovered, focused, or dragged (between tiled cards it shows only then), with a pointer target at least 4px either side that shows the resize cursor. Floating layers MUST render as rounded cards with a drop shadow and MUST stack above every tiled pane and divider. Every pane MUST render a header with its label. The focused pane's header MUST show controls to split right, split down, float or dock, zoom or restore, and close, plus minimize on a floating pane; other panes MUST reveal them while the pointer is anywhere over the pane or on keyboard focus. While a pane is zoomed its header MUST show only restore and close. Zoom and float state MUST show as accented, pressed toggles. The float toggle MUST send `floatPane`, and on a floating pane it MUST dock the pane back with `floating: false`. While a pane is the only pane in its window's tiled layer, the float toggle MUST be disabled with `aria-disabled` and a tooltip that gives the reason, and MUST NOT send `floatPane`, so the tiled layer never empties; docking a floating pane MUST stay available. Close MUST ask through the host's confirmation first, then send `closePane`, or `closeWindow` when the pane is the window's last. Dragging a floating pane's header MUST move the layer locally and, on release, send `moveLayer` with window-fraction bounds clamped inside the window; the layer MUST then follow the provider's next view. When its window has more than one pane, a pane's title chip MUST act as a move handle: hovering MUST highlight it and show a move icon, dragging MUST highlight the nearest edge of the pane under the pointer with the Lapis workspace drop overlay, and releasing over an edge MUST send `movePane` with that pane as target, `row` for left or right and `column` for top or bottom. |
| LPT-032 | A `terminal-mux` window MUST show a header above its panes. A session menu MUST show the session name, MUST list `listSessions` results, MUST attach the chosen session, and MUST offer a new session that asks for an optional name and sends it as `createSession` `label`. The header MUST show one tab per provider window in provider order, inside a rounded track whose tabs share a preferred width and shrink evenly as windows are added, select this leaf's window, show the chosen window in the originating leaf or reveal its separate leaf when configured, and offer a new-window action that sends `newWindow`. The leaf title MUST include the session name and, for multiple windows in a self-contained view, the selected window label; an unnamed session MUST fall back to the window label. When the client provides `renameSession`, the session menu MUST offer to rename the session inline and send the trimmed name; when it provides `renameWindow`, double-clicking a tab or pressing F2 on it MUST rename that window inline, committing on Enter or blur and discarding on Escape. An unchanged name MUST NOT be sent, and an empty name asks the provider to restore its default. Clients without these optional methods MUST hide the rename affordances. |
| LPT-033 | The terminal holding keyboard focus MUST use the configured block, bar or underline cursor with optional blink (default blinking block), and a mux pane only while it is also the provider's focused pane; every other terminal MUST hide the drawn cursor and show a steady dotted cell outline. Panes other than the provider's focused pane MUST recede, header included, behind a light grey tint. A plain terminal MUST use the same horizontal tab bar, active pill and single-pane card as Rex, with a 4 px gap below the top tabs. A new inner tab MUST stay within its initiating leaf unless the user enables separate workspace tabs. |
| LPT-034 | When a terminal's output begins with a login shell's `Last login:` line, the Ghostty renderer MUST draw that one line faint (SGR 2 to SGR 22) so it reads as muted. It MUST pass any other leading output, and everything after that first line, through unchanged. |
| LPT-035 | Terminal surfaces, plain and Rex, MUST default to grayscale font smoothing (`-webkit-font-smoothing: antialiased`, `-moz-osx-font-smoothing: grayscale`) so canvas glyphs keep native stroke weight. Rex pane titles MUST use regular weight. |
| LPT-036 | A mux client MAY report its own Rex as `location` (`local` or `forwarded`) and `rexHostId`, and MAY offer `hosts`, an optional `TerminalMuxHosts` capability to list, add, update, probe, trust, connect and remove Rex hosts reached over SSH, plus a stable `client(hostId)` per host. When `mux` exists, the plugin MUST register a declarative "Rex hosts" settings section whose source reads from the client and is never persisted to the settings file. Its first field MUST describe the host's own Rex as read-only status: on this machine, through an SSH forward, or not configured, and a second field MUST offer its full Rex host ID as a copy button. When `hosts` exists, an object table MUST list each added host with an editable name and `user@host[:port]` address, its public key to copy, and a short status, with row actions to save, verify the host key, connect and remove. Saving a new row MUST generate a key unless a private key was pasted into the section's full-width key field, which MUST be sent once with that row and cleared. Verifying MUST probe the host and confirm its fingerprint before trusting it and connecting, and removing a saved host MUST ask first. Problems MUST show fixed text for each code, and the UI MUST NOT display a private key, a path from an error, or remote output. Clients without `hosts` MUST hide host management. |
| LPT-037 | Each added host MUST mirror through its own client, store and leaves. `rex-attach-session` MUST list sessions from the host's own Rex and every trusted added host that answers, labelled by host, and `rex-new-session` MUST ask for the target when more than one is available. A `terminal-mux` leaf MUST address the client its `hostId` names, and MUST close as gone when that host no longer exists. Layout, pane and close commands MUST act on the active leaf's client. A session created on an added host MUST NOT send a working directory. |

Native hosted consumers inject the public `TerminalSessionClient` through the
existing `TerminalPlugin` constructor. The plugin keeps Ghostty, views and
settings; authenticated transport, admitted cwd policy and PTY process lifetime
remain host-owned. Peer ranges retain the qualified API 0.2/0.4/0.6 and Design
Core 0.12/0.13 contracts while admitting the published API 0.10/0.11/0.12 and
Design Core 0.14/0.15/0.16 host cohorts: Lapis Desktop (API 0.10, Design Core
0.14) and Lapis Server (API 0.12, Design Core 0.16). Release validation builds
against API 0.12.0, UI 0.2.11 and Design Core 0.16.0 before the exact tagged
package is published to npm with provenance; each host proves its own cohort in
its consumer acceptance. A cohort is admitted only once a host consumes it, so
Design Core 0.17 stays outside the range until a consumer validates it.

## Leaf-owned creation

A Terminal leaf retains one pending PTY creation across renderer remounts and same-plugin View replacements. A replacement claims the session before the previous View retires; empty layout state does not replace that owned session. Closing the leaf or replacing Terminal with another view retires a late creation. Panel mounting continues to fit the actual renderer size before attachment.

The panel reports busy until a fitted session is bound, and retains bounded input typed during creation rather than silently dropping it.

Default seeding opens the bottom panel without activating its command host. A late Ghostty mount preserves focus held by another control, including a command palette or editor. Explicit terminal commands still reveal their leaf.

A layout-ready seed belongs to one plugin activation; disable fences old callbacks and drains pending seed work before retry or host cleanup.

View unload retires its PTY unless a same-plugin replacement on the same leaf
claims ownership. Renderer-only remounts continue to reuse that PTY.

Package source and issues are hosted at `lapismd/lapis-plugin-terminal`.
Repository creation and source merging do not publish the npm package.

The fourth `TerminalPlugin` constructor argument is `TerminalAppearanceOptions`.
Server may select a bundled font without changing other hosts' defaults or shell
selection. Development acceptance resolves published API and Design Core exports
from npm, including the supported Core 0.12/0.13 cohort.

Live theme changes update both Ghostty's VT default colours and canvas renderer,
so empty/default cells continue matching the owning workspace background.
Changing brand or colour mode must retain input, scrollback and the same session.

If renderer startup is cancelled while host creation is pending, the panel must
stop that newly created session instead of leaving an unbound PTY. Hiding the
bottom panel retains its terminal sessions and numbered tabs.

Layout snapshots omit an unbound session ID so richer bound live state survives projection.

## Maintained renderer patch

While upstream PR #232 awaits release, Terminal maintains the explicitly
user-authorized Ghostty Web 0.4.0 pnpm patch and its reviewable source backport.
Ordinary frozen installs apply it. Packaging bundles the verified JavaScript,
matching embedded and fallback WASM, types, licence and provenance so consumers
need no patch or installation hook. Ghostty is a pinned build dependency, not a
runtime dependency. Hash drift fails packaging. Regeneration/removal instructions
live in patches/ghostty-web-0.4.0/README.md; existing browser regressions remain gates.

Release 0.1.1 carries the reviewed host font configuration, terminal controls and
self-contained patched Ghostty runtime. npm, runtime and manifest versions must
match; the native Server shell profile remains outside this release.

Dependency maintenance now has source-owned Changesets version preparation. It
keeps the runtime ID, peer promises and Ghostty patch unchanged, and synchronizes
all release version identities without publishing or dispatching a release.

Current source registry coordinates are independently guarded for every first-party dependency. Candidate qualification and publication remain separate.

<!-- dependency-intake:framework-registry:start -->

Dependency versions and integrity are verified from manifests and lockfiles.
Routine version updates do not require changes to this specification contract.

<!-- dependency-intake:framework-registry:end -->

Release 0.2.0 adds the provider-neutral multiplexer view (`terminal-mux`) and the
optional `TerminalMuxClient` host contract. npm, runtime and manifest versions
must match; hosts without a `mux` client keep the 0.1 shell behaviour.

Release 0.3.0 adds the Rex window header and searchable session picker, card
panes, idle cursors and main-area Rex placement by default (LPT-030 to LPT-033),
rounds the overlay scrollbar (LPT-015), and stops startup settings writes the
host already holds. npm, runtime and manifest versions must match.

Release 0.4.0 adds optional `renameSession` and `renameWindow` to the mux
client contract with inline session and tab renaming (LPT-032), keeps dimmed
mux panes on the idle cursor (LPT-033), and restyles the window tab strip.
npm, runtime and manifest versions must match.

Release 0.5.0 insets the Terminal panel's first row (LPT-033), draws a login
shell's leading `Last login:` line faint (LPT-034), and renders terminal text
with grayscale font smoothing and regular-weight Rex pane titles (LPT-035).
npm, runtime and manifest versions must match.

Release 0.6.0 streams mux panes that run on another host when the provider
gives them a `streamId` (LPT-029), and adds the Rex hosts settings section and
per-host mirroring for a mux client that offers `hosts` (LPT-036, LPT-037).
npm, runtime and manifest versions must match.

Release 0.6.1 draws a pane another client sizes at the grid that client imposes
(LPT-027) and makes claim-on-focus the default Rex pane control (LPT-030).
Release 0.6.2 disables the float toggle on a window's only tiled pane (LPT-031).
Release 0.7.0 adds application icons and live program status (LPT-038 to
LPT-041).
Release 0.8.0 adds `TerminalMuxPlugin` and the command transport mux client
(LPT-042 to LPT-044).
Release 0.9.0 adds host launch control, reconnect and the command terminal
client (LPT-045 to LPT-048) and widens the host peer cohorts.
A restored leaf waits for Start because start requests are transient (LPT-045).
npm, runtime and manifest versions must match.

Compatible providers support palette tab reordering and transfers between sessions on one host (LPT-044).
