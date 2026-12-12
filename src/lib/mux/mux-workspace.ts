import type { TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalSessionClient } from "../terminal-session-fake";
import type { TerminalMuxPlacement, TerminalPluginSettings } from "../terminal-settings";
import { muxWindowTitle, planLeafSync } from "./mux-layout";
import type { MuxConfirmRequest, MuxRenderContext } from "./mux-render-context";
import { MuxSessionStore, type MuxSessionChange } from "./mux-session-store.svelte";
import type { MuxSessionView, TerminalMuxClient } from "./mux-types";
import type { TerminalMuxViewState } from "./mux-view-type";

/** A loaded `terminal-mux` leaf as the coordinator sees it. */
export type MuxWindowLeaf = {
  readonly active?: boolean;
  readonly muxState: TerminalMuxViewState;
  /** Detach the owning leaf. MUST NOT send provider commands. */
  select(state: TerminalMuxViewState): void;
  close(): void;
  reveal(): Promise<void>;
};

export type MuxWorkspaceHost = {
  sessions(): TerminalSessionClient;
  /**
   * The added Rex host this workspace mirrors, with its client (LPT-037).
   * Without it, the workspace mirrors `sessions().mux`.
   */
  remote?: { hostId: string; client(): TerminalMuxClient | null };
  settings(): TerminalPluginSettings;
  workspaceTabs(): boolean;
  activeView?(): MuxWindowLeaf | undefined;
  createRenderer(): Promise<TerminalRenderer>;
  /** Open a new leaf at `placement` with `terminal-mux` state. */
  openLeaf(state: TerminalMuxViewState, placement: TerminalMuxPlacement): Promise<void>;
  commitLayout(operation: string): void;
  /** Destructive-action confirmation for pane and window close controls. */
  confirm?(request: MuxConfirmRequest): Promise<boolean>;
  /** Defer the last-leaf detach check so a leaf move does not detach. */
  defer?(run: () => void): void;
};

/**
 * Keeps `terminal-mux` leaves in step with provider windows (LPT-023,
 * LPT-026). Normally each leaf selects its own window. The workspace-tabs
 * preference mirrors each provider window into an individual Lapis leaf. Closing the last leaf for a session
 * detaches and disowns it; it never destroys provider state.
 */
export class MuxWorkspace {
  #store: MuxSessionStore | null = null;
  #stopStore: (() => void) | null = null;
  #leaves = new Map<string, Set<MuxWindowLeaf>>();
  #opening = new Map<string, Promise<void>>();
  #transferring = new Map<MuxWindowLeaf, string>();
  #openAll = new Set<string>();
  #pendingDetach = new Set<string>();

  constructor(private readonly host: MuxWorkspaceHost) {}

  get mux(): TerminalMuxClient | null {
    if (this.host.remote) return this.host.remote.client();
    return this.host.sessions().mux ?? null;
  }

  /** The added Rex host this workspace mirrors, or null for the host's own Rex. */
  get hostId(): string | null {
    return this.host.remote?.hostId ?? null;
  }

