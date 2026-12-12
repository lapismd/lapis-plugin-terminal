import { dividerPanes, isNewerView } from "./mux-layout";
import { newerProgram } from "./program-activity";
import type {
  MuxPaneProgram,
  MuxSessionView,
  MuxSplitNode,
  MuxViewChangedEvent,
  TerminalMuxClient,
} from "./mux-types";

type PendingRatio = { ratio: number; baseRevision: number; settled: boolean };

export type MuxSessionChange = {
  sessionId: string;
  /** `null` when the provider closed the session or it became unreachable. */
  view: MuxSessionView | null;
  previous: MuxSessionView | null;
};

/**
 * Latest provider view per attached session (LPT-025). The provider is the
 * source of truth: incoming revisions replace the held view only when newer,
 * a change event refetches the view, and divider ratios stay optimistic only
 * until the provider confirms a newer revision.
 */
export class MuxSessionStore {
  views = $state<Record<string, MuxSessionView>>({});
  /**
   * Programs from pane events, by session then pane (LPT-038). Kept apart
   * from views so a program change never replaces a view or remounts a
   * renderer; `program()` returns the newer of this and the view's copy.
   */
  programs = $state<Record<string, Record<string, MuxPaneProgram>>>({});
  errors = $state<Record<string, string>>({});
  #pending = $state<Record<string, PendingRatio>>({});
  #attached = new Map<string, Promise<MuxSessionView | null>>();
  #fetching = new Map<string, Promise<void>>();
  #dirty = new Set<string>();
  #listeners = new Set<(change: MuxSessionChange) => void>();
  #stopEvents: () => void;

  constructor(readonly client: TerminalMuxClient) {
    this.#stopEvents = client.onViewChanged((event) => this.#onEvent(event));
  }

  get provider(): string {
    return this.client.provider;
  }

  view(sessionId: string): MuxSessionView | null {
    return this.views[sessionId] ?? null;
  }

  /** The newest known program of a pane, by provider version. */
  program(sessionId: string, paneId: string): MuxPaneProgram | null {
    return newerProgram(this.views[sessionId]?.panes[paneId]?.program, this.programs[sessionId]?.[paneId]);
  }

  isAttached(sessionId: string): boolean {
    return this.#attached.has(sessionId);
  }

