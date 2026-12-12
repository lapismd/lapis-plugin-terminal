import type { TerminalSessionClient } from "./terminal-session-fake";
import type { TerminalSessionOwner } from "./terminal-session-owner";

/**
 * Re-follow a restored session: `attach` when the client offers it (LPT-046),
 * otherwise the `resize` probe (LPT-017). A rejection counts as gone.
 */
export async function reconnectSession(
  sessions: TerminalSessionClient,
  sessionId: string,
  size: { cols: number; rows: number },
): Promise<boolean> {
  try {
    if (sessions.attach) return await sessions.attach(sessionId);
    await sessions.resize(sessionId, size.cols, size.rows);
    return true;
  } catch {
    return false;
  }
}

/** Whether a view without a live session must wait for Start (LPT-045). */
export function waitsForStart(
  sessions: TerminalSessionClient,
  owner: TerminalSessionOwner | undefined,
): boolean {
  return sessions.launch === "explicit" && !(owner?.startRequested ?? false);
}
