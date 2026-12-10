export const TERMINAL_MUX_VIEW_TYPE = "terminal-mux";

export type TerminalMuxViewState = {
  provider: string;
  sessionId: string;
  windowId: string;
};

export function parseTerminalMuxViewState(
  state: Record<string, unknown>,
): TerminalMuxViewState | null {
  const { provider, sessionId, windowId } = state;
  if (
    typeof provider !== "string" || !provider ||
    typeof sessionId !== "string" || !sessionId ||
    typeof windowId !== "string" || !windowId
  ) {
    return null;
  }
  return { provider, sessionId, windowId };
}
