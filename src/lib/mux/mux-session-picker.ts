import { FuzzySuggestModal, type App } from "@lapis-notes/api";
import type { MuxSessionChoice, MuxTarget } from "./mux-hosts";
import type { MuxSessionSummary } from "./mux-types";
import { describeSummary, summarizeActivity } from "./program-activity";

export function describeMuxSession(session: MuxSessionSummary, host?: string): string {
  const windows = `${session.windowCount} window${session.windowCount === 1 ? "" : "s"}`;
  const status = describeSummary(summarizeActivity(Object.values(session.programs ?? {})));
  const name = `${session.label || session.sessionId} (${status ? `${windows}, ${status}` : windows})`;
  return host ? `${host} · ${name}` : name;
}

/** Picker over every target's `listSessions` for the attach command (LPT-022, LPT-037). */
export class MuxSessionPicker extends FuzzySuggestModal<MuxSessionChoice> {
  readonly #labelled: boolean;

  constructor(
    app: App,
    private readonly choices: MuxSessionChoice[],
    private readonly onPick: (choice: MuxSessionChoice) => void,
  ) {
    super(app);
    this.#labelled = new Set(choices.map((choice) => choice.target.hostId)).size > 1;
    this.setPlaceholder("Attach to a Rex session…");
    this.emptyStateText = "No matching sessions";
  }

  getItems(): MuxSessionChoice[] {
    return this.choices;
  }

  getItemText(choice: MuxSessionChoice): string {
    return describeMuxSession(choice.session, this.#labelled ? choice.target.label : undefined);
  }

  onChooseItem(choice: MuxSessionChoice): void {
    this.onPick(choice);
  }
}

/** Asks where a new session runs when several Rex targets exist (LPT-037). */
export class MuxTargetPicker extends FuzzySuggestModal<MuxTarget> {
  constructor(
    app: App,
    private readonly targets: MuxTarget[],
    private readonly onPick: (target: MuxTarget) => void,
  ) {
    super(app);
    this.setPlaceholder("Create the Rex session on…");
    this.emptyStateText = "No matching Rex hosts";
  }

  getItems(): MuxTarget[] {
    return this.targets;
  }

  getItemText(target: MuxTarget): string {
    return target.label;
  }

  onChooseItem(target: MuxTarget): void {
    this.onPick(target);
  }
}
