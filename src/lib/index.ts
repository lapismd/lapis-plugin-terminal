export { TerminalPlugin, default } from "./terminal-plugin";
export type { TerminalAppearanceOptions } from "./renderers/ghostty-engine";
export { TerminalView } from "./terminal-view";
export { TERMINAL_PLUGIN_ID, TERMINAL_VIEW_TYPE } from "./terminal-view-type";
export { createHostTerminalSessionClient } from "./terminal-session-client";
export { createFakeTerminalSessionClient } from "./terminal-session-fake";
export type {
  TerminalSessionClient,
  TerminalSessionSummary,
} from "./terminal-session-fake";
export { default as TerminalPanel } from "./terminal-panel.svelte";
export { createPlainRenderer } from "./renderers/plain-renderer";
export type {
  TerminalRenderer,
  TerminalRendererFactory,
  TerminalRendererKind,
} from "./renderers/terminal-renderer";
export { parseTerminalPluginSettings } from "./terminal-settings";
export type { TerminalPluginSettings } from "./terminal-settings";
export {
  DEFAULT_TERMINAL_SETTINGS,
} from "./terminal-settings";
export type {
  TerminalMuxClaimSetting,
  TerminalMuxPlacement,
} from "./terminal-settings";
export type {
  MuxClaimMode,
  MuxCreateSessionOptions,
  MuxDirection,
  MuxHost,
  MuxHostKeyInput,
  MuxHostProbe,
  MuxHostProblem,
  MuxHostStatus,
  MuxHostTarget,
  MuxLayer,
  MuxLocation,
  MuxNode,
  MuxOwnership,
  MuxPane,
  MuxPaneKind,
  MuxPaneNode,
  MuxRect,
  MuxSessionSummary,
  MuxSessionView,
  MuxSplitNode,
  MuxSplitSide,
  MuxViewChangedEvent,
  MuxWindow,
  TerminalMuxClient,
  TerminalMuxHosts,
} from "./mux/mux-types";
export {
  createFakeMuxTerminalClient,
  FAKE_MUX_PROVIDER,
} from "./mux/fake-mux-client";
export type {
  FakeMuxControl,
  FakeMuxLayoutSpec,
  FakeMuxSessionSpec,
  FakeMuxTerminalClient,
  FakeMuxWindowSpec,
} from "./mux/fake-mux-client";
export { createFakeMuxHosts } from "./mux/fake-mux-hosts";
export type { FakeMuxHostSpec, FakeMuxHostsControl } from "./mux/fake-mux-hosts";
export { MuxSessionStore } from "./mux/mux-session-store.svelte";
export type { MuxRenderContext } from "./mux/mux-render-context";
export { MuxWindowView } from "./mux/mux-window-view";
export { MuxWorkspace } from "./mux/mux-workspace";
export {
  TERMINAL_MUX_VIEW_TYPE,
} from "./mux/mux-view-type";
export type { TerminalMuxViewState } from "./mux/mux-view-type";
export { default as TerminalMuxWindow } from "./mux/mux-window.svelte";
