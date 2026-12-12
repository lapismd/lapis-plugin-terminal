/**
 * Provider-neutral terminal multiplexer contract (LPT-020).
 *
 * A mux provider (for example a Rex host adapter) owns sessions, windows,
 * split layouts, and pane processes. The plugin renders the latest view and
 * sends every layout action back to the provider as a command; it never
 * mutates layout locally (LPT-025). Pane I/O keeps using the owning
 * `TerminalSessionClient` `write`, `resize`, `onOutput`, and `onExit`, keyed
 * by `MuxPane.streamId`.
 */

/** `row` places children side by side; `column` stacks them. */
export type MuxDirection = "row" | "column";

/** Which side of the anchor pane a split places the new pane. */
export type MuxSplitSide = "before" | "after";

/** Which client controls a pane's size. */
export type MuxOwnership = "self" | "other" | "none";

export type MuxPaneKind = "terminal" | "unsupported";

/** `take` claims size control for this client; `release` gives it back. */
export type MuxClaimMode = "take" | "release";

/**
 * A rectangle as fractions of the window: `x`, `y`, `width`, and `height`
 * are all in 0..1. Cell sizes come from `MuxPane.size`, not from rects.
 */
export type MuxRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MuxPaneNode = {
  type: "pane";
  paneId: string;
  rect: MuxRect;
};

export type MuxSplitNode = {
  type: "split";
  splitId: string;
  direction: MuxDirection;
  /** Share of the split given to `before`, between 0 and 1. */
  ratio: number;
  before: MuxNode;
  after: MuxNode;
  rect: MuxRect;
};

export type MuxNode = MuxPaneNode | MuxSplitNode;

export type MuxLayer = {
  layerId: string;
  floating: boolean;
  /** Floating position as window fractions; `null` for the tiled layer. */
  bounds: MuxRect | null;
  minimized: boolean;
  root: MuxNode;
};

export type MuxWindow = {
  windowId: string;
  label: string;
  focusedPaneId: string | null;
  zoomedPaneId: string | null;
  /** The first non-floating layer is the tiled base layout. */
  layers: MuxLayer[];
};

export type MuxPane = {
  paneId: string;
  /** Stream id for `TerminalSessionClient` I/O; `null` when not attachable. */
  streamId: string | null;
  label: string;
  kind: MuxPaneKind;
  /**
   * The pane runs on another host, so its files are not the provider's.
   * It still streams when it has a `streamId`.
   */
  remote: boolean;
  ownership: MuxOwnership;
  /** Cell size the controlling client set; letterboxes foreign panes. */
  size?: { cols: number; rows: number } | null;
  /** What runs in the terminal and what it reports, once known (LPT-038). */
  program?: MuxPaneProgram | null;
};

/**
 * A process as the provider describes it. Rex reports the executable's file
 * `name`, its resolved `path`, the `invokedPath` it was started through,
 * `argv0`, and for interpreters the `script` they run (LPT-038).
 */
export type MuxProcess = {
  name: string;
  path?: string;
  invokedPath?: string;
  argv0?: string;
  script?: string;
};

/** What a program says it is doing (OSC 7501). */
export type MuxProgramState = "idle" | "working" | "done" | "blocked" | "error";

/** What a blocked program waits for. */
export type MuxBlockedKind = "permission" | "question" | "auth";

/**
 * One program status record. `title` and `message` come from the program:
 * they are untrusted plain text and MUST NOT be rendered as markup.
 */
export type MuxStatusRecord = {
  /** `""` for the root record; `/` separates a parent from a child. */
  id: string;
  state: MuxProgramState;
  kind?: MuxBlockedKind;
  /** Percent, 0..100. */
  progress?: number;
  app?: string;
  /** `app`, or the nearest parent record's. */
  effectiveApp?: string;
  title?: string;
  message?: string;
  updatedAt: string;
  /** The foreground process when the report arrived. */
  owner?: { pid: number; name: string };
};

