import { describe, expect, it } from "vitest";
import { createFakeMuxTerminalClient } from "./fake-mux-client";
import { paneIds } from "./mux-layout";
import type { MuxSplitNode } from "./mux-types";

function seeded() {
  const fake = createFakeMuxTerminalClient();
  const view = fake.control.seedSession({
    sessionId: "s",
    label: "work",
    windows: [
      { label: "editor", layout: { direction: "row", before: "left", after: "right" } },
      { label: "logs", layout: "tail" },
    ],
  });
  return { ...fake, view };
}

describe("fake mux client (LPT-020)", () => {
  it("lists, attaches, and reports provider-order windows", async () => {
    const { mux, view } = seeded();
    expect(await mux.listSessions()).toEqual([
      { sessionId: "s", label: "work", windowCount: 2 },
    ]);
    const attached = await mux.attach("s");
    expect(attached.windows.map((window) => window.label)).toEqual(["editor", "logs"]);
    expect(attached.activeWindowId).toBe(view.windows[0]!.windowId);
    expect(Object.values(attached.panes).every((pane) => pane.streamId)).toBe(true);
  });

  it("applies commands and bumps the revision with an event", async () => {
    const { mux, control } = seeded();
    const events: number[] = [];
    mux.onViewChanged((event) => events.push(event.revision));
    const left = control.paneIdByLabel("s", "left");
    const { paneId } = await mux.split({
      sessionId: "s",
      anchorPaneId: left,
      direction: "column",
      side: "after",
    });
    const after = control.snapshot("s");
    expect(after.revision).toBe(2);
    expect(events).toEqual([2]);
    expect(paneIds(after.windows[0]!.layers[0]!.root)).toEqual([
      left,
      paneId,
      control.paneIdByLabel("s", "right"),
    ]);
    await mux.resizeSplit({
      sessionId: "s",
      direction: "row",
      beforePaneId: left,
      afterPaneId: control.paneIdByLabel("s", "right"),
      ratio: 0.3,
    });
    const root = control.snapshot("s").windows[0]!.layers[0]!.root as MuxSplitNode;
    expect(root.ratio).toBe(0.3);
    await mux.closePane({ sessionId: "s", paneId });
    await mux.zoomPane({ sessionId: "s", paneId: left, zoomed: true });
    expect(control.snapshot("s").windows[0]!.zoomedPaneId).toBe(left);
  });

  it("drops a pane on exit and a window with its last pane", async () => {
    const { client, control } = seeded();
    const exits: string[] = [];
    client.onExit((streamId) => exits.push(streamId));
    const tail = control.paneIdByLabel("s", "tail");
    const stream = control.snapshot("s").panes[tail]!.streamId!;
    control.exitPane("s", tail);
    expect(exits).toEqual([stream]);
    expect(control.snapshot("s").windows.map((window) => window.label)).toEqual(["editor"]);
    await expect(client.write(stream, "x")).rejects.toThrow(/unavailable/);
  });

  it("replays a pane screen on openStream and echoes writes", async () => {
    const { client, mux, control } = seeded();
    const left = control.paneIdByLabel("s", "left");
    const stream = control.snapshot("s").panes[left]!.streamId!;
    const output: string[] = [];
    client.onOutput((id, bytes) => {
      if (id === stream) output.push(new TextDecoder().decode(bytes));
    });
    await mux.openStream!({ sessionId: "s", paneId: left });
    await client.write(stream, "ls");
    expect(output).toEqual(["left\r\n$ ", "ls"]);
  });
});
