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

  it("streams remote terminals unless they cannot attach (LPT-029)", () => {
    const fake = createFakeMuxTerminalClient();
    const view = fake.control.seedSession({
      sessionId: "r",
      label: "fleet",
      windows: [
        {
          label: "hosts",
          layout: {
            direction: "row",
            before: { label: "build-box", remote: true },
            after: { label: "gpu-box", remote: true, attachable: false },
          },
        },
      ],
    });
    const byLabel = Object.fromEntries(Object.values(view.panes).map((pane) => [pane.label, pane]));
    expect(byLabel["build-box"]).toMatchObject({ remote: true, kind: "terminal" });
    expect(byLabel["build-box"]!.streamId).toBeTruthy();
    expect(byLabel["gpu-box"]).toMatchObject({ remote: true, streamId: null });
  });

  it("renames sessions and windows, restoring defaults on empty (LPT-032)", async () => {
    const { mux, control, view } = seeded();
    const windowId = view.windows[1]!.windowId;
    await mux.renameSession!({ sessionId: "s", label: "  ops  " });
    await mux.renameWindow!({ sessionId: "s", windowId, label: " tail " });
    let after = control.snapshot("s");
    expect(after.label).toBe("ops");
    expect(after.windows[1]!.label).toBe("tail");
    await mux.renameSession!({ sessionId: "s", label: "" });
    await mux.renameWindow!({ sessionId: "s", windowId, label: "" });
    after = control.snapshot("s");
    expect(after.label).toBe("work");
    expect(after.windows[1]!.label).toBe(`Window ${windowId.slice(-8)}`);
    expect(after.revision).toBe(5);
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

  it("floats a pane into a new layer and moves that layer (LPT-031)", async () => {
    const { mux, control } = seeded();
    const right = control.paneIdByLabel("s", "right");
    await mux.floatPane({ sessionId: "s", paneId: right, floating: true });
    let window = control.snapshot("s").windows[0]!;
    expect(window.layers).toHaveLength(2);
    expect(paneIds(window.layers[0]!.root)).toEqual([control.paneIdByLabel("s", "left")]);
    const layer = window.layers[1]!;
    expect(layer.floating).toBe(true);
    expect(paneIds(layer.root)).toEqual([right]);
    expect(window.focusedPaneId).toBe(right);

    const bounds = { x: 0.1, y: 0.2, width: 0.3, height: 0.4 };
    await mux.moveLayer({ sessionId: "s", layerId: layer.layerId, bounds });
    window = control.snapshot("s").windows[0]!;
    expect(window.layers[1]!.bounds).toEqual(bounds);

    // Docking returns the pane beside the focused tiled pane.
    await mux.focusPane({ sessionId: "s", paneId: control.paneIdByLabel("s", "left") });
    await mux.floatPane({ sessionId: "s", paneId: right, floating: false });
    window = control.snapshot("s").windows[0]!;
    expect(window.layers).toHaveLength(1);
    expect(paneIds(window.layers[0]!.root)).toEqual([control.paneIdByLabel("s", "left"), right]);
    expect(window.focusedPaneId).toBe(right);
  });

  it("refuses to float the last tiled pane or move a tiled layer", async () => {
    const { mux, control } = seeded();
    const tail = control.paneIdByLabel("s", "tail");
    await expect(mux.floatPane({ sessionId: "s", paneId: tail, floating: true })).rejects.toThrow(/last pane/);
    const base = control.snapshot("s").windows[0]!.layers[0]!;
    await expect(
      mux.moveLayer({ sessionId: "s", layerId: base.layerId, bounds: base.bounds ?? { x: 0, y: 0, width: 1, height: 1 } }),
    ).rejects.toThrow(/unavailable/);
  });

  it("replays a custom ANSI screen when one is configured", async () => {
    const fake = createFakeMuxTerminalClient({ screen: (pane) => `\u001b[32m${pane.label}\u001b[0m` });
    fake.control.seedSession({ sessionId: "s", label: "work", windows: [{ label: "w", layout: "one" }] });
    const one = fake.control.paneIdByLabel("s", "one");
    const output: string[] = [];
    fake.client.onOutput((_id, bytes) => output.push(new TextDecoder().decode(bytes)));
    await fake.mux.openStream!({ sessionId: "s", paneId: one });
    expect(output).toEqual(["\u001b[32mone\u001b[0m"]);
  });

  it("minimizes and restores a floating layer (LPT-031)", async () => {
    const { mux, control } = seeded();
    const right = control.paneIdByLabel("s", "right");
    const left = control.paneIdByLabel("s", "left");
    await mux.floatPane({ sessionId: "s", paneId: right, floating: true });
    const layerId = control.snapshot("s").windows[0]!.layers[1]!.layerId;
    await mux.minimizeLayer({ sessionId: "s", layerId, minimized: true });
    let window = control.snapshot("s").windows[0]!;
    expect(window.layers[1]!.minimized).toBe(true);
    expect(window.focusedPaneId).toBe(left);
    await mux.minimizeLayer({ sessionId: "s", layerId, minimized: false });
    window = control.snapshot("s").windows[0]!;
    expect(window.layers[1]!.minimized).toBe(false);
    expect(window.focusedPaneId).toBe(right);
  });

  it("moves a pane beside another pane (LPT-031)", async () => {
    const { mux, control } = seeded();
    const left = control.paneIdByLabel("s", "left");
    const right = control.paneIdByLabel("s", "right");
    await mux.movePane({ sessionId: "s", paneId: left, targetPaneId: right, direction: "column", side: "after" });
    const root = control.snapshot("s").windows[0]!.layers[0]!.root as MuxSplitNode;
    expect(root.type).toBe("split");
    expect(root.direction).toBe("column");
    expect(paneIds(root)).toEqual([right, left]);
    expect(control.snapshot("s").windows[0]!.focusedPaneId).toBe(left);
    await expect(
      mux.movePane({ sessionId: "s", paneId: left, targetPaneId: left, direction: "row", side: "after" }),
    ).rejects.toThrow(/cannot move/);
  });
});

