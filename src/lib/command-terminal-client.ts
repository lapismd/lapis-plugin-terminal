import type { CommandMuxClient } from "./mux/command-mux-client";
import { checkMuxOutput } from "./mux/command-mux-client";
import type {
  TerminalLaunchPolicy,
  TerminalSessionClient,
} from "./terminal-session-fake";

/** One plain-session command, shaped after `lapis-app-protocol`'s. */
export type TerminalWireCommand =
  | { kind: "create"; cwd: string | null; cols: number; rows: number }
  | { kind: "write"; session_id: string; data: string }
  | { kind: "resize"; session_id: string; cols: number; rows: number }
  | { kind: "stop"; session_id: string }
  | { kind: "close_all" };
export type TerminalWireValue =
  | { kind: "created"; session_id: string }
  | { kind: "done" };
/** One bounded read: next cursor, raw bytes, truncation and exit state. */
export type TerminalWireOutput = {
  cursor: number;
  bytes: number[];
  truncated: boolean;
  running: boolean;
  exit_code: number | null;
};

/**
 * How a host reaches its plain PTY sessions (LPT-047). `output` is one
 * bounded read of a session from `cursor`: it may deliver several batches
 * through `accept`, then settles, and rejects when the session is gone.
 */
export type TerminalCommandTransport = {
  command(command: TerminalWireCommand): Promise<TerminalWireValue>;
  output(
    sessionId: string,
    cursor: number,
    signal: AbortSignal,
    accept: (output: TerminalWireOutput) => void,
  ): Promise<void>;
};

export type CommandTerminalClientOptions = {
  /** The host's own gate, read on every use; open by default. */
  available?(): boolean;
  /** `reason` while the gate is closed. */
  unavailableReason?(): string | null;
  launch?: TerminalLaunchPolicy;
  /** Send the plugin's cwd setting; hosts resolving it natively omit it. */
  forwardCwd?: boolean;
  /** Pane streams of a multiplexer, routed by stream ID (LPT-020). */
  mux?: CommandMuxClient;
  /** Errors from background reads; ignored by default. */
  report?(error: unknown): void;
  /** Pause between bounded reads, in milliseconds; 50 by default. */
  pollDelayMs?: number;
};

export type CommandTerminalClient = {
  readonly sessions: TerminalSessionClient;
  /**
   * Fence a guarded reload: stop reading and treat `stop` as a local
   * unsubscribe, so the host keeps every shell for the next renderer.
   */
  suspend(): void;
  /** Stop every owned shell through `close_all` and fence new work. */
  closeAll(): Promise<void>;
  /** Stop reading without stopping shells; the client is unusable after. */
  dispose(): void;
};

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });

