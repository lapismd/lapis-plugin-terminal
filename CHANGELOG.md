# @lapis-notes/lapis-plugin-terminal

## 0.2.0

### Minor Changes

- a0104d6: Add a provider-neutral terminal multiplexer view. Hosts that pass a `mux` client (`TerminalMuxClient`) on their `TerminalSessionClient` can attach multiplexer sessions such as Rex: each window opens as a `terminal-mux` leaf that renders split layouts, zoom, floating and minimized layers, ownership letterboxing and remote or unsupported placeholders, and sends every layout action back to the provider.
