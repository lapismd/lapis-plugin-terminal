export const TERMINAL_MUX_VIEW_TYPE = "terminal-mux";

export type TerminalMuxViewState = {
  provider: string;
  sessionId: string;
  windowId: string;
  /** The added Rex host the session runs on; absent for the host's own Rex (LPT-037). */
  hostId?: string;
};

export function parseTerminalMuxViewState(
  state: Record<string, unknown>,
): TerminalMuxViewState | null {
  const { provider, sessionId, windowId, hostId } = state;
  if (
    typeof provider !== "string" || !provider ||
    typeof sessionId !== "string" || !sessionId ||
    typeof windowId !== "string" || !windowId ||
    (hostId !== undefined && (typeof hostId !== "string" || !hostId))
  ) {
    return null;
  }
  return hostId ? { provider, sessionId, windowId, hostId } : { provider, sessionId, windowId };
}
