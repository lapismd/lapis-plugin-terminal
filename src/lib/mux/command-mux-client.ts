import type { TerminalSessionClient } from "../terminal-session-fake";
import type {
  MuxLocation,
  MuxSessionSummary,
  MuxSessionView,
  MuxViewChangedEvent,
  TerminalMuxClient,
  TerminalMuxHosts,
} from "./mux-types";
import type {
  MuxCommand,
  MuxEvents,
  MuxOutputs,
  MuxTerminalOutput,
  MuxValue,
} from "./mux-wire";

/** A followed pane stream and the cursor its next read resumes at. */
export type MuxStreamCursor = readonly [streamId: string, cursor: number];

/**
 * How a host reaches its multiplexer (LPT-044). Each read is bounded: it may
 * deliver several batches through `accept`, then settles. The client reads
 * again after a short pause, and aborts `signal` to stop or restart a read.
 */
export type MuxCommandTransport = {
  command(command: MuxCommand): Promise<MuxValue>;
  /** One read of every followed stream, each resuming at its cursor. */
  outputs(
    streams: readonly MuxStreamCursor[],
    signal: AbortSignal,
    accept: (batch: MuxOutputs) => void,
  ): Promise<void>;
  /** One read of view events after `cursor`. */
  events(cursor: number, signal: AbortSignal, accept: (batch: MuxEvents) => void): Promise<void>;
};

export type CommandMuxClientOptions = {
  /** `TerminalMuxClient.provider`; `rex` by default. */
  provider?: string;
  /** The host's own gate, read on every use; open by default. */
  available?(): boolean;
  /** `reason` while the host's gate is closed. */
  unavailableReason?(): string | null;
  /** `reason` once `status` reports the provider disabled. */
  disabledReason?: string;
  /** Optional added-host management, passed through as `mux.hosts`. */
  hosts?: TerminalMuxHosts;
  /** Errors from background reads; ignored by default. */
  report?(error: unknown): void;
  /** Called once `status` reports the provider enabled. */
  changed?(): void;
  /** Pause between bounded reads, in milliseconds; 50 by default. */
  pollDelayMs?: number;
};

export type CommandMuxClient = {
  readonly mux: TerminalMuxClient;
  /**
   * A session client that serves only the provider's pane streams and
   * carries `mux`, for a host with no other sessions. `create` rejects.
   */
  readonly sessions: TerminalSessionClient;
  /** Ask `status` once; `mux.available` also asks on first read. */
  probe(): Promise<void>;
  /** Whether a stream ID names a pane of a held session. */
  owns(streamId: string): boolean;
  write(streamId: string, data: string): Promise<void>;
  resize(streamId: string, cols: number, rows: number): Promise<void>;
  /** Stop following a pane's output; the provider keeps the pane. */
  stop(streamId: string): void;
  onOutput(listener: (streamId: string, bytes: Uint8Array) => void): () => void;
  onExit(listener: (streamId: string, code: number | null) => void): () => void;
  /** Release every stream and detach every held session. */
  close(): Promise<void>;
  /** Stop every read without detaching; the client is unusable after. */
  dispose(): void;
};

const MAX_OUTPUT_BYTES = 32_768;

/** Validates one bounded output read that resumes at `cursor`. */
export function checkMuxOutput(data: unknown, cursor: number): MuxTerminalOutput {
  const output = data as MuxTerminalOutput;
  if (
    !output ||
    !Number.isSafeInteger(output.cursor) ||
    output.cursor < cursor ||
    !Array.isArray(output.bytes) ||
    output.bytes.length > MAX_OUTPUT_BYTES ||
    !output.bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255) ||
    typeof output.running !== "boolean" ||
    typeof output.truncated !== "boolean" ||
    (output.exit_code !== null && !Number.isInteger(output.exit_code))
  )
    throw Error("Invalid terminal output");
  return output;
}

/**
 * A `TerminalMuxClient` over a command transport (LPT-044), shaped after the
 * Lapis Server Rex client. Pane I/O stays keyed by `MuxPane.streamId`: the
 * host routes a stream this client `owns` to `write`, `resize` and `stop`,
 * and forwards `onOutput` and `onExit`.
 */
