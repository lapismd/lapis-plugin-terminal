import type { TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalSessionClient } from "../terminal-session-fake";
import type { TerminalMuxClaimSetting } from "../terminal-settings";
import type { MuxSessionStore } from "./mux-session-store.svelte";

/** What the mux window renderers need; the plugin and stories provide it. */
export type MuxRenderContext = {
  store: MuxSessionStore;
  sessions: TerminalSessionClient;
  createRenderer: () => Promise<TerminalRenderer>;
  claimMode: () => TerminalMuxClaimSetting;
};

export const MUX_UNAVAILABLE_REASON =
  "No terminal multiplexer is connected. Enable a multiplexer provider on the terminal host, then reopen this window.";