  #state(provider: string, sessionId: string, windowId: string): TerminalMuxViewState {
    const hostId = this.hostId;
    return hostId ? { provider, sessionId, windowId, hostId } : { provider, sessionId, windowId };
  }

  get available(): boolean {
    return Boolean(this.mux?.available);
  }

  /** Store for the current mux client; rebuilt when the host client changes. */
  store(): MuxSessionStore | null {
    const mux = this.mux;
    if (!mux) {
      this.#dropStore();
      return null;
    }
    if (this.#store?.client !== mux) {
      this.#dropStore();
      this.#store = new MuxSessionStore(mux);
      this.#stopStore = this.#store.onChange((change) => this.#onChange(change));
      for (const sessionId of this.#leaves.keys()) {
        void this.#store.ensureAttached(sessionId).catch(() => {});
      }
    }
    return this.#store;
  }

  context(origin?: MuxWindowLeaf): MuxRenderContext | null {
    const store = this.store();
    if (!store) return null;
    return {
      store,
      sessions: this.host.sessions(),
      createRenderer: () => this.host.createRenderer(),
      claimMode: () => this.host.settings().rexClaimMode,
      confirm: this.host.confirm ? (request) => this.host.confirm!(request) : undefined,
      attachSession: async (sessionId) => {
        await this.attachSession(sessionId, origin);
      },
      createSession: async (label) => {
        await this.createSession(label, origin);
      },
      revealWindow: (sessionId, windowId) => this.revealWindow(sessionId, windowId, origin),
    };
  }

  /** Create a session with the shell settings, named when `label` is set. */
  async createSession(label?: string, origin?: MuxWindowLeaf): Promise<MuxSessionView | null> {
    const mux = this.mux;
    if (!mux) throw new Error("Terminal multiplexer is unavailable");
    const settings = this.host.settings();
    const name = label?.trim();
    // A vault path names this machine, not an added host (LPT-037).
    const created = await mux.createSession({
      ...(name ? { label: name } : {}),
      ...(settings.shell ? { shell: settings.shell } : {}),
      ...(settings.cwd && !this.hostId ? { cwd: settings.cwd } : {}),
    });
    return this.attachSession(created.sessionId, origin);
  }

  /** Keep the originating leaf alive while updates remove the last source window. */
  async transferWindow(origin: MuxWindowLeaf, destination: string): Promise<void> {
    const store = this.store();
    if (!store?.client.moveWindow || this.#transferring.has(origin)) return;
    const {sessionId, windowId} = origin.muxState;
    if (sessionId === destination) return;
    this.#transferring.set(origin, destination);
    try {
      await store.ensureAttached(destination);
      await store.client.moveWindow({sessionId, windowId, toSessionId: destination});
      await store.resync(destination);
      if (this.#store === store && (this.host.workspaceTabs() || this.leavesOf(sessionId).includes(origin)))
        await this.revealWindow(destination, windowId, origin);
    } finally {
      this.#transferring.delete(origin);
      if (this.#store === store) {
        if (this.leavesOf(sessionId).length) await store.resync(sessionId);
        const destinationInUse = this.#leaves.has(destination) || [...this.#transferring.values()].includes(destination);
        if (!destinationInUse && store.isAttached(destination)) this.#release(destination);
      }
    }
  }

  /** Reveal the leaf showing `windowId`, opening one when none does. */
  async revealWindow(sessionId: string, windowId: string, origin?: MuxWindowLeaf): Promise<void> {
    if (!this.host.workspaceTabs()) {
      const store = this.store();
      if (!store) return;
      await store.ensureAttached(sessionId);
      if (!store.view(sessionId)?.windows.some((tab) => tab.windowId === windowId)) {
        const updated = await store.resync(sessionId);
        if (!updated?.windows.some((tab) => tab.windowId === windowId)) return;
      }
      let target = origin ?? this.host.activeView?.() ?? this.leavesOf(sessionId)[0];
      if (!target) {
        await this.#openWindow(store.provider, sessionId, windowId);
        target = this.leavesOf(sessionId)[0];
      }
      if (target) {
        target.select(this.#state(store.provider, sessionId, windowId));
        if (!target.active) await target.reveal();
        this.host.commitLayout("select-terminal-mux-tab");
      }
      return;
    }
    const existing = this.leavesOf(sessionId).find(
      (leaf) => leaf.muxState.windowId === windowId,
    );
    if (existing) {
      await existing.reveal();
      return;
    }
    const provider = this.store()?.provider;
    if (!provider) return;
    await this.#openWindow(provider, sessionId, windowId);
    this.host.commitLayout("open-terminal-mux-window");
    const opened = this.leavesOf(sessionId).find(
      (leaf) => leaf.muxState.windowId === windowId,
    );
    await opened?.reveal();
  }

  #openWindow(provider: string, sessionId: string, windowId: string): Promise<void> {
    const key = JSON.stringify([provider, sessionId, this.host.workspaceTabs() ? windowId : null]);
    const pending = this.#opening.get(key);
    if (pending) return pending;
    const opening = this.host.openLeaf(this.#state(provider, sessionId, windowId), this.host.settings().rexPlacement)
      .finally(() => this.#opening.delete(key));
    this.#opening.set(key, opening);
    return opening;
  }

  leavesOf(sessionId: string): MuxWindowLeaf[] {
    return [...(this.#leaves.get(sessionId) ?? [])];
  }

  /** Attach a session and open one leaf per window in provider order. */
  async attachSession(sessionId: string, origin?: MuxWindowLeaf): Promise<MuxSessionView | null> {
    const store = this.store();
    if (!store) throw new Error(this.mux?.reason ?? "Terminal multiplexer is unavailable");
    if (!this.host.workspaceTabs()) {
      await store.ensureAttached(sessionId);
      const view = store.view(sessionId);
      const id = view?.activeWindowId ?? view?.windows[0]?.windowId;
      if (id) await this.revealWindow(sessionId, id, origin);
      return view;
    }
    if (store.isAttached(sessionId)) {
      const current = store.view(sessionId);
      if (current) await this.#sync(current, null);
      return current;
    }
    this.#openAll.add(sessionId);
    try {
      return await store.ensureAttached(sessionId);
    } finally {
      this.#openAll.delete(sessionId);
    }
  }

  /** A `terminal-mux` view loaded, including from a restored layout. */
  register(leaf: MuxWindowLeaf): void {
    const { sessionId } = leaf.muxState;
    this.#pendingDetach.delete(sessionId);
    let set = this.#leaves.get(sessionId);
    if (!set) this.#leaves.set(sessionId, (set = new Set()));
    set.add(leaf);
    const store = this.store();
    if (!store || store.provider !== leaf.muxState.provider) return;
    if (store.isAttached(sessionId)) {
      const view = store.view(sessionId);
      if (view) void this.#sync(view, view);
      return;
    }
    void store.ensureAttached(sessionId).catch((error: unknown) => {
      // A restored leaf whose session is gone closes itself (LPT-023).
      if (isGone(error)) this.#closeAll(sessionId, "close-terminal-mux-window");
    });
  }

  unregister(leaf: MuxWindowLeaf): void {
    const { sessionId } = leaf.muxState;
    const set = this.#leaves.get(sessionId);
    if (!set?.delete(leaf)) return;
    if (set.size > 0) return;
    this.#leaves.delete(sessionId);
    this.#pendingDetach.add(sessionId);
    const check = () => {
      if (!this.#pendingDetach.delete(sessionId)) return;
      if (this.#leaves.has(sessionId)) return;
      this.#release(sessionId);
    };
    (this.host.defer ?? ((run) => setTimeout(run, 0)))(check);
  }

  dispose(): void {
    for (const sessionId of this.#leaves.keys()) this.#release(sessionId);
    this.#leaves.clear();
    this.#dropStore();
  }

  #release(sessionId: string): void {
    const store = this.#store;
    if (!store) return;
    const attached = store.isAttached(sessionId);
    store.disown(sessionId);
    if (attached) void store.client.detach(sessionId).catch(() => {});
  }

  #dropStore(): void {
    this.#stopStore?.();
    this.#stopStore = null;
    this.#store?.dispose();
    this.#store = null;
  }

  #onChange(change: MuxSessionChange): void {
    if (!change.view) {
      if (change.previous || this.#leaves.has(change.sessionId)) {
        this.#closeAll(change.sessionId, "close-terminal-mux-session");
      }
      return;
    }
    const explicit = this.#openAll.has(change.sessionId);
    void this.#sync(change.view, explicit ? null : (change.previous ?? change.view));
  }

  async #sync(view: MuxSessionView, previous: MuxSessionView | null): Promise<void> {
    const leaves = this.leavesOf(view.sessionId);
    if (!this.host.workspaceTabs()) {
      const nextId = view.activeWindowId ?? view.windows[0]?.windowId;
      const follow = this.host.settings().rexFollowActiveWindow && previous &&
        view.activeWindowId !== previous.activeWindowId;
      let changed = false;
      for (const leaf of leaves) {
        if (this.#transferring.has(leaf)) continue;
        const id = leaf.muxState.windowId;
        const oldTitle = muxWindowTitle(previous, id);
        if (!nextId) leaf.close();
        else if (follow || !view.windows.some((tab) => tab.windowId === leaf.muxState.windowId))
          leaf.select(this.#state(view.provider, view.sessionId, nextId));
        changed ||= !nextId || id !== leaf.muxState.windowId || oldTitle !== muxWindowTitle(view, leaf.muxState.windowId);
      }
      if (changed) this.host.commitLayout("sync-terminal-mux-tabs");
      return;
    }
    const plan = planLeafSync(
      view.windows.map((window) => window.windowId),
      leaves.map((leaf) => leaf.muxState.windowId),
      previous ? previous.windows.map((window) => window.windowId) : null,
    );
    // A restored layout can contain only the window that just closed. Reveal
    // its provider-selected successor before unregistering the last leaf.
    if (view.activeWindowId && leaves.some(leaf => leaf.active && plan.close.includes(leaf.muxState.windowId))) {
      await this.revealWindow(view.sessionId, view.activeWindowId);
    }
    let changed = false;
    for (const leaf of leaves) {
      if (plan.close.includes(leaf.muxState.windowId)) {
        leaf.close();
        changed = true;
      }
    }
    for (const windowId of plan.open) {
      if (!this.leavesOf(view.sessionId).some(leaf => leaf.muxState.windowId === windowId)) await this.#openWindow(view.provider, view.sessionId, windowId);
      changed = true;
    }
    if (changed || (leaves.length && view.label !== previous?.label)) this.host.commitLayout("sync-terminal-mux-windows");
    const follow =
      previous === null ||
      (this.host.settings().rexFollowActiveWindow &&
        previous.activeWindowId !== view.activeWindowId);
    if (follow && view.activeWindowId) {
      const target = this.leavesOf(view.sessionId).find(
        (leaf) => leaf.muxState.windowId === view.activeWindowId,
      );
      await target?.reveal();
    }
  }

  #closeAll(sessionId: string, operation: string): void {
    const leaves = this.leavesOf(sessionId);
    if (leaves.length === 0) return;
    for (const leaf of leaves) leaf.close();
    this.host.commitLayout(operation);
  }
}

function isGone(error: unknown): boolean {
  return error instanceof Error && /unavailable|not found|closed|no such/i.test(error.message);
}
