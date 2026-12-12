import { describe, expect, it, vi } from "vitest";
import {
  createCommandMuxClient,
  type MuxCommandTransport,
  type MuxStreamCursor,
} from "./command-mux-client";
import type { MuxViewChangedEvent } from "./mux-types";
import type { MuxCommand, MuxEvents, MuxOutputs, MuxTerminalOutput, MuxValue } from "./mux-wire";

type Read<T> = {
  signal: AbortSignal;
  accept(batch: T): void;
  end(error?: unknown): void;
  ended?: boolean;
};
type OutputRead = Read<MuxOutputs> & { streams: readonly MuxStreamCursor[] };
type EventRead = Read<MuxEvents> & { cursor: number };

/** A transport whose reads stay open until the test ends or aborts them. */
function fakeTransport(reply: (command: MuxCommand) => MuxValue = () => ({ kind: "done" })) {
  const commands: MuxCommand[] = [];
  const outputs: OutputRead[] = [];
  const events: EventRead[] = [];
  const open = <T, R extends Read<T>>(list: R[], extra: Omit<R, keyof Read<T>>, signal: AbortSignal, accept: (batch: T) => void) =>
    new Promise<void>((resolve, reject) => {
      const read = {
        ...extra,
        signal,
        accept,
        end: (error?: unknown) => {
          read.ended = true;
          if (error) reject(error);
          else resolve();
        },
      } as R;
      signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), {
        once: true,
      });
      list.push(read);
    });
  const transport: MuxCommandTransport = {
    async command(command) {
      commands.push(command);
      return reply(command);
    },
    outputs: (streams, signal, accept) =>
      open<MuxOutputs, OutputRead>(outputs, { streams: [...streams] }, signal, accept),
    events: (cursor, signal, accept) =>
      open<MuxEvents, EventRead>(events, { cursor }, signal, accept),
  };
  const live = <R extends Read<unknown>>(list: R[]) => list.filter((read) => !read.signal.aborted && !read.ended);
  return { transport, commands, outputs, events, live };
}

const VIEW = {
  provider: "rex",
  sessionId: "s1",
  revision: 1,
  label: "work",
  activeWindowId: "w1",
  windows: [],
  panes: {
    p1: { paneId: "p1", streamId: "st1", label: "a", kind: "terminal", remote: false, ownership: "self" },
    p2: { paneId: "p2", streamId: "st2", label: "b", kind: "terminal", remote: false, ownership: "self" },
    p3: { paneId: "p3", streamId: null, label: "c", kind: "unsupported", remote: false, ownership: "none" },
  },
};

const out = (cursor: number, bytes: number[], running = true, exit_code: number | null = null): MuxTerminalOutput => ({
  cursor,
  bytes,
  truncated: false,
  running,
  exit_code,
});

