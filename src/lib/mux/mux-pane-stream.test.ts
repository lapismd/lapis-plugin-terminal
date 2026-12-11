import { describe, expect, it, vi } from "vitest";
import type { TerminalRenderer, TerminalRendererSize } from "../renderers/terminal-renderer";
import { createFakeMuxTerminalClient } from "./fake-mux-client";
import { attachMuxPaneStream } from "./mux-pane-stream";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function testRenderer() {
  const written: string[] = [];
  const data = new Set<(value: string) => void>();
  const resize = new Set<(size: TerminalRendererSize) => void>();
  const renderer: TerminalRenderer = {
    kind: "plain",
    mount() {},
    dispose: vi.fn(),
    write(bytes) {
      written.push(typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes));
    },
    resize(cols, rows) {
      for (const listener of resize) listener({ cols, rows });
    },
    onData(listener) {
      data.add(listener);
      return () => data.delete(listener);
    },
    onResize(listener) {
      resize.add(listener);
      listener({ cols: 90, rows: 30 });
      return () => resize.delete(listener);
    },
  };
  return { renderer, written, type: (value: string) => data.forEach((listener) => listener(value)) };
}

function setup(ownership: "self" | "other" = "self") {
  const fake = createFakeMuxTerminalClient();
  fake.control.seedSession({
    sessionId: "s",
    label: "work",
    windows: [{ label: "main", layout: { label: "shell", ownership } }],
  });
  const paneId = fake.control.paneIdByLabel("s", "shell");
  const streamId = fake.control.snapshot("s").panes[paneId]!.streamId!;
  return { ...fake, paneId, streamId };
}

const element = {} as HTMLElement;

describe("mux pane stream (LPT-013, LPT-027)", () => {
  it("subscribes before opening the stream, then sends the fitted size", async () => {
    const { client, mux, control, paneId, streamId } = setup();
    const { renderer, written, type } = testRenderer();
    const stop = attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => renderer,
      streamId,
      open: () => mux.openStream!({ sessionId: "s", paneId }),
      canResize: () => true,
      onGone: vi.fn(),
      onError: vi.fn(),
    });
    await flush();
    expect(written).toEqual(["shell\r\n$ "]);
    expect(control.resizes).toEqual([{ streamId, cols: 90, rows: 30 }]);
    renderer.resize(90, 30);
    expect(control.resizes).toHaveLength(1);
    type("pwd");
    await flush();
    expect(written).toEqual(["shell\r\n$ ", "pwd"]);
    stop();
    expect(renderer.dispose).toHaveBeenCalled();
  });

  it("holds the size another client imposes and resumes fitting after a claim", async () => {
    const { client, mux, control, paneId, streamId } = setup("other");
    const { renderer } = testRenderer();
    const held: Array<TerminalRendererSize | null | "mount"> = [];
    renderer.setFixedSize = (size) => void held.push(size);
    renderer.mount = () => void held.push("mount");
    let imposed: TerminalRendererSize | null = { cols: 132, rows: 43 };
    let sync = () => {};
    attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => renderer,
      streamId,
      open: () => mux.openStream!({ sessionId: "s", paneId }),
      canResize: () => imposed === null,
      fixedSize: () => imposed,
      onGone: vi.fn(),
      onError: vi.fn(),
      onResizeControl: (control) => {
        sync = control;
      },
    });
    await flush();
    // The grid applies before mounting, so the renderer never fits first.
    expect(held).toEqual([{ cols: 132, rows: 43 }, "mount", { cols: 132, rows: 43 }]);
    expect(control.resizes).toEqual([]);
    imposed = null;
    sync();
    expect(held.at(-1)).toBeNull();
    expect(control.resizes).toEqual([{ streamId, cols: 90, rows: 30 }]);
  });

  it("never sends size for a pane another client controls", async () => {
    const { client, mux, control, paneId, streamId } = setup("other");
    const { renderer } = testRenderer();
    attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => renderer,
      streamId,
      open: () => mux.openStream!({ sessionId: "s", paneId }),
      canResize: () => false,
      onGone: vi.fn(),
      onError: vi.fn(),
    });
    await flush();
    renderer.resize(120, 40);
    expect(control.resizes).toEqual([]);
  });

  it("sends the fitted size once a claim gives this client control", async () => {
    const { client, control, streamId } = setup("other");
    const { renderer } = testRenderer();
    let owned = false;
    let resend: (() => void) | null = null;
    attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => renderer,
      streamId,
      canResize: () => owned,
      onGone: vi.fn(),
      onError: vi.fn(),
      onResizeControl: (next) => {
        resend = next;
      },
    });
    await flush();
    expect(control.resizes).toEqual([]);
    owned = true;
    resend!();
    expect(control.resizes).toEqual([{ streamId, cols: 90, rows: 30 }]);
    expect(renderer.dispose).not.toHaveBeenCalled();
  });

  it("reports the stream gone when the pane exits", async () => {
    const { client, control, paneId, streamId } = setup();
    const onGone = vi.fn();
    attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => testRenderer().renderer,
      streamId,
      canResize: () => true,
      onGone,
      onError: vi.fn(),
    });
    await flush();
    control.exitPane("s", paneId);
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it("keeps read-only panes from writing input", async () => {
    const { client, streamId } = setup();
    const write = vi.spyOn(client, "write");
    const { renderer, type } = testRenderer();
    attachMuxPaneStream(element, {
      sessions: client,
      createRenderer: async () => renderer,
      streamId,
      canResize: () => false,
      readOnly: true,
      onGone: vi.fn(),
      onError: vi.fn(),
    });
    await flush();
    type("rm -rf");
    expect(write).not.toHaveBeenCalled();
  });
});