/** Provider-reported facts about one terminal's program (LPT-038). */
export type MuxPaneProgram = {
  /** Increases with every change; keep the highest version seen. */
  version: number;
  foreground?: MuxProcess;
  /** The foreground process's ancestors, nearest first. */
  ancestors?: MuxProcess[];
  title?: string;
  /** Root first, each parent before its children. */
  statuses?: MuxStatusRecord[];
  exit?: { exitCode: number; error?: string };
  /** The provider has read the foreground process. */
  processKnown?: boolean;
  /** The provider's multiplexer cannot report program status. */
  statusUnsupported?: boolean;
};

export type MuxSessionView = {
  provider: string;
  sessionId: string;
  /** Monotonic layout revision. Older revisions MUST be dropped. */
  revision: number;
  label: string;
  activeWindowId: string | null;
  /** Windows in provider order. */
  windows: MuxWindow[];
  panes: Record<string, MuxPane>;
};

export type MuxSessionSummary = {
  sessionId: string;
  label: string;
  windowCount: number;
  attachedClients?: number;
  /** Known programs of the session's terminals by pane ID (LPT-040). */
  programs?: Record<string, MuxPaneProgram>;
};

export type MuxViewChangedEvent = {
  sessionId: string;
  revision: number;
  /** The provider destroyed the session. */
  closed?: boolean;
  /**
   * With `program`, one terminal's program changed. The event carries the
   * whole new program; the layout did not change and needs no refetch.
   */
  paneId?: string;
  program?: MuxPaneProgram | null;
};

export type MuxCreateSessionOptions = {
  label?: string;
  cols?: number;
  rows?: number;
  cwd?: string;
  shell?: string;
};

/** Where a client's own Rex runs (LPT-036). */
export type MuxLocation = "local" | "forwarded";

/** Why an added Rex host is not reachable. Each code has fixed text. */
export type MuxHostProblem =
  | "credentials_locked"
  | "host_key_unknown"
  | "host_key_changed"
  | "auth_failed"
  | "unreachable"
  | "rex_unavailable";

export type MuxHostStatus = {
  connected: boolean;
  problem?: MuxHostProblem | null;
  /** The Rex Server's own host ID, once connected. */
  rexHostId?: string | null;
};

/** A secret-free Rex host reached over SSH. */
export type MuxHost = {
  hostId: string;
  label: string;
  hostname: string;
  port: number;
  username: string;
  remoteSocket?: string | null;
  /** The OpenSSH public key to add to the host's `authorized_keys`. */
  publicKey: string;
  /** The trusted `SHA256:` host-key fingerprint. */
  fingerprint?: string | null;
  status: MuxHostStatus;
};

export type MuxHostTarget = {
  label: string;
  hostname: string;
  port?: number;
  username: string;
  remoteSocket?: string;
};

export type MuxHostKeyInput = { kind: "generate" } | { kind: "import"; privateKey: string };

export type MuxHostProbe = {
  fingerprint: string | null;
  problem: MuxHostProblem | null;
};

/**
 * Optional capability to manage Rex hosts reached over SSH (LPT-036). Keys
 * stay with the host: no method returns a private key.
 */
export type TerminalMuxHosts = {
  list(): Promise<MuxHost[]>;
  add(request: MuxHostTarget & { key: MuxHostKeyInput }): Promise<MuxHost>;
  /** Changing the target drops the trusted fingerprint. */
  update(hostId: string, patch: Partial<MuxHostTarget>): Promise<MuxHost>;
  probe(hostId: string): Promise<MuxHostProbe>;
  trust(hostId: string, fingerprint: string): Promise<MuxHost>;
  connect(hostId: string): Promise<MuxHost>;
  remove(hostId: string): Promise<void>;
  /** The same client for a host on every call (LPT-037). */
  client(hostId: string): TerminalMuxClient;
};

