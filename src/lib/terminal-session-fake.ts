import type { TerminalMuxClient } from "./mux/mux-types";

export type TerminalSessionSummary = {
  sessionId: string;
  status?: string;
};

/**
 * `auto` (the default) starts a shell whenever a terminal view has none.
 * `explicit` starts one only for Open Terminal, New Terminal, the ribbon or
 * the view's Start action; restored and seeded views wait (LPT-045).
 */
export type TerminalLaunchPolicy = "auto" | "explicit";

export type TerminalSessionClient = {
  available: boolean;
  reason: string | null;
  /** When views start shells (LPT-045); `auto` when omitted. */
  launch?: TerminalLaunchPolicy;
  /**
   * Re-follow a retained session after the renderer restarts (LPT-046). The
   * client replays the output it retains, then live output, through
   * `onOutput`; the panel subscribes first. Resolves `false` when the session
   * is gone. Without it the panel probes a restored session with `resize`.
   */
  attach?(sessionId: string): Promise<boolean>;
  create(options?: {
    cols?: number;
    rows?: number;
    cwd?: string;
    shell?: string;
    workspace?: string;
  }): Promise<TerminalSessionSummary>;
  write(sessionId: string, data: string): Promise<void>;
  resize(sessionId: string, cols: number, rows: number): Promise<void>;
  stop(sessionId: string): Promise<void>;
  onOutput(listener: (sessionId: string, bytes: Uint8Array) => void): () => void;
  onExit(listener: (sessionId: string, code: number | null) => void): () => void;
  /**
   * Optional provider-neutral multiplexer (LPT-019). Mux panes reuse
   * `write`, `resize`, `onOutput`, and `onExit`, keyed by `MuxPane.streamId`.
   */
  mux?: TerminalMuxClient;
};

export function createFakeTerminalSessionClient(): TerminalSessionClient {
  const outputListeners = new Set<(sessionId: string, bytes: Uint8Array) => void>();
  let nextId = 1;
  return {
    available: true,
    reason: null,
    async create() {
      return { sessionId: `fake-${nextId++}`, status: "running" };
    },
    async write(sessionId, data) {
      const bytes = new TextEncoder().encode(data);
      for (const listener of outputListeners) listener(sessionId, bytes);
    },
    async resize() {},
    async stop() {},
    onOutput(listener) {
      outputListeners.add(listener);
      return () => outputListeners.delete(listener);
    },
    onExit() {
      return () => {};
    },
  };
}
