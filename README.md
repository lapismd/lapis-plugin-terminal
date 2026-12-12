# Lapis Terminal and Rex

[![CI](https://github.com/lapismd/lapis-plugin-terminal/actions/workflows/ci.yml/badge.svg)](https://github.com/lapismd/lapis-plugin-terminal/actions/workflows/ci.yml)
[![Storybook Pages](https://github.com/lapismd/lapis-plugin-terminal/actions/workflows/publish-storybook-pages.yml/badge.svg)](https://github.com/lapismd/lapis-plugin-terminal/actions/workflows/publish-storybook-pages.yml)
[![npm](https://img.shields.io/npm/v/@lapis-notes/lapis-plugin-terminal)](https://www.npmjs.com/package/@lapis-notes/lapis-plugin-terminal)
[![Storybook](https://img.shields.io/badge/storybook-live-ff4785?logo=storybook&logoColor=white)](https://lapismd.github.io/lapis-plugin-terminal/)

First-party Lapis plugin for interactive shell sessions and Rex sessions,
windows and panes. Terminal opens in the workspace bottom panel. Rex can
open in the main workspace or bottom panel and connects to the multiplexer
provided by the host.

The package owns the terminal views, Ghostty WASM rendering, command palette,
appearance settings and deterministic Storybook fixtures. The host owns process
execution, session access, persistence and plugin loading.

[Open Storybook](https://lapismd.github.io/lapis-plugin-terminal/) ·
[Read the specification](https://lapismd.github.io/lapis-plugin-terminal/spec/) ·
[Browse verification evidence](https://lapismd.github.io/lapis-plugin-terminal/spec/verification.html)

## Install and host integration

    pnpm add @lapis-notes/lapis-plugin-terminal

Hosts register the plugin through the public Lapis lifecycle. Choose one entry
point for the host's integration.

| Export            | Runtime ID | Views                     | Host integration                                             |
| ----------------- | ---------- | ------------------------- | ------------------------------------------------------------ |
| TerminalPlugin    | terminal   | terminal and terminal-mux | Plain terminals and Rex in one plugin                        |
| TerminalMuxPlugin | rex        | terminal-mux              | Rex for hosts that already provide their own Terminal plugin |

Registering both classes would give the same multiplexer view two owners.
Select the class that matches the host.

A host using the combined plugin can register it alongside its other core plugins.

    import { TerminalPlugin } from "@lapis-notes/lapis-plugin-terminal";

    app.plugins.registerCorePlugins([
      {
        plugin: TerminalPlugin,
        required: false,
        enabledByDefault: true,
        distribution: "first-party-external",
      },
    ]);

The host supplies an explicitly owned App and compatible published API, Design
Core and Svelte peers. The authoritative supported ranges are in
[package.json](./package.json). The session-client constructor argument supports
host adapters and the exported fake client used by the catalog.

The default client discovers the host's public terminal-runtime service. The
command client, createCommandTerminalClient, integrates with the host's
native terminal commands. Rex clients implement the exported TerminalMuxClient
contract. Provider capabilities determine which session and pane operations are
available. Hosts retain control of shell selection, starting directories and
access to remote sessions.

## Workspace features

| Surface         | Capabilities                                                                               |
| --------------- | ------------------------------------------------------------------------------------------ |
| Normal Terminal | Shell tabs, terminal input and output, selection, scrolling, resize and close confirmation |
| Rex             | Sessions, windows, tiled and floating panes, ownership and take-control behavior           |
| Command palette | Search actions, select tabs and sessions, change fonts and cursor styles, edit shortcuts   |
| Activity        | Program status and navigation, host filtering and grouping                                 |
| Toolbar         | Top, bottom, left and right placement with collapsible sidebars                            |
| Plugin settings | Shell defaults, Rex placement and control, terminal appearance and tab behavior            |
| Rex hosts       | Provider-backed remote host configuration and availability                                 |
| Agent skill     | Packaged lapis-rex guide contributed through Lapis skill management                        |

Tabs stay within their current workspace leaf by default. The default-off
“Open terminal tabs as Lapis tabs” setting enables separate workspace tabs.

### Keyboard shortcuts

The command palette opens with Command+Shift+P on macOS or Ctrl+Shift+P on other
platforms while the Terminal or Rex surface is active. Select a command and
press Command+Enter or Ctrl+Enter to edit its shortcuts.

Saved shortcuts appear as removable chips above the command row. The circled
plus starts recording. Subsequent key presses update the preview until the
checkmark confirms the shortcut or the X discards it. Confirming adds a binding
alongside existing shortcuts. Back returns to the command list. Shortcut changes
use the plugin command registry and persist through the host.

### Appearance and behavior

Terminal settings include font family, fallback, size, cursor style and blink,
smoothing, toolbar placement, Activity grouping and independent tab and pane
close confirmation. The pane header remains visible in short bottom panels.

| Runtime setting       | Default      | Purpose                                               |
| --------------------- | ------------ | ----------------------------------------------------- |
| shell                 | Host default | Shell executable for new Terminal sessions            |
| cwd                   | Host default | Starting directory for new Terminal sessions          |
| rexPlacement          | main         | Where attached Rex sessions open                      |
| rexFollowActiveWindow | false        | Follow the provider's active Rex window               |
| rexClaimMode          | focus        | Claim pane control on focus, or select manual control |

The standalone Rex plugin receives shell and directory defaults from its host
through TerminalMuxPluginOptions.sessionDefaults.

## Rendering and assets

Ghostty WASM, through the pinned ghostty-web dependency, renders the VT stream.
Output remains raw bytes until it reaches Ghostty. The plugin exports the
packaged WASM at @lapis-notes/lapis-plugin-terminal/ghostty-vt.wasm, and its
bundler resolves that asset for the host.

The maintained Ghostty patch and artifact verification are documented in the
[canonical specification](./spec/src/plugins/terminal.md). The public runtime
uses host session services through the API. Renderer and session lifecycle
acceptance also runs against the built package.

## Storybook and specification

[The live catalog](https://lapismd.github.io/lapis-plugin-terminal/) runs the
same Terminal and Rex surfaces with in-memory App and session services. Its
workspace, host and pane scenarios support interaction and accessibility checks
without starting a real shell.

The Specification section in the sidebar renders every canonical chapter as a
native Storybook Docs page, including requirement tables and an on-page contents
rail.
The rendered mdBook is also available directly at
[the specification site](https://lapismd.github.io/lapis-plugin-terminal/spec/).

For local development, use Node 24, the pinned pnpm version from package.json,
mdBook 0.5.4 and Chromium installed through Playwright.

    pnpm install --frozen-lockfile
    pnpm exec playwright install chromium
    pnpm storybook

The catalog uses the Docs, accessibility, Svelte CSF, themes and Vitest addons used by the Docs plugin catalog.

The catalog defaults to port 6047. Both the local catalog command and the static
build render the specification before starting Storybook.

    pnpm build-storybook
    pnpm check:pages

The build produces storybook-static, including the book under spec/. Pull
requests verify the complete artifact and run the interaction and accessibility
checks. Main requires the Verify source and package check and resolved review
conversations, including for administrators. After merge, the Pages workflow builds
and deploys Storybook and the specification together.

## Development and validation

| Command                         | Checks                                             |
| ------------------------------- | -------------------------------------------------- |
| pnpm spec:search "topic"        | Discover canonical requirements                    |
| pnpm exec spec-validator doctor | Check specification tooling                        |
| pnpm spec:check                 | Dependency intake, specification and App ownership |
| pnpm check                      | Automation, Svelte and TypeScript checks           |
| pnpm test                       | Unit and browser tests                             |
| pnpm test:storybook             | Catalog interaction and accessibility checks       |
| pnpm test:package               | Build and validate the packaged runtime            |
| pnpm build                      | Build public exports and assets                    |
| pnpm publint                    | Package export and publication checks              |
| pnpm build-storybook            | Build catalog and bundled specification            |
| pnpm check:pages                | Verify deployment entry points and specification   |

Changed visual stories retain visual-pending until review. Interaction,
accessibility and runtime qualification are tracked separately.

## Releases

User-visible changes carry a Changeset. The version-preparation workflow opens
a version PR when LAPIS_DEPENDENCY_VERSION_PR_ENABLED is true. The versioning
command synchronizes the npm package, runtime manifest, plugin source and
specification validator identity.

After the release PR passes and merges, successful main CI automatically tags
the unpublished stable version when no changesets remain. The dependency App
creates the tag so it starts the Publish npm package workflow. Separate jobs
qualify and pack the source, publish the verified archive through the protected
npm environment, verify registry installation and provenance, then create the
GitHub release. Registry verification can be retried independently when npm is
slow. Hosts adopt the released package through registry semver dependencies and
lockfile updates.

## Repository layout

| Path              | Contents                                        |
| ----------------- | ----------------------------------------------- |
| src/lib/interface | Shared Terminal and Rex workspace UI            |
| src/lib/mux       | Rex clients, state, commands and pane rendering |
| src/lib/renderers | Ghostty renderer and VT integration             |
| src/stories       | App-backed catalog fixtures and acceptance      |
| skills/lapis-rex  | Packaged Rex agent guide                        |
| spec/src          | Canonical requirements and verification         |
| scripts           | Package assets, validation and release tooling  |

## Further reading

- [Terminal requirements](./spec/src/plugins/terminal.md)
- [Host lifecycle](./spec/src/plugins/terminal-host-lifecycle.md)
- [Rex embedding](./spec/src/plugins/terminal-rex-embedding.md)
- [Application icons and program status](./spec/src/plugins/terminal-programs.md)
- [Specification governance](./spec/src/spec-governance.md)
- [Verification](./spec/src/verification.md)
- [Changelog](./CHANGELOG.md)
- [Contributor guidance](./AGENTS.md)

Licensed under AGPL-3.0-or-later.
