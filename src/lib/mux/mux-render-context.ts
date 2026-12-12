import type { TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalSessionClient } from "../terminal-session-fake";
import type { TerminalMuxClaimSetting } from "../terminal-settings";
import type { MuxSessionStore } from "./mux-session-store.svelte";

/** A destructive-action confirmation shown in the pane's document. */
export type MuxConfirmRequest = {
  document: Document;
  title: string;
  description: string;
  confirmLabel: string;
};

/** What the mux window renderers need; the plugin and stories provide it. */
export type MuxRenderContext = {
  store: MuxSessionStore;
  sessions: TerminalSessionClient;
  createRenderer: () => Promise<TerminalRenderer>;
  claimMode: () => TerminalMuxClaimSetting;
  /** When supplied, use an inline second activation to confirm a pane-header close. */
  confirmPaneClose?: () => boolean;
  /** Ask before closing a pane or window; without it, closing proceeds. */
  confirm?: (request: MuxConfirmRequest) => Promise<boolean>;
  /** Attach another provider session and open its windows (LPT-032). */
  attachSession?: (sessionId: string) => Promise<void>;
  /** Create a named session and attach it (LPT-032). */
  createSession?: (label?: string) => Promise<void>;
  /** Show the leaf for a window, opening one if none exists (LPT-032). */
  revealWindow?: (sessionId: string, windowId: string) => Promise<void>;
};

export const MUX_UNAVAILABLE_REASON =
  "No terminal multiplexer is connected. Enable a multiplexer provider on the terminal host, then reopen this window.";