  attachedSessionIds(): string[] {
    return [...this.#attached.keys()];
  }

  onChange(listener: (change: MuxSessionChange) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Attach once per session; later callers share the first attach. */
  ensureAttached(sessionId: string): Promise<MuxSessionView | null> {
    const existing = this.#attached.get(sessionId);
    if (existing) return existing;
    const attaching = this.client.attach(sessionId).then(
      (view) => {
        this.#accept(view, true);
        return this.view(sessionId);
      },
      (error: unknown) => {
        this.#attached.delete(sessionId);
        this.errors = { ...this.errors, [sessionId]: messageOf(error) };
        throw error;
      },
    );
    this.#attached.set(sessionId, attaching);
    return attaching;
  }

  /** Re-read the provider view, e.g. after a reconnect or failed command. */
  async resync(sessionId: string): Promise<MuxSessionView | null> {
    try {
      const view = await this.client.view(sessionId);
      this.#accept(view, true);
    } catch (error: unknown) {
      this.errors = { ...this.errors, [sessionId]: messageOf(error) };
    }
    return this.view(sessionId);
  }

  /** Forget a session locally. The caller detaches the provider. */
  disown(sessionId: string): void {
    this.#attached.delete(sessionId);
    this.#dirty.delete(sessionId);
    const previous = this.view(sessionId);
    const { [sessionId]: _view, ...views } = this.views;
    const { [sessionId]: _error, ...errors } = this.errors;
    this.views = views;
    this.errors = errors;
    delete this.programs[sessionId];
    this.#pending = Object.fromEntries(
      Object.entries(this.#pending).filter(([key]) => !key.startsWith(`${sessionId}\u0000`)),
    );
    if (previous) this.#emit({ sessionId, view: null, previous });
  }

  ratioFor(sessionId: string, split: MuxSplitNode): number {
    return this.#pending[pendingKey(sessionId, split.splitId)]?.ratio ?? split.ratio;
  }

  /** Local divider preview while dragging. Sends nothing. */
  previewRatio(sessionId: string, split: MuxSplitNode, ratio: number): void {
    const base = this.view(sessionId)?.revision ?? 0;
    this.#pending = {
      ...this.#pending,
      [pendingKey(sessionId, split.splitId)]: { ratio, baseRevision: base, settled: false },
    };
  }

  /** Send a divider ratio to the provider; keep it until confirmed. */
  async commitRatio(sessionId: string, split: MuxSplitNode, ratio: number): Promise<void> {
    const key = pendingKey(sessionId, split.splitId);
    const baseRevision = this.view(sessionId)?.revision ?? 0;
    this.#pending = { ...this.#pending, [key]: { ratio, baseRevision, settled: false } };
    try {
      await this.client.resizeSplit({ sessionId, ...dividerPanes(split), ratio });
    } catch (error: unknown) {
      this.#dropPending(key);
      this.errors = { ...this.errors, [sessionId]: messageOf(error) };
      await this.resync(sessionId);
      return;
    }
    const entry = this.#pending[key];
    if (!entry || entry.ratio !== ratio) return;
    if ((this.view(sessionId)?.revision ?? 0) > entry.baseRevision) {
      this.#dropPending(key);
    } else {
      this.#pending = { ...this.#pending, [key]: { ...entry, settled: true } };
    }
  }

  /** Run a provider command; on failure, record it and resync. */
  async command<T>(sessionId: string, run: (client: TerminalMuxClient) => Promise<T>): Promise<T | null> {
    try {
      return await run(this.client);
    } catch (error: unknown) {
      this.errors = { ...this.errors, [sessionId]: messageOf(error) };
      await this.resync(sessionId);
      return null;
    }
  }

  dispose(): void {
    this.#stopEvents();
    this.#listeners.clear();
  }

  #onEvent(event: MuxViewChangedEvent): void {
    if (!this.#attached.has(event.sessionId)) return;
    if (event.paneId && event.program !== undefined) {
      this.#applyProgram(event.sessionId, event.paneId, event.program);
      return;
    }
    if (event.closed) {
      const previous = this.view(event.sessionId);
      this.disown(event.sessionId);
      if (!previous) this.#emit({ sessionId: event.sessionId, view: null, previous: null });
      return;
    }
    const current = this.view(event.sessionId);
    if (current && event.revision <= current.revision) return;
    void this.#refetch(event.sessionId);
  }

  #refetch(sessionId: string): Promise<void> {
    const inflight = this.#fetching.get(sessionId);
    if (inflight) {
      this.#dirty.add(sessionId);
      return inflight;
    }
    const run = (async () => {
      try {
        do {
          this.#dirty.delete(sessionId);
          const view = await this.client.view(sessionId);
          if (!this.#attached.has(sessionId)) return;
          this.#accept(view, false);
        } while (this.#dirty.has(sessionId));
      } catch (error: unknown) {
        this.errors = { ...this.errors, [sessionId]: messageOf(error) };
      } finally {
        this.#fetching.delete(sessionId);
      }
    })();
    this.#fetching.set(sessionId, run);
    return run;
  }

  #accept(view: MuxSessionView, allowSameRevision: boolean): void {
    const previous = this.view(view.sessionId);
    const newer =
      isNewerView(previous, view) ||
      (allowSameRevision && previous?.revision === view.revision);
    if (!newer) return;
    this.views = { ...this.views, [view.sessionId]: view };
    if (this.errors[view.sessionId]) {
      const { [view.sessionId]: _error, ...errors } = this.errors;
      this.errors = errors;
    }
    const prefix = `${view.sessionId}\u0000`;
    const remaining = Object.entries(this.#pending).filter(
      ([key, entry]) =>
        !key.startsWith(prefix) || !entry.settled || view.revision <= entry.baseRevision,
    );
    if (remaining.length !== Object.keys(this.#pending).length) {
      this.#pending = Object.fromEntries(remaining);
    }
    this.#emit({ sessionId: view.sessionId, view, previous });
  }

  /** Keeps a pane's program only when newer than what is held. */
  #applyProgram(sessionId: string, paneId: string, program: MuxPaneProgram | null): void {
    const held = this.programs[sessionId];
    if (!program) {
      if (held?.[paneId]) delete held[paneId];
      return;
    }
    const current = this.program(sessionId, paneId);
    if (current && current.version >= program.version) return;
    if (held) held[paneId] = program;
    else this.programs[sessionId] = { [paneId]: program };
  }

  #dropPending(key: string): void {
    const { [key]: _entry, ...rest } = this.#pending;
    this.#pending = rest;
  }

  #emit(change: MuxSessionChange): void {
    for (const listener of [...this.#listeners]) listener(change);
  }
}

function pendingKey(sessionId: string, splitId: string): string {
  return `${sessionId}\u0000${splitId}`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
