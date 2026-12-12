import type { TerminalSessionClient } from "../terminal-session-fake";
import {
  containsPane,
  findSplitBetween,
  findWindowOfPane,
  FULL_WINDOW_RECT,
  insertSplit,
  layoutRects,
  paneIds,
  removePane,
  setSplitRatio,
} from "./mux-layout";
import type {
  MuxDirection,
  MuxLayer,
  MuxLocation,
  MuxNode,
  MuxOwnership,
  MuxPane,
  MuxPaneKind,
  MuxPaneProgram,
  MuxRect,
  MuxSessionView,
  MuxViewChangedEvent,
  MuxWindow,
  TerminalMuxClient,
  TerminalMuxHosts,
} from "./mux-types";

export const FAKE_MUX_PROVIDER = "fake-mux";
const WINDOW_RECT: MuxRect = FULL_WINDOW_RECT;

export type FakeMuxPaneSpec =
  | string
  | {
      label: string;
      kind?: MuxPaneKind;
      remote?: boolean;
      ownership?: MuxOwnership;
      size?: { cols: number; rows: number } | null;
      attachable?: boolean;
    };

export type FakeMuxLayoutSpec =
  | FakeMuxPaneSpec
  | {
      direction: MuxDirection;
      ratio?: number;
      before: FakeMuxLayoutSpec;
      after: FakeMuxLayoutSpec;
    };

export type FakeMuxWindowSpec = {
  label: string;
  layout: FakeMuxLayoutSpec;
  /** Pane label to zoom. */
  zoomed?: string;
  /** Pane label to focus; defaults to the first pane. */
  focused?: string;
  floating?: Array<{
    layout: FakeMuxLayoutSpec;
    bounds?: MuxRect;
    minimized?: boolean;
  }>;
};

export type FakeMuxSessionSpec = {
  sessionId?: string;
  label: string;
  windows: FakeMuxWindowSpec[];
  activeWindow?: number;
};

export type FakeMuxCall = { method: string; request: unknown };

export type FakeMuxControl = {
  readonly calls: FakeMuxCall[];
  /** Stream resizes sent through the session client. */
  readonly resizes: ReadonlyArray<{ streamId: string; cols: number; rows: number }>;
  seedSession(spec: FakeMuxSessionSpec): MuxSessionView;
  /** Current provider view (a deep copy). */
  snapshot(sessionId: string): MuxSessionView;
  /** Change provider state as another client would, bumping the revision. */
  mutate(sessionId: string, change: (view: MuxSessionView) => void): void;
  /** Emit a revision event without changing state, e.g. a replayed event. */
  emitRevision(sessionId: string, revision: number): void;
  /**
   * Set a pane's program as a provider would after a process or status
   * event, and emit one pane program event without a layout revision
   * (LPT-038). Without `version`, the next version is used.
   */
  setProgram(
    sessionId: string,
    paneId: string,
    program: (Omit<MuxPaneProgram, "version"> & { version?: number }) | null,
  ): MuxPaneProgram | null;
  /** Emit a pane program event without changing provider state. */
  emitProgram(sessionId: string, paneId: string, program: MuxPaneProgram | null): void;
  /** The pane's process exits; the provider drops the pane. */
  exitPane(sessionId: string, paneId: string, code?: number | null): void;
  closeSession(sessionId: string): void;
  paneIdByLabel(sessionId: string, label: string): string;
  setAvailable(available: boolean, reason?: string | null): void;
  /** The next call of `method` rejects with `message`. */
  failNext(method: keyof TerminalMuxClient, message?: string): void;
  /** Hold `method` replies until `release()`; returns the release function. */
  hold(method: keyof TerminalMuxClient): () => void;
};

export type FakeMuxTerminalClient = {
  client: TerminalSessionClient & { mux: TerminalMuxClient };
  mux: TerminalMuxClient;
  control: FakeMuxControl;
};

const DEFAULT_FLOATING_BOUNDS: MuxRect = { x: 0.5, y: 0.1, width: 0.42, height: 0.35 };

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * In-memory mux provider plus pane streams for tests and Storybook.
 * `openStream` replays a screen (by default the pane label and a prompt);
 * writes echo back as output.
 */
