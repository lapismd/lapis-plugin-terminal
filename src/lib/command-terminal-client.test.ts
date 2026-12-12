import { describe, expect, it } from "vitest";
import {
  createCommandTerminalClient,
  type TerminalCommandTransport,
  type TerminalWireCommand,
  type TerminalWireOutput,
} from "./command-terminal-client";

const encoder = new TextEncoder();
const out = (
  cursor: number,
  text: string,
  running = true,
  exit_code: number | null = null,
): TerminalWireOutput => ({
  cursor,
  bytes: [...encoder.encode(text)],
  truncated: false,
  running,
  exit_code,
});

/** A host with retained output per session, read in bounded steps. */
function fakeHost() {
  const commands: TerminalWireCommand[] = [];
  const retained = new Map<string, TerminalWireOutput[]>();
  const reads: Array<[string, number]> = [];
  let next = 1;
  const transport: TerminalCommandTransport = {
    async command(command) {
      commands.push(command);
      if (command.kind === "create") {
        const id = `pty-${next++}`;
        retained.set(id, []);
        return { kind: "created", session_id: id };
      }
      return { kind: "done" };
    },
    async output(id, cursor, signal, accept) {
      reads.push([id, cursor]);
      const queue = retained.get(id);
      if (!queue) throw Error("Terminal unavailable");
      const batch = queue.shift();
      if (batch) accept(batch);
      else await new Promise((resolve) => setTimeout(resolve, 5));
      if (signal.aborted) return;
    },
  };
  return { transport, commands, retained, reads };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const text = (chunks: Uint8Array[]) =>
  chunks.map((bytes) => new TextDecoder().decode(bytes)).join("");

describe("createCommandTerminalClient (LPT-047)", () => {
  it("creates without the renderer's cwd when the host resolves it", async () => {
    const host = fakeHost();
    const { sessions } = createCommandTerminalClient(host.transport, {
      forwardCwd: false,
      pollDelayMs: 1,
    });
    await sessions.create({ cwd: "notes", cols: 100, rows: 30, shell: "/bin/zsh" });
    expect(host.commands[0]).toEqual({ kind: "create", cwd: null, cols: 100, rows: 30 });
    const forwarding = createCommandTerminalClient(fakeHost().transport);
    expect(forwarding.sessions.launch).toBe("auto");
  });

  it("streams output in order and reports exit once output finishes", async () => {
    const host = fakeHost();
    const { sessions } = createCommandTerminalClient(host.transport, { pollDelayMs: 1 });
    const chunks: Uint8Array[] = [];
    const exits: Array<[string, number | null]> = [];
    sessions.onOutput((_, bytes) => chunks.push(bytes));
    sessions.onExit((id, code) => exits.push([id, code]));
    const { sessionId } = await sessions.create();
    host.retained.get(sessionId)!.push(out(3, "one"), out(6, "two"), out(6, "", false, 4));
    await settle();
    expect(text(chunks)).toBe("onetwo");
    expect(exits).toEqual([[sessionId, 4]]);
    await expect(sessions.write(sessionId, "x")).rejects.toThrow(/admission changed/);
  });

  it("attaches to a retained session by replaying from cursor 0 (LPT-046)", async () => {
    const host = fakeHost();
    host.retained.set("kept", [out(5, "hello")]);
    const { sessions } = createCommandTerminalClient(host.transport, { pollDelayMs: 1 });
    const chunks: Uint8Array[] = [];
    sessions.onOutput((_, bytes) => chunks.push(bytes));
    await expect(sessions.attach!("kept")).resolves.toBe(true);
    expect(host.reads[0]).toEqual(["kept", 0]);
    expect(text(chunks)).toBe("hello");
    await sessions.write("kept", "ls\n");
    expect(host.commands).toContainEqual({ kind: "write", session_id: "kept", data: "ls\n" });
    await expect(sessions.attach!("gone")).resolves.toBe(false);
    await expect(sessions.write("gone", "x")).rejects.toThrow(/admission changed/);
  });

  it("orders writes per session and rejects sessions it does not own", async () => {
    const host = fakeHost();
    const { sessions } = createCommandTerminalClient(host.transport, { pollDelayMs: 1 });
    const { sessionId } = await sessions.create();
    await Promise.all([
      sessions.write(sessionId, "a"),
      sessions.write(sessionId, "b"),
      sessions.resize(sessionId, 90, 20),
    ]);
    expect(host.commands.slice(1).map((command) => command.kind)).toEqual([
      "write",
      "write",
      "resize",
    ]);
    await expect(sessions.write("other", "x")).rejects.toThrow(/admission changed/);
  });

  it("keeps shells through a guarded reload and stops them on close", async () => {
    const host = fakeHost();
    const client = createCommandTerminalClient(host.transport, { pollDelayMs: 1 });
    const { sessionId } = await client.sessions.create();
    client.suspend();
    await client.sessions.stop(sessionId);
    expect(host.commands.some((command) => command.kind === "stop")).toBe(false);
    expect(client.sessions.available).toBe(false);
    await expect(client.sessions.create()).rejects.toThrow(/unavailable/);

    const live = createCommandTerminalClient(host.transport, { pollDelayMs: 1 });
    const second = await live.sessions.create();
    await live.sessions.stop(second.sessionId);
    expect(host.commands).toContainEqual({ kind: "stop", session_id: second.sessionId });
    await live.closeAll();
    expect(host.commands[host.commands.length - 1]).toEqual({ kind: "close_all" });
  });

  it("stops a shell whose creation finished after admission closed", async () => {
    const host = fakeHost();
    let allowed = true;
    const slow: TerminalCommandTransport = {
      ...host.transport,
      async command(command) {
        const value = await host.transport.command(command);
        if (command.kind === "create") allowed = false;
        return value;
      },
    };
    const { sessions } = createCommandTerminalClient(slow, {
      available: () => allowed,
      unavailableReason: () => "Trust this vault",
      launch: "explicit",
    });
    expect(sessions.launch).toBe("explicit");
    await expect(sessions.create()).rejects.toThrow(/admission changed/);
    expect(host.commands[host.commands.length - 1]).toEqual({ kind: "stop", session_id: "pty-1" });
    expect(sessions.reason).toBe("Trust this vault");
  });
});