function replies(command: MuxCommand): MuxValue {
  switch (command.kind) {
    case "status":
      return { kind: "status", available: true, location: "forwarded", host_id: "host:abc" };
    case "attach":
    case "view":
      return { kind: "view", view: VIEW };
    case "list_sessions":
      return { kind: "sessions", sessions: [{ sessionId: "s1", label: "work", windowCount: 1 }] };
    case "create_session":
      return { kind: "session", session: { sessionId: "s2", label: "new", windowCount: 1 } };
    case "new_window":
      return { kind: "window", window_id: "w2" };
    case "split":
      return { kind: "pane", pane_id: "p9" };
    default:
      return { kind: "done" };
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const until = (check: () => boolean) => vi.waitFor(() => expect(check()).toBe(true), { timeout: 2_000 });

describe("command transport mux client (LPT-044)", () => {
  it("maps every method to one snake_case command and checks reply kinds", async () => {
    const fake = fakeTransport(replies);
    const { mux } = createCommandMuxClient(fake.transport);
    const s = "s1";
    expect(await mux.listSessions()).toHaveLength(1);
    expect(await mux.createSession({ label: "new", cwd: "notes", cols: 80 })).toMatchObject({ sessionId: "s2" });
    await mux.attach(s);
    await mux.view(s);
    expect(await mux.newWindow({ sessionId: s })).toEqual({ windowId: "w2" });
    await mux.closeWindow({ sessionId: s, windowId: "w1" });
    await mux.renameSession!({ sessionId: s, label: "ops" });
    await mux.renameWindow!({ sessionId: s, windowId: "w1", label: "logs" });
    expect(await mux.split({ sessionId: s, anchorPaneId: "p1", direction: "row", side: "after" })).toEqual({ paneId: "p9" });
    await mux.closePane({ sessionId: s, paneId: "p2" });
    await mux.resizeSplit({ sessionId: s, direction: "column", beforePaneId: "p1", afterPaneId: "p2", ratio: 0.4 });
    await mux.focusPane({ sessionId: s, paneId: "p1" });
    await mux.zoomPane({ sessionId: s, paneId: "p1", zoomed: true });
    await mux.claimPane({ sessionId: s, paneId: "p1", mode: "take" });
    await mux.floatPane({ sessionId: s, paneId: "p1", floating: true });
    const bounds = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    await mux.moveLayer({ sessionId: s, layerId: "l1", bounds });
    await mux.movePane({ sessionId: s, paneId: "p1", targetPaneId: "p2", direction: "column", side: "before" });
    await mux.minimizeLayer({ sessionId: s, layerId: "l1", minimized: true });
    await mux.detach(s);
    expect(fake.commands).toEqual([
      { kind: "list_sessions" },
      { kind: "create_session", label: "new", cwd: "notes", cols: 80, rows: null },
      { kind: "attach", session_id: s },
      { kind: "view", session_id: s },
      { kind: "new_window", session_id: s, label: null },
      { kind: "close_window", session_id: s, window_id: "w1" },
      { kind: "rename_session", session_id: s, label: "ops" },
      { kind: "rename_window", session_id: s, window_id: "w1", label: "logs" },
      { kind: "split", session_id: s, anchor_pane_id: "p1", direction: "row", side: "after", ratio: null },
      { kind: "close_pane", session_id: s, pane_id: "p2" },
      { kind: "resize_split", session_id: s, direction: "column", before_pane_id: "p1", after_pane_id: "p2", ratio: 0.4 },
      { kind: "focus_pane", session_id: s, pane_id: "p1" },
      { kind: "zoom_pane", session_id: s, pane_id: "p1", zoomed: true },
      { kind: "claim_pane", session_id: s, pane_id: "p1", mode: "take" },
      { kind: "float_pane", session_id: s, pane_id: "p1", floating: true, bounds: null },
      { kind: "move_layer", session_id: s, layer_id: "l1", bounds },
      { kind: "move_pane", session_id: s, pane_id: "p1", target_pane_id: "p2", direction: "column", side: "before" },
      { kind: "minimize_layer", session_id: s, layer_id: "l1", minimized: true },
      { kind: "detach", session_id: s },
    ]);
    const wrong = createCommandMuxClient(fakeTransport(() => ({ kind: "done" })).transport);
    await expect(wrong.mux.listSessions()).rejects.toThrow("Invalid multiplexer reply");
    await expect(wrong.mux.createSession({ shell: "/bin/zsh" })).rejects.toThrow("shell");
  });

  it("exposes window moves only when the host advertises the capability", async () => {
    const legacy = createCommandMuxClient(fakeTransport(replies).transport);
    await legacy.probe();
    expect(legacy.mux.moveWindow).toBeUndefined();
    const fake = fakeTransport((command) => command.kind === "status"
      ? { kind: "status", available: true, window_moves: true }
      : replies(command));
    const client = createCommandMuxClient(fake.transport);
    await client.probe();
    await client.mux.moveWindow!({ sessionId: "s", windowId: "w", toSessionId: "t" });
    expect(fake.commands.at(-1)).toEqual({kind:"move_window", session_id:"s", window_id:"w", to_session_id:"t", before_window_id:null});
  });

  it("updates move commands after attach and after a host changes", async () => {
    const fake = fakeTransport((command) => {
      if (command.kind === "attach" || command.kind === "view")
        return { kind: "view", view: VIEW, window_moves: command.kind === "attach" };
      return replies(command);
    });
    const client = createCommandMuxClient(fake.transport);
    await client.probe();
    expect(client.mux.moveWindow).toBeUndefined();
    await client.mux.attach("s1");
    expect(client.mux.moveWindow).toBeTypeOf("function");
    await client.mux.view("s1");
    expect(client.mux.moveWindow).toBeUndefined();
  });

  it("learns availability, location and host ID from status", async () => {
    const fake = fakeTransport(replies);
    const changed = vi.fn();
    const client = createCommandMuxClient(fake.transport, { changed, disabledReason: "off" });
    expect(client.mux.available).toBe(false);
    await client.probe();
    expect(client.mux.available).toBe(true);
    expect(client.mux.location).toBe("forwarded");
    expect(client.mux.rexHostId).toBe("host:abc");
    expect(client.mux.reason).toBeNull();
    expect(changed).toHaveBeenCalledOnce();
    expect(fake.commands.filter((command) => command.kind === "status")).toHaveLength(1);

    const disabled = createCommandMuxClient(
      fakeTransport(() => ({ kind: "status", available: false })).transport,
      { disabledReason: "Rex is off" },
    );
    await disabled.probe();
    expect(disabled.mux.available).toBe(false);
    expect(disabled.mux.reason).toBe("Rex is off");

    let open = false;
    const gated = createCommandMuxClient(fake.transport, {
      available: () => open,
      unavailableReason: () => "Trust the vault",
    });
    expect(gated.mux.reason).toBe("Trust the vault");
    expect(gated.sessions.available).toBe(false);
    await expect(gated.mux.listSessions()).rejects.toThrow("Trust the vault");
    open = true;
    expect(gated.sessions.available).toBe(true);
  });

  it("follows every opened stream through one read, in order, resuming at each cursor", async () => {
    const fake = fakeTransport(replies);
    const client = createCommandMuxClient(fake.transport, { pollDelayMs: 1 });
    const seen: string[] = [];
    client.onOutput((stream, bytes) => seen.push(`${stream}:${new TextDecoder().decode(bytes)}`));
    await client.mux.attach("s1");
    expect(client.owns("st1")).toBe(true);
    expect(client.owns("st9")).toBe(false);
    await client.mux.openStream!({ sessionId: "s1", paneId: "p1" });
    await until(() => fake.live(fake.outputs).length === 1);
    expect(fake.live(fake.outputs)[0]!.streams).toEqual([["st1", 0]]);
    // A new stream restarts the shared read with both streams.
    await client.mux.openStream!({ sessionId: "s1", paneId: "p2" });
    await until(() => fake.live(fake.outputs)[0]?.streams.length === 2);
    expect(fake.live(fake.outputs)).toHaveLength(1);
    const read = fake.live(fake.outputs)[0]!;
    expect(read.streams).toEqual([
      ["st1", 0],
      ["st2", 0],
    ]);
    read.accept({ outputs: [{ stream_id: "st1", output: out(2, [104, 105]) }] });
    read.accept({
      outputs: [
        { stream_id: "st2", output: out(1, [120]) },
        { stream_id: "st1", output: out(3, [33]) },
      ],
    });
    expect(seen).toEqual(["st1:hi", "st2:x", "st1:!"]);
    read.end();
    await until(() => fake.live(fake.outputs).length === 1 && fake.live(fake.outputs)[0] !== read);
    expect(fake.live(fake.outputs)[0]!.streams).toEqual([
      ["st1", 3],
      ["st2", 1],
    ]);
    await expect(client.mux.openStream!({ sessionId: "s1", paneId: "p3" })).rejects.toThrow();
    client.dispose();
  });

  it("ends a stream on null output or a stopped empty read", async () => {
    const fake = fakeTransport(replies);
    const client = createCommandMuxClient(fake.transport, { pollDelayMs: 1 });
    const exits: Array<[string, number | null]> = [];
    client.onExit((stream, code) => exits.push([stream, code]));
    await client.mux.attach("s1");
    await client.mux.openStream!({ sessionId: "s1", paneId: "p1" });
    await client.mux.openStream!({ sessionId: "s1", paneId: "p2" });
    await until(() => fake.live(fake.outputs)[0]?.streams.length === 2);
    const read = fake.live(fake.outputs)[0]!;
    read.accept({
      outputs: [
        { stream_id: "st1", output: null },
        { stream_id: "st2", output: out(4, [], false, 7) },
      ],
    });
    expect(exits).toEqual([
      ["st1", null],
      ["st2", 7],
    ]);
    read.end();
    await tick();
    await tick();
    // Nothing is followed, so no further read starts.
    expect(fake.live(fake.outputs).filter((next) => next !== read)).toHaveLength(0);
    client.dispose();
  });

  it("fails the read on invalid output and ends every followed stream", async () => {
    const fake = fakeTransport(replies);
    const report = vi.fn();
    const client = createCommandMuxClient(fake.transport, { pollDelayMs: 1, report });
    const exits: string[] = [];
    client.onExit((stream) => exits.push(stream));
    await client.mux.attach("s1");
    await client.mux.openStream!({ sessionId: "s1", paneId: "p1" });
    await client.mux.openStream!({ sessionId: "s1", paneId: "p2" });
    await until(() => fake.live(fake.outputs)[0]?.streams.length === 2);
    fake.live(fake.outputs)[0]!.accept({ outputs: [{ stream_id: "st1", output: out(-1, [999]) }] });
    await until(() => report.mock.calls.length === 1);
    expect(String(report.mock.calls[0]![0])).toContain("Invalid terminal output");
    expect(exits.sort()).toEqual(["st1", "st2"]);
    client.dispose();
  });

  it("follows events only while listened, fans out, and forgets closed sessions", async () => {
    const fake = fakeTransport(replies);
    const client = createCommandMuxClient(fake.transport, { pollDelayMs: 1 });
    await client.mux.attach("s1");
    await tick();
    // Without a listener, attach starts no event read.
    expect(fake.events).toHaveLength(0);
    const first: MuxViewChangedEvent[] = [];
    const second: MuxViewChangedEvent[] = [];
    const stopFirst = client.mux.onViewChanged((event) => first.push(event));
    const stopSecond = client.mux.onViewChanged((event) => second.push(event));
    await until(() => fake.live(fake.events).length === 1);
    const read = fake.live(fake.events)[0]!;
    expect(read.cursor).toBe(0);
    read.accept({
      cursor: 3,
      truncated: false,
      available: true,
      events: [
        { session_id: "s1", revision: 2, closed: false },
        { session_id: "s1", revision: 2, closed: false, pane_id: "p1", program: { version: 4 } },
        { session_id: "s1", revision: 3, closed: true },
      ],
    });
    const expected = [
      { sessionId: "s1", revision: 2 },
      { sessionId: "s1", revision: 2, paneId: "p1", program: { version: 4 } },
      { sessionId: "s1", revision: 3, closed: true },
    ];
    expect(first).toEqual(expected);
    expect(second).toEqual(expected);
    expect(client.owns("st1")).toBe(false);
    read.end();
    await until(() => fake.live(fake.events).some((next) => next !== read));
    expect(fake.live(fake.events).find((next) => next !== read)!.cursor).toBe(3);
    stopFirst();
    expect(fake.live(fake.events)).toHaveLength(1);
    stopSecond();
    expect(fake.live(fake.events)).toHaveLength(0);
  });

  it("serves stream I/O through a stream-only sessions client", async () => {
    const fake = fakeTransport(replies);
    const client = createCommandMuxClient(fake.transport);
    expect(client.sessions.mux).toBe(client.mux);
    await client.sessions.write("st1", "ls\r");
    await client.sessions.resize("st1", 100, 30);
    expect(fake.commands).toEqual([
      { kind: "write", stream_id: "st1", data: "ls\r" },
      { kind: "resize", stream_id: "st1", cols: 100, rows: 30 },
    ]);
    await expect(client.sessions.create()).rejects.toThrow();
    const bytes = vi.fn();
    const stop = client.sessions.onOutput(bytes);
    stop();
  });

  it("close detaches held sessions; dispose stops every read without detaching", async () => {
    const fake = fakeTransport(replies);
    const client = createCommandMuxClient(fake.transport, { pollDelayMs: 1 });
    await client.mux.attach("s1");
    client.mux.onViewChanged(() => {});
    await client.mux.openStream!({ sessionId: "s1", paneId: "p1" });
    await until(() => fake.live(fake.outputs).length === 1 && fake.live(fake.events).length === 1);
    await client.close();
    expect(fake.live(fake.outputs)).toHaveLength(0);
    expect(fake.live(fake.events)).toHaveLength(0);
    expect(fake.commands.at(-1)).toEqual({ kind: "detach", session_id: "s1" });
    expect(client.owns("st1")).toBe(false);

    const other = fakeTransport(replies);
    const disposed = createCommandMuxClient(other.transport, { pollDelayMs: 1 });
    await disposed.mux.attach("s1");
    disposed.mux.onViewChanged(() => {});
    await disposed.mux.openStream!({ sessionId: "s1", paneId: "p1" });
    await until(() => other.live(other.outputs).length === 1 && other.live(other.events).length === 1);
    const before = other.commands.length;
    const calls = other.outputs.length + other.events.length;
    disposed.dispose();
    expect(other.live(other.outputs)).toHaveLength(0);
    expect(other.live(other.events)).toHaveLength(0);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(other.outputs.length + other.events.length).toBe(calls);
    expect(other.commands).toHaveLength(before);
    expect(disposed.mux.available).toBe(false);
  });
});
