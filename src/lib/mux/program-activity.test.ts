import { describe, expect, it } from "vitest";
import {
  describeActivity,
  describeSummary,
  newerProgram,
  summarizeActivity,
  terminalActivity,
} from "./program-activity";
import type { MuxPaneProgram, MuxStatusRecord } from "./mux-types";

function record(partial: Partial<MuxStatusRecord>): MuxStatusRecord {
  return { id: "", state: "working", updatedAt: "2026-12-12T00:00:00Z", ...partial };
}
const withStatuses = (...statuses: MuxStatusRecord[]): MuxPaneProgram => ({ version: 1, statuses });

describe("program activity (LPT-040)", () => {
  it("is unknown without status and idle only when reported", () => {
    expect(terminalActivity(null).state).toBe("unknown");
    expect(terminalActivity({ version: 1, foreground: { name: "claude" } }).state).toBe("unknown");
    expect(terminalActivity(withStatuses(record({ state: "idle" }))).state).toBe("idle");
  });

  it("follows working, blocked, done and error transitions", () => {
    for (const state of ["working", "blocked", "done", "error"] as const) {
      expect(terminalActivity(withStatuses(record({ state }))).state).toBe(state);
    }
  });

  it("tells permission from question and keeps progress and message", () => {
    const permission = terminalActivity(withStatuses(record({ state: "blocked", kind: "permission", progress: 40, message: "Allow Bash(ls)?" })));
    expect(permission).toMatchObject({ blockedReason: "permission", progress: 40, message: "Allow Bash(ls)?" });
    expect(describeActivity(permission)).toBe("Waiting for permission, 40%");
    const question = terminalActivity(withStatuses(record({ state: "blocked", kind: "question" })));
    expect(question.blockedReason).toBe("question");
    expect(describeActivity(question)).toBe("Waiting for an answer");
    expect(terminalActivity(withStatuses(record({ state: "blocked" }))).blockedReason).toBe("unspecified");
  });

  it("takes the most urgent record, then the newest", () => {
    const nested = withStatuses(
      record({ id: "", state: "idle" }),
      record({ id: "build", state: "working", message: "older", updatedAt: "2026-12-12T00:00:01Z" }),
      record({ id: "build/test", state: "working", message: "newer", updatedAt: "2026-12-12T00:00:02Z" }),
    );
    expect(terminalActivity(nested)).toMatchObject({ state: "working", message: "newer" });
    nested.statuses!.push(record({ id: "deploy", state: "blocked", kind: "auth" }));
    expect(terminalActivity(nested).blockedReason).toBe("auth");
  });

  it("aggregates blocked > error > working > done > idle > unknown with counts", () => {
    const programs = [
      withStatuses(record({ state: "done" })),
      withStatuses(record({ state: "working" })),
      withStatuses(record({ state: "working" })),
      null,
      withStatuses(record({ state: "error" })),
    ];
    const summary = summarizeActivity(programs);
    expect(summary).toMatchObject({ attention: 0, working: 2, reporting: 4 });
    expect(summary.activity.state).toBe("error");
    expect(describeSummary(summary)).toBe("2 working");
    const blocked = summarizeActivity([...programs, withStatuses(record({ state: "blocked" }))]);
    expect(blocked.activity.state).toBe("blocked");
    expect(describeSummary(blocked)).toBe("1 needs attention, 2 working");
    expect(describeSummary(summarizeActivity([]))).toBeNull();
    expect(describeSummary(summarizeActivity([withStatuses(record({ state: "done" }))]))).toBe("done");
  });

  it("keeps the program with the higher version", () => {
    const older = { version: 3 };
    const newer = { version: 5 };
    expect(newerProgram(older, newer)).toBe(newer);
    expect(newerProgram(newer, older)).toBe(newer);
    expect(newerProgram(null, older)).toBe(older);
  });
});