export function createCommandMuxClient(
  transport: MuxCommandTransport,
  options: CommandMuxClientOptions = {},
): CommandMuxClient {
  const provider = options.provider ?? "rex";
  const report = options.report ?? (() => {});
  const delay = options.pollDelayMs ?? 50;
  let enabled: boolean | null = null;
  let location: MuxLocation | null = null;
  let providerHostId: string | null = null;
  let probing: Promise<void> | undefined;
  let closed = false;
  let epoch = 0;
  /** Stream ID to the session whose view listed it. */
  const streamSessions = new Map<string, string>();
  /** Latest pane-to-stream map for each held session. */
  const sessionPanes = new Map<string, Map<string, string>>();
  /** Followed pane streams and the cursor each resumes at. */
  const followed = new Map<string, number>();
  /** The shared output loop, and the read it is waiting on. */
  let pumping: AbortController | undefined;
  let request: AbortController | undefined;
  const viewListeners = new Set<(event: MuxViewChangedEvent) => void>();
  const outputListeners = new Set<(streamId: string, bytes: Uint8Array) => void>();
  const exitListeners = new Set<(streamId: string, code: number | null) => void>();
  let events: AbortController | undefined;

  const gate = () => !closed && (options.available?.() ?? true);
  const gateReason = () =>
    options.unavailableReason?.() ?? "The terminal multiplexer is unavailable.";

  const call = async (command: MuxCommand): Promise<MuxValue> => {
    if (!gate()) throw Error(gateReason());
    return transport.command(command);
  };
  function expect<K extends MuxValue["kind"]>(
    value: MuxValue,
    kind: K,
  ): Extract<MuxValue, { kind: K }> {
    if (value?.kind !== kind) throw Error("Invalid multiplexer reply");
    return value as Extract<MuxValue, { kind: K }>;
  }
  async function done(command: MuxCommand): Promise<void> {
    expect(await call(command), "done");
  }

  function each<A extends unknown[]>(listeners: Set<(...args: A) => void>, ...args: A) {
    for (const listener of [...listeners]) {
      try {
        listener(...args);
      } catch (error) {
        report(error);
      }
    }
  }
  const emitOutput = (stream: string, bytes: Uint8Array) => each(outputListeners, stream, bytes);
  const emitExit = (stream: string, code: number | null) => each(exitListeners, stream, code);

  let receivedViewCapability = false;
  const moveWindow: NonNullable<TerminalMuxClient["moveWindow"]> = (request) =>
    done({
      kind: "move_window",
      session_id: request.sessionId,
      window_id: request.windowId,
      to_session_id: request.toSessionId,
      before_window_id: request.beforeWindowId ?? null,
    });

  function probe(): Promise<void> {
    if (enabled !== null || !gate()) return Promise.resolve();
    probing ??= call({ kind: "status" })
      .then((value) => {
        const status = expect(value, "status");
        enabled = status.available;
        if (status.window_moves && !receivedViewCapability) mux.moveWindow = moveWindow;
        location = status.location ?? null;
        providerHostId = status.host_id ?? null;
        if (enabled) options.changed?.();
      })
      .catch(report)
      .finally(() => {
        probing = undefined;
      });
    return probing;
  }

  function track(view: MuxSessionView): MuxSessionView {
    const panes = new Map<string, string>();
    for (const pane of Object.values(view.panes ?? {}))
      if (pane.streamId) {
        panes.set(pane.paneId, pane.streamId);
        streamSessions.set(pane.streamId, view.sessionId);
      }
    const kept = new Set(panes.values());
    for (const stream of sessionPanes.get(view.sessionId)?.values() ?? [])
      if (!kept.has(stream)) forgetStream(stream);
    sessionPanes.set(view.sessionId, panes);
    return view;
  }
  function forgetStream(stream: string) {
    unfollow(stream);
    streamSessions.delete(stream);
  }
  function forgetSession(sessionId: string) {
    for (const stream of sessionPanes.get(sessionId)?.values() ?? []) forgetStream(stream);
    sessionPanes.delete(sessionId);
  }

  async function view(command: MuxCommand): Promise<MuxSessionView> {
    const reply = expect(await call(command), "view");
    if (reply.window_moves !== undefined) {
      receivedViewCapability = true;
      if (reply.window_moves) mux.moveWindow = moveWindow;
      else delete mux.moveWindow;
    }
    return track(reply.view as MuxSessionView);
  }

  /** Replays a pane's screen from cursor 0, then follows live output. */
  function open(stream: string) {
    followed.set(stream, 0);
    pump();
  }
  function unfollow(stream: string) {
    if (!followed.delete(stream)) return;
    request?.abort();
  }

  /**
   * Every followed stream shares one bounded read, so the host holds one
   * output request however many panes are open. Starts the loop, or restarts
   * its read for a changed stream set.
   */
  function pump() {
    if (pumping) {
      request?.abort();
      return;
    }
    if (!followed.size || !gate()) return;
    const controller = new AbortController();
    pumping = controller;
    const generation = epoch;
    const live = () =>
      !controller.signal.aborted && generation === epoch && gate() && followed.size > 0;
    void (async () => {
      while (live()) {
        const current = new AbortController();
        request = current;
        const stop = () => current.abort();
        controller.signal.addEventListener("abort", stop, { once: true });
        const streams: MuxStreamCursor[] = [...followed].map(([id, cursor]) => [id, cursor]);
        let failure: { error: unknown } | null = null;
        let restarted = false;
        try {
          await transport.outputs(streams, current.signal, (batch) => {
            if (failure || !live()) return;
            try {
              for (const answer of batch.outputs) {
                const stream = answer.stream_id;
                const cursor = followed.get(stream);
                if (cursor === undefined) continue;
                if (!answer.output) {
                  followed.delete(stream);
                  emitExit(stream, null);
                  continue;
                }
                const output = checkMuxOutput(answer.output, cursor);
                followed.set(stream, output.cursor);
                if (output.bytes.length) emitOutput(stream, new Uint8Array(output.bytes));
                if (!output.running && output.bytes.length === 0) {
                  followed.delete(stream);
                  emitExit(stream, output.exit_code);
                }
              }
            } catch (error) {
              failure = { error };
              current.abort();
            }
          });
        } catch (error) {
          // A changed stream set aborts only the read; keep pumping.
          if (failure || !current.signal.aborted || controller.signal.aborted) {
            failure ??= { error };
          } else restarted = true;
        } finally {
          controller.signal.removeEventListener("abort", stop);
          if (request === current) request = undefined;
        }
        if (failure) throw (failure as { error: unknown }).error;
        if (current.signal.aborted && !controller.signal.aborted) restarted = true;
        if (!restarted && live()) await pause(controller.signal, delay);
      }
    })()
      .catch((error) => {
        if (controller.signal.aborted) return;
        report(error);
        for (const stream of [...followed.keys()]) {
          followed.delete(stream);
          emitExit(stream, null);
        }
      })
      .finally(() => {
        if (pumping === controller) pumping = undefined;
        // A stream added while this loop was ending still needs a loop.
        if (followed.size && generation === epoch) pump();
      });
  }

  /** Follows view events while anyone listens. */
  function follow() {
    if (events || !viewListeners.size || !gate()) return;
    const controller = new AbortController();
    events = controller;
    void (async () => {
      let cursor = 0;
      while (!controller.signal.aborted && viewListeners.size && gate()) {
        const read = new AbortController();
        const stop = () => read.abort();
        controller.signal.addEventListener("abort", stop, { once: true });
        let failure: { error: unknown } | null = null;
        try {
          await transport.events(cursor, read.signal, (batch) => {
            if (failure || read.signal.aborted) return;
            try {
              if (!Number.isSafeInteger(batch?.cursor) || batch.cursor < cursor)
                throw Error("Invalid multiplexer events");
              cursor = batch.cursor;
              for (const event of batch.events) {
                if (event.closed) forgetSession(event.session_id);
                const change: MuxViewChangedEvent = {
                  sessionId: event.session_id,
                  revision: event.revision,
                  ...(event.closed ? { closed: true } : {}),
                  ...(event.pane_id === undefined
                    ? {}
                    : {
                        paneId: event.pane_id,
                        program: (event.program ?? null) as MuxViewChangedEvent["program"],
                      }),
                };
                each(viewListeners, change);
              }
            } catch (error) {
              failure = { error };
              read.abort();
            }
          });
        } catch (error) {
          failure ??= { error };
        } finally {
          controller.signal.removeEventListener("abort", stop);
        }
        if (failure) throw (failure as { error: unknown }).error;
        await pause(controller.signal, delay);
      }
    })()
      .catch((error) => {
        if (!controller.signal.aborted) report(error);
      })
      .finally(() => {
        if (events === controller) events = undefined;
      });
  }

  const mux: TerminalMuxClient = {
    provider,
    get available() {
      void probe();
      return gate() && enabled === true;
    },
    get reason() {
      if (!gate()) return gateReason();
      return enabled === false
        ? (options.disabledReason ?? "The terminal multiplexer is not enabled on this host.")
        : null;
    },
    get location() {
      return location;
    },
    get rexHostId() {
      return providerHostId;
    },
    ...(options.hosts ? { hosts: options.hosts } : {}),
    async listSessions() {
      const value = expect(await call({ kind: "list_sessions" }), "sessions");
      return value.sessions as MuxSessionSummary[];
    },
    async createSession(request = {}) {
      if (request.shell) throw Error("Sessions use the provider's shell; a shell is not accepted");
      const value = expect(
        await call({
          kind: "create_session",
          label: request.label ?? null,
          cwd: request.cwd ?? null,
          cols: request.cols ?? null,
          rows: request.rows ?? null,
        }),
        "session",
      );
      return value.session as MuxSessionSummary;
    },
    async attach(sessionId) {
      const attached = await view({ kind: "attach", session_id: sessionId });
      follow();
      return attached;
    },
    async detach(sessionId) {
      forgetSession(sessionId);
      await done({ kind: "detach", session_id: sessionId });
    },
    view: (sessionId) => view({ kind: "view", session_id: sessionId }),
    onViewChanged(listener) {
      viewListeners.add(listener);
      follow();
      return () => {
        viewListeners.delete(listener);
        if (!viewListeners.size) events?.abort();
      };
    },
    async newWindow({ sessionId, label }) {
      const value = expect(
        await call({ kind: "new_window", session_id: sessionId, label: label ?? null }),
        "window",
      );
      return { windowId: value.window_id };
    },
    closeWindow: ({ sessionId, windowId }) =>
      done({ kind: "close_window", session_id: sessionId, window_id: windowId }),
    renameSession: ({ sessionId, label }) =>
      done({ kind: "rename_session", session_id: sessionId, label }),
    renameWindow: ({ sessionId, windowId, label }) =>
      done({ kind: "rename_window", session_id: sessionId, window_id: windowId, label }),
    async split({ sessionId, anchorPaneId, direction, side, ratio }) {
      const value = expect(
        await call({
          kind: "split",
          session_id: sessionId,
          anchor_pane_id: anchorPaneId,
          direction,
          side,
          ratio: ratio ?? null,
        }),
        "pane",
      );
      return { paneId: value.pane_id };
    },
    closePane: ({ sessionId, paneId }) =>
      done({ kind: "close_pane", session_id: sessionId, pane_id: paneId }),
    resizeSplit: ({ sessionId, direction, beforePaneId, afterPaneId, ratio }) =>
      done({
        kind: "resize_split",
        session_id: sessionId,
        direction,
        before_pane_id: beforePaneId,
        after_pane_id: afterPaneId,
        ratio,
      }),
    focusPane: ({ sessionId, paneId }) =>
      done({ kind: "focus_pane", session_id: sessionId, pane_id: paneId }),
    zoomPane: ({ sessionId, paneId, zoomed }) =>
      done({ kind: "zoom_pane", session_id: sessionId, pane_id: paneId, zoomed }),
    claimPane: ({ sessionId, paneId, mode }) =>
      done({ kind: "claim_pane", session_id: sessionId, pane_id: paneId, mode }),
    async openStream({ sessionId, paneId }) {
      const stream = sessionPanes.get(sessionId)?.get(paneId);
      if (!stream) throw Error("The pane is not attached");
      open(stream);
    },
    floatPane: ({ sessionId, paneId, floating, bounds }) =>
      done({
        kind: "float_pane",
        session_id: sessionId,
        pane_id: paneId,
        floating,
        bounds: bounds ?? null,
      }),
    moveLayer: ({ sessionId, layerId, bounds }) =>
      done({ kind: "move_layer", session_id: sessionId, layer_id: layerId, bounds }),
    movePane: ({ sessionId, paneId, targetPaneId, direction, side }) =>
      done({
        kind: "move_pane",
        session_id: sessionId,
        pane_id: paneId,
        target_pane_id: targetPaneId,
        direction,
        side,
      }),
    minimizeLayer: ({ sessionId, layerId, minimized }) =>
      done({ kind: "minimize_layer", session_id: sessionId, layer_id: layerId, minimized }),
  };

  const write = (stream: string, data: string) =>
    done({ kind: "write", stream_id: stream, data });
  const resize = (stream: string, cols: number, rows: number) =>
    done({ kind: "resize", stream_id: stream, cols, rows });
  const onOutput = (listener: (streamId: string, bytes: Uint8Array) => void) => {
    outputListeners.add(listener);
    return () => {
      outputListeners.delete(listener);
    };
  };
  const onExit = (listener: (streamId: string, code: number | null) => void) => {
    exitListeners.add(listener);
    return () => {
      exitListeners.delete(listener);
    };
  };

  const sessions: TerminalSessionClient = {
    get available() {
      return gate();
    },
    get reason() {
      return gate() ? null : gateReason();
    },
    create: () =>
      Promise.reject(Error("Panes open through the terminal multiplexer, not as sessions")),
    write,
    resize,
    async stop(stream) {
      unfollow(stream);
    },
    onOutput,
    onExit,
    mux,
  };

  return {
    mux,
    sessions,
    probe,
    owns: (stream) => streamSessions.has(stream),
    write,
    resize,
    stop: (stream) => unfollow(stream),
    onOutput,
    onExit,
    async close() {
      ++epoch;
      events?.abort();
      events = undefined;
      pumping?.abort();
      pumping = undefined;
      followed.clear();
      const held = [...sessionPanes.keys()];
      for (const session of held) forgetSession(session);
      if (!held.length) return;
      await Promise.allSettled(
        held.map((session) => transport.command({ kind: "detach", session_id: session })),
      );
    },
    dispose() {
      closed = true;
      ++epoch;
      events?.abort();
      events = undefined;
      pumping?.abort();
      pumping = undefined;
      followed.clear();
      viewListeners.clear();
      outputListeners.clear();
      exitListeners.clear();
    },
  };
}

function pause(signal: AbortSignal, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted) finish();
  });
}