export type TerminalMuxClient = {
  readonly provider: string;
  readonly available: boolean;
  readonly reason: string | null;
  /** Where this client's own Rex runs, once known (LPT-036). */
  readonly location?: MuxLocation | null;
  /** This client's Rex Server host ID, once connected. */
  readonly rexHostId?: string | null;
  /** Optional Rex hosts reached over SSH (LPT-036). */
  readonly hosts?: TerminalMuxHosts;
  listSessions(): Promise<MuxSessionSummary[]>;
  createSession(options?: MuxCreateSessionOptions): Promise<MuxSessionSummary>;
  attach(sessionId: string): Promise<MuxSessionView>;
  /** Stop mirroring a session. MUST NOT destroy provider state. */
  detach(sessionId: string): Promise<void>;
  view(sessionId: string): Promise<MuxSessionView>;
  onViewChanged(listener: (event: MuxViewChangedEvent) => void): () => void;
  newWindow(request: { sessionId: string; label?: string }): Promise<{ windowId: string }>;
  /** Move before an anchor, or append. Source and destination belong to this provider. */
  moveWindow?(request: { sessionId: string; windowId: string; toSessionId: string; beforeWindowId?: string }): Promise<void>;
  closeWindow(request: { sessionId: string; windowId: string }): Promise<void>;
  /**
   * Optional. Rename a session. The provider trims the label; an empty label
   * restores its default. Hosts without it hide session renaming (LPT-032).
   */
  renameSession?(request: { sessionId: string; label: string }): Promise<void>;
  /**
   * Optional. Rename a window (tab). The provider trims the label; an empty
   * label restores its default. Hosts without it hide tab renaming (LPT-032).
   */
  renameWindow?(request: { sessionId: string; windowId: string; label: string }): Promise<void>;
  split(request: {
    sessionId: string;
    anchorPaneId: string;
    direction: MuxDirection;
    side: MuxSplitSide;
    ratio?: number;
  }): Promise<{ paneId: string }>;
  closePane(request: { sessionId: string; paneId: string }): Promise<void>;
  /**
   * Resize the innermost split separating `beforePaneId` and `afterPaneId`.
   * The provider resolves that split.
   */
  resizeSplit(request: {
    sessionId: string;
    direction: MuxDirection;
    beforePaneId: string;
    afterPaneId: string;
    ratio: number;
  }): Promise<void>;
  focusPane(request: { sessionId: string; paneId: string }): Promise<void>;
  zoomPane(request: { sessionId: string; paneId: string; zoomed: boolean }): Promise<void>;
  claimPane(request: { sessionId: string; paneId: string; mode: MuxClaimMode }): Promise<void>;
  /**
   * Optional. Replay the pane's current screen, then live output, through
   * `onOutput` for its stream. A pane calls it after subscribing to output
   * (LPT-013). Providers that stream every attached pane may omit it.
   */
  openStream?(request: { sessionId: string; paneId: string }): Promise<void>;
  /**
   * With `floating: true`, move a pane out of its layout into a new
   * floating layer at `bounds` (window fractions; provider default when
   * omitted). With `floating: false`, dock a floating pane back into the
   * tiled layer.
   */
  floatPane(request: {
    sessionId: string;
    paneId: string;
    floating: boolean;
    bounds?: MuxRect;
  }): Promise<void>;
  /** Move or resize a floating layer to `bounds` (window fractions). */
  moveLayer(request: { sessionId: string; layerId: string; bounds: MuxRect }): Promise<void>;
  /**
   * Move a pane beside `targetPaneId`, splitting the target in
   * `direction` with the moved pane on `side`. A floating pane moved onto a
   * tiled pane becomes tiled.
   */
  movePane(request: {
    sessionId: string;
    paneId: string;
    targetPaneId: string;
    direction: MuxDirection;
    side: MuxSplitSide;
  }): Promise<void>;
  /** Minimize a floating layer to a chip, or restore it. */
  minimizeLayer(request: { sessionId: string; layerId: string; minimized: boolean }): Promise<void>;
};
