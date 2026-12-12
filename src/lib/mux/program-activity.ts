import { windowPaneIds } from "./mux-layout";
import type {
  MuxBlockedKind,
  MuxPaneProgram,
  MuxStatusRecord,
  MuxWindow,
} from "./mux-types";

/**
 * Derived activity (LPT-040). `unknown` means no status was reported, which
 * is different from a program that says it is `idle`. Activity comes only
 * from the provider's status records, never from output frequency, and no
 * record expires by time.
 */
export type MuxActivityState = "unknown" | "idle" | "working" | "done" | "blocked" | "error";

export type MuxBlockedReason = MuxBlockedKind | "unspecified";

export type MuxActivity = {
  state: MuxActivityState;
  /** Set while blocked. */
  blockedReason?: MuxBlockedReason;
  progress?: number;
  /** Untrusted plain text from the program. */
  message?: string;
  /** Untrusted plain text from the program. */
  title?: string;
};

/** Highest first: what needs the user most decides an aggregate. */
const PRIORITY: Record<MuxActivityState, number> = {
  blocked: 5,
  error: 4,
  working: 3,
  done: 2,
  idle: 1,
  unknown: 0,
};

export function compareActivity(left: MuxActivityState, right: MuxActivityState): number {
  return PRIORITY[left] - PRIORITY[right];
}

function fromRecord(record: MuxStatusRecord): MuxActivity {
  return {
    state: record.state,
    blockedReason:
      record.state === "blocked" ? (record.kind ?? "unspecified") : undefined,
    progress: record.progress,
    message: record.message,
    title: record.title,
  };
}

/** One terminal: its most urgent record, the newest among equals. */
export function terminalActivity(program: MuxPaneProgram | null | undefined): MuxActivity {
  let best: MuxStatusRecord | null = null;
  for (const record of program?.statuses ?? []) {
    if (!best) {
      best = record;
      continue;
    }
    const order = compareActivity(record.state, best.state);
    if (order > 0 || (order === 0 && record.updatedAt > best.updatedAt)) best = record;
  }
  return best ? fromRecord(best) : { state: "unknown" };
}

export type MuxActivitySummary = {
  /** The most urgent terminal's activity. */
  activity: MuxActivity;
  /** Terminals waiting for the user. */
  attention: number;
  working: number;
  /** Terminals with any reported status. */
  reporting: number;
};

/** Aggregates terminals, keeping each terminal's own records intact. */
export function summarizeActivity(
  programs: Iterable<MuxPaneProgram | null | undefined>,
): MuxActivitySummary {
  let activity: MuxActivity = { state: "unknown" };
  let attention = 0;
  let working = 0;
  let reporting = 0;
  for (const program of programs) {
    const current = terminalActivity(program);
    if (current.state === "unknown") continue;
    reporting++;
    if (current.state === "blocked") attention++;
    if (current.state === "working") working++;
    if (compareActivity(current.state, activity.state) > 0) activity = current;
  }
  return { activity, attention, working, reporting };
}

/** Every pane of a window, floating layers included. */
export function windowActivity(
  window: MuxWindow,
  program: (paneId: string) => MuxPaneProgram | null | undefined,
): MuxActivitySummary {
  return summarizeActivity(windowPaneIds(window).map(program));
}

const STATE_TEXT: Record<MuxActivityState, string> = {
  unknown: "No status",
  idle: "Idle",
  working: "Working",
  done: "Done",
  blocked: "Needs attention",
  error: "Failed",
};

const REASON_TEXT: Record<MuxBlockedReason, string> = {
  permission: "Waiting for permission",
  question: "Waiting for an answer",
  auth: "Waiting for sign-in",
  unspecified: "Waiting for input",
};

/** Plain-text description for labels and tooltips. */
export function describeActivity(activity: MuxActivity): string {
  const parts = [
    activity.state === "blocked"
      ? REASON_TEXT[activity.blockedReason ?? "unspecified"]
      : STATE_TEXT[activity.state],
  ];
  if (activity.progress !== undefined) parts.push(`${activity.progress}%`);
  return parts.join(", ");
}

/** Short counts for a session row, such as "1 needs attention, 2 working". */
export function describeSummary(summary: MuxActivitySummary): string | null {
  const parts: string[] = [];
  if (summary.attention) parts.push(`${summary.attention} need${summary.attention === 1 ? "s" : ""} attention`);
  if (summary.working) parts.push(`${summary.working} working`);
  if (!parts.length && summary.activity.state === "error") parts.push("failed");
  if (!parts.length && summary.activity.state === "done") parts.push("done");
  return parts.length ? parts.join(", ") : null;
}

/** The newer of two programs by provider version. */
export function newerProgram(
  left: MuxPaneProgram | null | undefined,
  right: MuxPaneProgram | null | undefined,
): MuxPaneProgram | null {
  if (!left) return right ?? null;
  if (!right) return left;
  return right.version > left.version ? right : left;
}