export function createFakeMuxTerminalClient(
  options: {
    greet?: boolean;
    /** Initial screen bytes for a pane; may contain ANSI escape sequences. */
    screen?: (pane: MuxPane) => string;
    /**
     * Shell behind each pane: maps typed input to output, given the pane's
     * current column count. Without it, writes echo back unchanged.
     */
    respond?: (pane: MuxPane, data: string, cols: number) => string;
    /** Where this fake's own Rex runs, and its host ID (LPT-036). */
    location?: MuxLocation | null;
    rexHostId?: string | null;
    /** Optional Rex hosts capability, e.g. from `createFakeMuxHosts`. */
    hosts?: TerminalMuxHosts;
  } = {},
): FakeMuxTerminalClient {
  const greet = options.greet ?? true;
  const screen = options.screen ?? ((pane: MuxPane) => `${pane.label}\r\n$ `);
  const sessions = new Map<string, MuxSessionView>();
  const attached = new Set<string>();
  const viewListeners = new Set<(event: MuxViewChangedEvent) => void>();
  const outputListeners = new Set<(streamId: string, bytes: Uint8Array) => void>();
  const exitListeners = new Set<(streamId: string, code: number | null) => void>();
  const calls: FakeMuxCall[] = [];
  const resizes: Array<{ streamId: string; cols: number; rows: number }> = [];
  const failures = new Map<string, string>();
  const holds = new Map<string, Promise<void>>();
  let available = true;
  let reason: string | null = null;
  let counter = 1;
  let programVersion = 1;
  const nextId = (prefix: string) => `${prefix}-${counter++}`;
  const encoder = new TextEncoder();

  const emitOutput = (streamId: string, text: string) => {
    const bytes = encoder.encode(text);
    for (const listener of outputListeners) listener(streamId, bytes);
  };

  const emitView = (event: MuxViewChangedEvent) => {
    for (const listener of [...viewListeners]) listener(event);
  };

  const requireSession = (sessionId: string): MuxSessionView => {
    const view = sessions.get(sessionId);
    if (!view) throw new Error(`Mux session ${sessionId} is unavailable`);
    return view;
  };

  const relayout = (view: MuxSessionView) => {
    for (const window of view.windows) {
      for (const layer of window.layers) {
        layer.root = layoutRects(layer.root, layer.bounds ?? WINDOW_RECT);
      }
    }
  };

  const commit = (view: MuxSessionView) => {
    view.revision += 1;
    relayout(view);
    emitView({ sessionId: view.sessionId, revision: view.revision });
  };

  const record = async (method: keyof TerminalMuxClient, request: unknown) => {
    calls.push({ method, request: clone(request) });
    const hold = holds.get(method);
    if (hold) await hold;
    const failure = failures.get(method);
    if (failure !== undefined) {
      failures.delete(method);
      throw new Error(failure);
    }
    if (!available) throw new Error(reason ?? "Mux provider unavailable");
  };

  const createPane = (
    view: MuxSessionView,
    spec: FakeMuxPaneSpec,
  ): MuxNode => {
    const options = typeof spec === "string" ? { label: spec } : spec;
    const paneId = nextId("pane");
    const kind = options.kind ?? "terminal";
    const attachable = options.attachable ?? kind === "terminal";
    const pane: MuxPane = {
      paneId,
      streamId: attachable ? `stream-${paneId}` : null,
      label: options.label,
      kind,
      remote: options.remote ?? false,
      ownership: options.ownership ?? "self",
      size: options.size ?? null,
    };
    view.panes[paneId] = pane;
    return { type: "pane", paneId, rect: WINDOW_RECT };
  };

  const buildLayout = (
    view: MuxSessionView,
    spec: FakeMuxLayoutSpec,
  ): MuxNode => {
    if (typeof spec === "string" || !("direction" in spec)) {
      return createPane(view, spec);
    }
    return {
      type: "split",
      splitId: nextId("split"),
      direction: spec.direction,
      ratio: spec.ratio ?? 0.5,
      before: buildLayout(view, spec.before),
      after: buildLayout(view, spec.after),
      rect: WINDOW_RECT,
    };
  };

  const labelToPane = (view: MuxSessionView, label?: string) =>
    label
      ? (Object.values(view.panes).find((pane) => pane.label === label)?.paneId ?? null)
      : null;

  const buildWindow = (view: MuxSessionView, spec: FakeMuxWindowSpec): MuxWindow => {
    const base: MuxLayer = {
      layerId: nextId("layer"),
      floating: false,
      bounds: null,
      minimized: false,
      root: buildLayout(view, spec.layout),
    };
    const floating: MuxLayer[] = (spec.floating ?? []).map((layer) => ({
      layerId: nextId("layer"),
      floating: true,
      bounds: layer.bounds ?? DEFAULT_FLOATING_BOUNDS,
      minimized: layer.minimized ?? false,
      root: buildLayout(view, layer.layout),
    }));
    return {
      windowId: nextId("window"),
      label: spec.label,
      focusedPaneId: labelToPane(view, spec.focused) ?? paneIds(base.root)[0] ?? null,
      zoomedPaneId: labelToPane(view, spec.zoomed),
      layers: [base, ...floating],
    };
  };

  const dropPane = (view: MuxSessionView, paneId: string) => {
    const window = findWindowOfPane(view, paneId);
    delete view.panes[paneId];
    if (!window) return;
    window.layers = window.layers.flatMap((layer) => {
      const root = removePane(layer.root, paneId);
      return root ? [{ ...layer, root }] : [];
    });
    if (window.zoomedPaneId === paneId) window.zoomedPaneId = null;
    if (window.focusedPaneId === paneId) {
      window.focusedPaneId = window.layers[0] ? paneIds(window.layers[0].root)[0] ?? null : null;
    }
    if (!window.layers.some((layer) => !layer.floating)) {
      for (const layer of window.layers) {
        for (const id of paneIds(layer.root)) delete view.panes[id];
      }
      view.windows = view.windows.filter((entry) => entry !== window);
      if (view.activeWindowId === window.windowId) {
        view.activeWindowId = view.windows[0]?.windowId ?? null;
      }
    }
  };

  const paneByStream = (streamId: string) => {
    for (const view of sessions.values()) {
      const pane = Object.values(view.panes).find((entry) => entry.streamId === streamId);
      if (pane) return { view, pane };
    }
    return null;
  };

  /** The label each session started with; an empty rename restores it. */
  const defaultLabels = new Map<string, string>();
  const seedSession = (spec: FakeMuxSessionSpec): MuxSessionView => {
    const view: MuxSessionView = {
      provider: FAKE_MUX_PROVIDER,
      sessionId: spec.sessionId ?? nextId("session"),
      revision: 1,
      label: spec.label,
      activeWindowId: null,
      windows: [],
      panes: {},
    };
    defaultLabels.set(view.sessionId, spec.label);
    view.windows = spec.windows.map((window) => buildWindow(view, window));
    view.activeWindowId = view.windows[spec.activeWindow ?? 0]?.windowId ?? null;
    relayout(view);
    sessions.set(view.sessionId, view);
    return clone(view);
  };

  const mux: TerminalMuxClient = {
    provider: FAKE_MUX_PROVIDER,
    location: options.location ?? null,
    rexHostId: options.rexHostId ?? null,
    ...(options.hosts ? { hosts: options.hosts } : {}),
    get available() {
      return available;
    },
    get reason() {
      return reason;
    },
    async listSessions() {
      await record("listSessions", {});
      return [...sessions.values()].map((view) => {
        const programs = Object.fromEntries(
          Object.values(view.panes).flatMap((pane) =>
            pane.program ? [[pane.paneId, clone(pane.program)]] : [],
          ),
        );
        return {
          sessionId: view.sessionId,
          label: view.label,
          windowCount: view.windows.length,
          ...(Object.keys(programs).length ? { programs } : {}),
        };
      });
    },
    async createSession(options = {}) {
      await record("createSession", options);
      const view = seedSession({
        label: options.label ?? `Session ${sessions.size + 1}`,
        windows: [{ label: "shell", layout: "shell" }],
      });
      return { sessionId: view.sessionId, label: view.label, windowCount: 1 };
    },
    async attach(sessionId) {
      await record("attach", { sessionId });
      attached.add(sessionId);
      return clone(requireSession(sessionId));
    },
    async detach(sessionId) {
      await record("detach", { sessionId });
      attached.delete(sessionId);
    },
    async view(sessionId) {
      await record("view", { sessionId });
      return clone(requireSession(sessionId));
    },
    onViewChanged(listener) {
      viewListeners.add(listener);
      return () => {
        viewListeners.delete(listener);
      };
    },
    async newWindow(request) {
      await record("newWindow", request);
      const view = requireSession(request.sessionId);
      const window = buildWindow(view, { label: request.label ?? "shell", layout: "shell" });
      view.windows.push(window);
      view.activeWindowId = window.windowId;
      commit(view);
      return { windowId: window.windowId };
    },
    async moveWindow(request) {
      await record("moveWindow", request);
      const source = requireSession(request.sessionId);
      const destination = requireSession(request.toSessionId);
      const window = source.windows.find((item) => item.windowId === request.windowId);
      if (!window) throw new Error("Window is unavailable");
      const rest = destination.windows.filter((item) => item !== window);
      const index = request.beforeWindowId === undefined ? rest.length :
        rest.findIndex((item) => item.windowId === request.beforeWindowId);
      if (index < 0) throw new Error("Destination anchor is unavailable");
      rest.splice(index, 0, window);
      if (source !== destination) {
        source.windows = source.windows.filter((item) => item !== window);
        if (source.activeWindowId === window.windowId)
          source.activeWindowId = source.windows[0]?.windowId ?? null;
        for (const layer of window.layers) {
          for (const id of paneIds(layer.root)) {
            const pane = source.panes[id]!;
            if (pane.streamId) pane.streamId = nextId("stream");
            destination.panes[id] = pane;
            delete source.panes[id];
          }
        }
        destination.activeWindowId = window.windowId;
        commit(source);
      }
      destination.windows = rest;
      commit(destination);
    },
    async renameSession(request) {
      await record("renameSession", request);
      const view = requireSession(request.sessionId);
      const label = request.label.trim();
      view.label = label || (defaultLabels.get(view.sessionId) ?? view.sessionId);
      commit(view);
    },
    async renameWindow(request) {
      await record("renameWindow", request);
      const view = requireSession(request.sessionId);
      const window = view.windows.find((entry) => entry.windowId === request.windowId);
      if (!window) throw new Error(`Window ${request.windowId} is unavailable`);
      const label = request.label.trim();
      window.label = label || `Window ${window.windowId.slice(-8)}`;
      commit(view);
    },
    async closeWindow(request) {
      await record("closeWindow", request);
      const view = requireSession(request.sessionId);
      const window = view.windows.find((entry) => entry.windowId === request.windowId);
      if (!window) throw new Error(`Window ${request.windowId} is unavailable`);
      for (const layer of window.layers) {
        for (const id of paneIds(layer.root)) delete view.panes[id];
      }
      view.windows = view.windows.filter((entry) => entry !== window);
      if (view.activeWindowId === window.windowId) {
        view.activeWindowId = view.windows[0]?.windowId ?? null;
      }
      commit(view);
    },
    async split(request) {
      await record("split", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.anchorPaneId);
      if (!window) throw new Error(`Pane ${request.anchorPaneId} is unavailable`);
      const created = createPane(view, "shell");
      const newPaneId = (created as { paneId: string }).paneId;
      window.layers = window.layers.map((layer) => ({
        ...layer,
        root: insertSplit(layer.root, {
          anchorPaneId: request.anchorPaneId,
          newPaneId,
          splitId: nextId("split"),
          direction: request.direction,
          side: request.side,
          ratio: request.ratio,
        }),
      }));
      window.focusedPaneId = newPaneId;
      window.zoomedPaneId = null;
      commit(view);
      return { paneId: newPaneId };
    },
    async closePane(request) {
      await record("closePane", request);
      const view = requireSession(request.sessionId);
      if (!view.panes[request.paneId]) throw new Error(`Pane ${request.paneId} is unavailable`);
      dropPane(view, request.paneId);
      commit(view);
    },
    async resizeSplit(request) {
      await record("resizeSplit", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.beforePaneId);
      if (!window) throw new Error(`Pane ${request.beforePaneId} is unavailable`);
      window.layers = window.layers.map((layer) => {
        const split = findSplitBetween(layer.root, request.beforePaneId, request.afterPaneId);
        return split && split.direction === request.direction
          ? { ...layer, root: setSplitRatio(layer.root, split.splitId, request.ratio) }
          : layer;
      });
      commit(view);
    },
    async focusPane(request) {
      await record("focusPane", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.paneId);
      if (!window || window.focusedPaneId === request.paneId) return;
      window.focusedPaneId = request.paneId;
      commit(view);
    },
    async zoomPane(request) {
      await record("zoomPane", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.paneId);
      if (!window) throw new Error(`Pane ${request.paneId} is unavailable`);
      window.zoomedPaneId = request.zoomed ? request.paneId : null;
      commit(view);
    },
    async floatPane(request) {
      await record("floatPane", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.paneId);
      if (!window) throw new Error(`Pane ${request.paneId} is unavailable`);
      const source = window.layers.find((layer) => containsPane(layer.root, request.paneId))!;
      if (source.floating === request.floating) return;
      const remaining = removePane(source.root, request.paneId);
      if (!request.floating) {
        // Dock beside the focused tiled pane, or the first tiled pane.
        const base = window.layers.find((layer) => !layer.floating)!;
        const anchor =
          window.focusedPaneId && containsPane(base.root, window.focusedPaneId)
            ? window.focusedPaneId
            : paneIds(base.root)[0]!;
        window.layers = window.layers.flatMap((layer) => {
          if (layer === base) {
            return [{
              ...layer,
              root: insertSplit(layer.root, {
                anchorPaneId: anchor,
                newPaneId: request.paneId,
                splitId: nextId("split"),
                direction: "row",
                side: "after",
              }),
            }];
          }
          if (layer !== source) return [layer];
          return remaining ? [{ ...layer, root: remaining }] : [];
        });
        window.focusedPaneId = request.paneId;
        window.zoomedPaneId = null;
        commit(view);
        return;
      }
      if (!remaining && !source.floating) {
        throw new Error("The last pane in a window cannot float");
      }
      window.layers = window.layers.flatMap((layer) => {
        if (layer !== source) return [layer];
        return remaining ? [{ ...layer, root: remaining }] : [];
      });
      window.layers.push({
        layerId: nextId("layer"),
        floating: true,
        bounds: request.bounds ?? DEFAULT_FLOATING_BOUNDS,
        minimized: false,
        root: { type: "pane", paneId: request.paneId, rect: WINDOW_RECT },
      });
      window.focusedPaneId = request.paneId;
      window.zoomedPaneId = null;
      commit(view);
    },
    async moveLayer(request) {
      await record("moveLayer", request);
      const view = requireSession(request.sessionId);
      const layer = view.windows
        .flatMap((window) => window.layers)
        .find((entry) => entry.layerId === request.layerId);
      if (!layer?.floating) throw new Error(`Floating layer ${request.layerId} is unavailable`);
      layer.bounds = { ...request.bounds };
      commit(view);
    },
    async movePane(request) {
      await record("movePane", request);
      const view = requireSession(request.sessionId);
      const window = findWindowOfPane(view, request.paneId);
      if (!window || request.paneId === request.targetPaneId) {
        throw new Error(`Pane ${request.paneId} cannot move there`);
      }
      if (findWindowOfPane(view, request.targetPaneId) !== window) {
        throw new Error(`Pane ${request.targetPaneId} is not in the same window`);
      }
      let layers = window.layers.flatMap((layer) => {
        if (!containsPane(layer.root, request.paneId)) return [layer];
        const root = removePane(layer.root, request.paneId);
        if (root) return [{ ...layer, root }];
        if (!layer.floating) throw new Error("The last tiled pane cannot move into a floating layer");
        return [];
      });
      layers = layers.map((layer) =>
        containsPane(layer.root, request.targetPaneId)
          ? {
              ...layer,
              root: insertSplit(layer.root, {
                anchorPaneId: request.targetPaneId,
                newPaneId: request.paneId,
                splitId: nextId("split"),
                direction: request.direction,
                side: request.side,
              }),
            }
          : layer,
      );
      window.layers = layers;
      window.focusedPaneId = request.paneId;
      window.zoomedPaneId = null;
      commit(view);
    },
    async minimizeLayer(request) {
      await record("minimizeLayer", request);
      const view = requireSession(request.sessionId);
      const window = view.windows.find((entry) =>
        entry.layers.some((layer) => layer.layerId === request.layerId),
      );
      const layer = window?.layers.find((entry) => entry.layerId === request.layerId);
      if (!window || !layer?.floating) {
        throw new Error(`Floating layer ${request.layerId} is unavailable`);
      }
      if (layer.minimized === request.minimized) return;
      layer.minimized = request.minimized;
      if (request.minimized) {
        if (window.focusedPaneId && containsPane(layer.root, window.focusedPaneId)) {
          const base = window.layers.find((entry) => !entry.floating);
          window.focusedPaneId = base ? (paneIds(base.root)[0] ?? null) : null;
        }
        if (window.zoomedPaneId && containsPane(layer.root, window.zoomedPaneId)) {
          window.zoomedPaneId = null;
        }
      } else {
        window.focusedPaneId = paneIds(layer.root)[0] ?? window.focusedPaneId;
      }
      commit(view);
    },
    async openStream(request) {
      await record("openStream", request);
      const pane = requireSession(request.sessionId).panes[request.paneId];
      if (!pane?.streamId) throw new Error(`Pane ${request.paneId} has no stream`);
      if (greet) emitOutput(pane.streamId, screen(pane));
    },
    async claimPane(request) {
      await record("claimPane", request);
      const view = requireSession(request.sessionId);
      const pane = view.panes[request.paneId];
      if (!pane) throw new Error(`Pane ${request.paneId} is unavailable`);
      pane.ownership = request.mode === "take" ? "self" : "none";
      commit(view);
    },
  };

  const client: TerminalSessionClient & { mux: TerminalMuxClient } = {
    get available() {
      return available;
    },
    get reason() {
      return reason;
    },
    async create() {
      throw new Error("The fake mux client creates panes through mux commands");
    },
    async write(streamId, data) {
      const pane = paneByStream(streamId)?.pane;
      if (!pane) throw new Error("Terminal session is unavailable");
      if (!options.respond) {
        emitOutput(streamId, data);
        return;
      }
      const sent = [...resizes].reverse().find((entry) => entry.streamId === streamId);
      const cols = pane.ownership === "other" ? (pane.size?.cols ?? 80) : (sent?.cols ?? 80);
      const reply = options.respond(pane, data, cols);
      if (reply) emitOutput(streamId, reply);
    },
    async resize(streamId, cols, rows) {
      if (!paneByStream(streamId)) throw new Error("Terminal session is unavailable");
      resizes.push({ streamId, cols, rows });
    },
    async stop() {},
    onOutput(listener) {
      outputListeners.add(listener);
      return () => {
        outputListeners.delete(listener);
      };
    },
    onExit(listener) {
      exitListeners.add(listener);
      return () => {
        exitListeners.delete(listener);
      };
    },
    mux,
  };

  const control: FakeMuxControl = {
    calls,
    resizes,
    seedSession,
    snapshot(sessionId) {
      return clone(requireSession(sessionId));
    },
    mutate(sessionId, change) {
      const view = requireSession(sessionId);
      change(view);
      commit(view);
    },
    emitRevision(sessionId, revision) {
      emitView({ sessionId, revision });
    },
    setProgram(sessionId, paneId, program) {
      const view = requireSession(sessionId);
      const pane = view.panes[paneId];
      if (!pane) throw new Error(`Pane ${paneId} is unavailable`);
      const next = program
        ? { ...program, version: program.version ?? ++programVersion }
        : null;
      if (next && next.version > programVersion) programVersion = next.version;
      pane.program = next;
      emitView({ sessionId, revision: view.revision, paneId, program: clone(next) });
      return clone(next);
    },
    emitProgram(sessionId, paneId, program) {
      const view = requireSession(sessionId);
      emitView({ sessionId, revision: view.revision, paneId, program: clone(program) });
    },
    exitPane(sessionId, paneId, code = 0) {
      const view = requireSession(sessionId);
      const streamId = view.panes[paneId]?.streamId;
      if (streamId) for (const listener of exitListeners) listener(streamId, code);
      dropPane(view, paneId);
      commit(view);
    },
    closeSession(sessionId) {
      const view = requireSession(sessionId);
      sessions.delete(sessionId);
      emitView({ sessionId, revision: view.revision + 1, closed: true });
    },
    paneIdByLabel(sessionId, label) {
      const id = labelToPane(requireSession(sessionId), label);
      if (!id) throw new Error(`No pane labelled ${label}`);
      return id;
    },
    setAvailable(next, nextReason = null) {
      available = next;
      reason = next ? null : nextReason;
    },
    failNext(method, message = "Mux command failed") {
      failures.set(method, message);
    },
    hold(method) {
      let release!: () => void;
      holds.set(
        method,
        new Promise<void>((resolve) => {
          release = () => {
            holds.delete(method);
            resolve();
          };
        }),
      );
      return release;
    },
  };

  return { client, mux, control };
}