/** A `TerminalSessionClient` over a command transport (LPT-047). */
export function createCommandTerminalClient(
  transport: TerminalCommandTransport,
  options: CommandTerminalClientOptions = {},
): CommandTerminalClient {
  const report = options.report ?? (() => {});
  const delay = options.pollDelayMs ?? 50;
  const mux = options.mux;
  const outputs = new Set<(id: string, bytes: Uint8Array) => void>();
  const exits = new Set<(id: string, code: number | null) => void>();
  const reads = new Map<string, AbortController>();
  const owned = new Set<string>();
  const actions = new Map<string, Promise<void>>();
  let epoch = 0;
  let suspended = false;
  let closed = false;
  const open = () => !closed && !suspended && (options.available?.() ?? true);
  const fenced = () => Error("Terminal admission changed");
  const emitExit = (id: string, code: number | null) => {
    for (const listener of exits) listener(id, code);
  };
  mux?.onOutput((id, bytes) => {
    for (const listener of outputs) listener(id, bytes);
  });
  mux?.onExit(emitExit);

  function enqueue(id: string, action: () => Promise<void>, cleanup = false) {
    const previous = actions.get(id) ?? Promise.resolve();
    const task = (cleanup ? previous.catch(() => {}) : previous).then(action);
    actions.set(id, task);
    void task.then(
      () => actions.get(id) === task && actions.delete(id),
      () => {},
    );
    return task;
  }

  /** Follow a session from `cursor`; resolves once the first read settles. */
  function follow(id: string, cursor: number): Promise<boolean> {
    reads.get(id)?.abort();
    const controller = new AbortController();
    reads.set(id, controller);
    const generation = epoch;
    let resolveFirst!: (alive: boolean) => void;
    let pending = true;
    const settled = new Promise<boolean>((resolve) => (resolveFirst = resolve));
    const first = (alive: boolean) => {
      if (pending) resolveFirst(alive);
      pending = false;
    };
    const accept = (data: TerminalWireOutput) => {
      const output = checkMuxOutput(data, cursor);
      if (controller.signal.aborted || generation !== epoch) return;
      cursor = output.cursor;
      if (output.truncated) report(Error("Terminal replay was truncated"));
      if (output.bytes.length) {
        const bytes = new Uint8Array(output.bytes);
        for (const listener of outputs) listener(id, bytes);
      }
      if (!output.running && output.bytes.length === 0) {
        controller.abort();
        owned.delete(id);
        emitExit(id, output.exit_code);
      }
    };
    void (async () => {
      try {
        while (!controller.signal.aborted) {
          await transport.output(id, cursor, controller.signal, accept);
          first(true);
          if (!controller.signal.aborted) await pause(delay, controller.signal);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (pending) return first(false);
        report(error);
        owned.delete(id);
        emitExit(id, null);
      } finally {
        first(!controller.signal.aborted);
        if (reads.get(id) === controller) reads.delete(id);
      }
    })();
    return settled;
  }

  const sessions: TerminalSessionClient = {
    get available() {
      void mux?.probe();
      return open();
    },
    get reason() {
      return open() ? null : (options.unavailableReason?.() ?? null);
    },
    launch: options.launch ?? "auto",
    mux: mux?.mux,
    async create(request = {}) {
      if (!open()) throw Error("Terminal session is unavailable");
      const generation = epoch;
      const value = await transport.command({
        kind: "create",
        cwd: options.forwardCwd === false ? null : (request.cwd ?? null),
        cols: request.cols ?? 80,
        rows: request.rows ?? 24,
      });
      if (value.kind !== "created") throw Error("Invalid terminal creation reply");
      const id = value.session_id;
      if (generation !== epoch || !open()) {
        await transport.command({ kind: "stop", session_id: id }).catch(report);
        throw fenced();
      }
      owned.add(id);
      void follow(id, 0);
      return { sessionId: id, status: "running" };
    },
    async attach(id) {
      if (!open()) return false;
      owned.add(id);
      const alive = await follow(id, 0);
      if (!alive) owned.delete(id);
      return alive;
    },
    write(id, data) {
      if (mux?.owns(id)) return enqueue(id, () => mux.write(id, data));
      return enqueue(id, async () => {
        if (!open() || !owned.has(id)) throw fenced();
        await transport.command({ kind: "write", session_id: id, data });
      });
    },
    resize(id, cols, rows) {
      if (mux?.owns(id)) return enqueue(id, () => mux.resize(id, cols, rows));
      return enqueue(id, async () => {
        if (!open() || !owned.has(id)) throw fenced();
        await transport.command({ kind: "resize", session_id: id, cols, rows });
      });
    },
    stop(id) {
      if (mux?.owns(id)) return Promise.resolve(mux.stop(id));
      reads.get(id)?.abort();
      // A guarded reload keeps the shell for the next renderer (LPT-047).
      if (suspended || closed) return Promise.resolve();
      return enqueue(
        id,
        async () => {
          if (!owned.delete(id)) return;
          await transport.command({ kind: "stop", session_id: id });
        },
        true,
      );
    },
    onOutput(listener) {
      outputs.add(listener);
      return () => outputs.delete(listener);
    },
    onExit(listener) {
      exits.add(listener);
      return () => exits.delete(listener);
    },
  };

  const halt = () => {
    epoch++;
    for (const controller of reads.values()) controller.abort();
    reads.clear();
  };
  return {
    sessions,
    suspend() {
      suspended = true;
      halt();
    },
    async closeAll() {
      halt();
      owned.clear();
      await Promise.allSettled([...actions.values()]);
      await mux?.close();
      await transport.command({ kind: "close_all" });
    },
    dispose() {
      closed = true;
      halt();
      mux?.dispose();
    },
  };
}
