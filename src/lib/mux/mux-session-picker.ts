import { FuzzySuggestModal, type App } from "@lapis-notes/api";
import type { MuxSessionSummary } from "./mux-types";

export function describeMuxSession(session: MuxSessionSummary): string {
  const windows = `${session.windowCount} window${session.windowCount === 1 ? "" : "s"}`;
  return `${session.label || session.sessionId} (${windows})`;
}

/** Picker over `listSessions` for the attach command (LPT-022). */
export class MuxSessionPicker extends FuzzySuggestModal<MuxSessionSummary> {
  constructor(
    app: App,
    private readonly sessions: MuxSessionSummary[],
    private readonly onPick: (session: MuxSessionSummary) => void,
  ) {
    super(app);
    this.setPlaceholder("Attach to a Rex session…");
    this.emptyStateText = "No matching sessions";
  }

  getItems(): MuxSessionSummary[] {
    return this.sessions;
  }

  getItemText(session: MuxSessionSummary): string {
    return describeMuxSession(session);
  }

  onChooseItem(session: MuxSessionSummary): void {
    this.onPick(session);
  }
}
