import { describe, expect, it } from "vitest";
import { createFakeMuxTerminalClient } from "./fake-mux-client";
import { MuxSessionStore } from "./mux-session-store.svelte";
import type { MuxSessionView, MuxSplitNode } from "./mux-types";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
  const fake = createFakeMuxTerminalClient();
  fake.control.seedSession({
    sessionId: "s",
    label: "work",
    windows: [{ label: "main", layout: { direction: "row", before: "a", after: "b" } }],
  });
  const store = new MuxSessionStore(fake.mux);
  return { ...fake, store };
}

const rootSplit = (view: MuxSessionView | null) =>
  view!.windows[0]!.layers[0]!.root as MuxSplitNode;

describe("mux session store (LPT-025)", () => {
  it("attaches once and refetches on a newer revision event", async () => {
    const { store, control } = setup();
    await Promise.all([store.ensureAttached("s"), store.ensureAttached("s")]);
    expect(control.calls.filter((call) => call.method === "attach")).toHaveLength(1);
    control.mutate("s", (view) => {
      view.windows[0]!.label = "renamed";
    });
    await flush();
    expect(store.view("s")?.revision).toBe(2);
    expect(store.view("s")?.windows[0]?.label).toBe("renamed");
  });

  it("ignores stale or replayed revision events", async () => {
    const { store, control } = setup();
    await store.ensureAttached("s");
    const before = control.calls.length;
    control.emitRevision("s", 1);
    control.emitRevision("s", 0);
    await flush();
    expect(control.calls.length).toBe(before);
  });

  it("never replaces a view with an older revision", async () => {
    const { mux, control } = setup();
    let served: MuxSessionView | null = null;
    const store = new MuxSessionStore({
      ...mux,
      view: async (sessionId) => served ?? mux.view(sessionId),
    });
    await store.ensureAttached("s");
    const old = control.snapshot("s");
    control.mutate("s", () => {});
    await flush();
    expect(store.view("s")?.revision).toBe(2);
    served = old;
    control.emitRevision("s", 5);
    await flush();
    expect(store.view("s")?.revision).toBe(2);
    await store.resync("s");
    expect(store.view("s")?.revision).toBe(2);
  });

  it("keeps a divider ratio optimistic until the provider confirms", async () => {
    const { store, control } = setup();
    const view = await store.ensureAttached("s");
    const split = rootSplit(view);
    store.previewRatio("s", split, 0.3);
    expect(store.ratioFor("s", split)).toBe(0.3);
    expect(control.calls.some((call) => call.method === "resizeSplit")).toBe(false);
    const release = control.hold("resizeSplit");
    const committing = store.commitRatio("s", split, 0.25);
    expect(store.ratioFor("s", split)).toBe(0.25);
    release();
    await committing;
    await flush();
    expect(control.calls.find((call) => call.method === "resizeSplit")?.request).toMatchObject({
      sessionId: "s",
      direction: "row",
      ratio: 0.25,
    });
    const confirmed = rootSplit(store.view("s"));
    expect(confirmed.ratio).toBe(0.25);
    // The optimistic value is gone; another client's ratio now wins.
    control.mutate("s", (current) => {
      (current.windows[0]!.layers[0]!.root as MuxSplitNode).ratio = 0.7;
    });
    await flush();
    expect(store.ratioFor("s", rootSplit(store.view("s")))).toBe(0.7);
  });

  it("rolls back a rejected ratio and resyncs", async () => {
    const { store, control } = setup();
    const view = await store.ensureAttached("s");
    const split = rootSplit(view);
    control.failNext("resizeSplit", "split is gone");
    await store.commitRatio("s", split, 0.2);
    expect(store.ratioFor("s", split)).toBe(0.5);
    expect(control.calls[control.calls.length - 1]?.method).toBe("view");
  });

  it("drops a closed session and emits a null view", async () => {
    const { store, control } = setup();
    await store.ensureAttached("s");
    const changes: Array<MuxSessionView | null> = [];
    store.onChange((change) => changes.push(change.view));
    control.closeSession("s");
    expect(changes).toEqual([null]);
    expect(store.view("s")).toBeNull();
    expect(store.isAttached("s")).toBe(false);
  });
});

describe("mux session store programs (LPT-038)", () => {
  const working = {
    foreground: { name: "claude" },
    processKnown: true,
    statuses: [{ id: "", state: "working" as const, updatedAt: "t1" }],
  };

  it("applies program events without refetching the view or replacing it", async () => {
    const { store, control } = setup();
    await store.ensureAttached("s");
    const view = store.view("s");
    const paneId = control.paneIdByLabel("s", "a");
    const calls = control.calls.length;
    control.setProgram("s", paneId, working);
    await flush();
    expect(store.program("s", paneId)?.statuses?.[0]?.state).toBe("working");
    expect(store.view("s")).toBe(view);
    expect(control.calls.length).toBe(calls);
    // Panes keep independent identities.
    const other = control.paneIdByLabel("s", "b");
    expect(store.program("s", other)).toBeNull();
  });

  it("keeps the newest program when a late view or event carries an older one", async () => {
    const { store, control } = setup();
    await store.ensureAttached("s");
    const paneId = control.paneIdByLabel("s", "a");
    const newer = control.setProgram("s", paneId, { ...working, version: 10 })!;
    await flush();
    control.emitProgram("s", paneId, { ...working, version: 9, statuses: [] });
    await flush();
    expect(store.program("s", paneId)?.version).toBe(10);
    // A refetched view with an older program copy does not win either.
    control.mutate("s", (view) => {
      view.panes[paneId]!.program = { ...newer, version: 8, statuses: [] };
    });
    await flush();
    expect(store.program("s", paneId)?.statuses).toHaveLength(1);
  });

  it("hydrates programs from the attached view and forgets them on disown", async () => {
    const { store, control } = setup();
    const paneId = control.paneIdByLabel("s", "a");
    control.setProgram("s", paneId, working);
    await store.ensureAttached("s");
    expect(store.program("s", paneId)?.foreground?.name).toBe("claude");
    control.setProgram("s", paneId, null);
    await flush();
    // A removal clears the event copy; the attached view still has its own.
    store.disown("s");
    expect(store.program("s", paneId)).toBeNull();
  });

  it("ignores program events for sessions it does not hold", async () => {
    const { store, control } = setup();
    const paneId = control.paneIdByLabel("s", "a");
    control.setProgram("s", paneId, working);
    await flush();
    expect(store.programs["s"]).toBeUndefined();
  });
});
