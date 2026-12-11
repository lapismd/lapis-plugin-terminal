import { TerminalActivation } from "./terminal-activation";
import {
  Plugin,
  promptConfirm,
  type App,
  type PluginManifest,
  WorkspaceLeaf,
} from "@lapis-notes/api";
import { registerMuxCommands } from "./mux/mux-commands";
import { TERMINAL_MUX_VIEW_TYPE, type TerminalMuxViewState } from "./mux/mux-view-type";
import { MuxWindowView } from "./mux/mux-window-view";
import type { TerminalMuxClient } from "./mux/mux-types";
import { MuxWorkspace } from "./mux/mux-workspace";
import { registerRexHostsSettings } from "./register-rex-hosts-settings";
import { registerTerminalSettings } from "./register-terminal-settings";
import {
  createGhosttyRenderer,
  type TerminalAppearanceOptions,
} from "./renderers/ghostty-engine";
import type {
  TerminalRenderer,
  TerminalRendererFactory,
} from "./renderers/terminal-renderer";
import {
  createFakeTerminalSessionClient,
  createHostTerminalSessionClient,
  type TerminalSessionClient,
} from "./terminal-session-client";
import {
  createTerminalSettingsStore,
  type TerminalMuxPlacement,
  type TerminalPluginSettings,
} from "./terminal-settings";
import { terminalToReveal } from "./terminal-open";
import { TerminalView } from "./terminal-view";
import { TERMINAL_PLUGIN_ID, TERMINAL_VIEW_TYPE } from "./terminal-view-type";

const MANIFEST: PluginManifest = {
  id: TERMINAL_PLUGIN_ID,
  name: "Terminal",
  version: "0.6.1",
  minAppVersion: "0.0.1",
  description: "Interactive shell sessions in the workspace bottom panel.",
  author: "Lapis Notes",
};

export class TerminalPlugin extends Plugin {
  #sessions: TerminalSessionClient;
  readonly #activation = new TerminalActivation();
  #settingsStore = createTerminalSettingsStore();
  #rendererFactory: TerminalRendererFactory = createGhosttyRenderer;
  #hostListeners = new Set<() => void>();
  #hostGeneration = 0;
  #nextTerminalNumber = 1;
  /** Mirrors the host's own Rex (`sessions.mux`). */
  readonly mux: MuxWorkspace = this.#muxWorkspace();
  /** One workspace per added Rex host, keyed by host ID (LPT-037). */
  readonly #hostMux = new Map<string, MuxWorkspace>();

  constructor(
    app: App,
    pluginManifest: PluginManifest = MANIFEST,
    sessions?: TerminalSessionClient,
    appearance?: TerminalAppearanceOptions,
  ) {
    super(app, pluginManifest);
    this.#sessions = sessions ?? createHostTerminalSessionClient();
    this.#rendererFactory = () => createGhosttyRenderer(appearance);
  }

  get sessions(): TerminalSessionClient {
    return this.#sessions;
  }

  /** The workspace for an added Rex host, or the host's own Rex without one. */
  muxFor(hostId?: string | null): MuxWorkspace {
    if (!hostId) return this.mux;
    let workspace = this.#hostMux.get(hostId);
    if (!workspace) {
      workspace = this.#muxWorkspace({
        hostId,
        client: () => this.#sessions.mux?.hosts?.client(hostId) ?? null,
      });
      this.#hostMux.set(hostId, workspace);
    }
    return workspace;
  }

  /** Workspaces for added hosts that have been used. */
  hostWorkspaces(): MuxWorkspace[] {
    return [...this.#hostMux.values()];
  }

  #muxWorkspace(remote?: { hostId: string; client(): TerminalMuxClient | null }): MuxWorkspace {
    return new MuxWorkspace({
      sessions: () => this.#sessions,
      ...(remote ? { remote } : {}),
      settings: () => this.getSettings(),
      createRenderer: () => this.createRenderer(),
      openLeaf: async (state, placement) => {
        await this.openMuxLeaf(state, placement);
      },
      commitLayout: (operation) =>
        this.app.workspace.requestSaveLayout({ source: "api", operation }),
      confirm: ({ document, ...options }) =>
        promptConfirm(document, { ...options, confirmVariant: "destructive" }),
    });
  }

  get hostGeneration(): number {
    return this.#hostGeneration;
  }

  getSettings(): TerminalPluginSettings {
    return { ...this.#settingsStore.settings };
  }

  onHostChange(listener: () => void): () => void {
    this.#hostListeners.add(listener);
    return () => {
      this.#hostListeners.delete(listener);
    };
  }

  refreshHostSessions(): void {
    this.#hostGeneration += 1;
    for (const listener of this.#hostListeners) listener();
  }

  async updateSettings(patch: Partial<TerminalPluginSettings>): Promise<void> {
    this.#settingsStore.replace({
      ...this.#settingsStore.settings,
      ...patch,
    });
    await this.saveData(this.#settingsStore.settings);
  }

  createRenderer(): Promise<TerminalRenderer> {
    return this.#rendererFactory();
  }

  useFakeSessions(sessions: TerminalSessionClient = createFakeTerminalSessionClient()): void {
    this.#sessions = sessions;
    this.refreshHostSessions();
  }

  useTestRenderer(factory: TerminalRendererFactory): void {
    this.#rendererFactory = factory;
  }

  async onload(): Promise<void> {
    this.#settingsStore.hydrate(await this.loadData());
    registerTerminalSettings(this);
    registerRexHostsSettings(this);
    this.registerView(
      TERMINAL_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new TerminalView(leaf, this),
      {
        kind: "command",
        command: {
          id: "open-terminal",
          name: "Open Terminal",
          callback: () => void this.openTerminal(),
        },
      },
    );
    this.addCommand({
      id: "new",
      name: "New Terminal",
      callback: () => void this.createTerminal(),
    });
    this.registerView(
      TERMINAL_MUX_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new MuxWindowView(leaf, this),
      { kind: "internal" },
    );
    registerMuxCommands(this);
    this.register(() => {
      this.mux.dispose();
      for (const workspace of this.#hostMux.values()) workspace.dispose();
      this.#hostMux.clear();
    });
    this.addRibbonIcon("square-terminal", "Open Terminal", () => {
      void this.openTerminal();
    });
    const seed = this.#activation.begin(
      (current) => this.seedDefaultTerminal(current),
      (error) => {
        this.app.notifications.notify({
          title: "Terminal",
          message: error instanceof Error ? error.message : String(error),
          severity: "error",
          source: "terminal",
        });
      },
    );
    this.register(() => this.#activation.fence());
    this.app.workspace.onLayoutReady(seed);
  }

  async openTerminal(): Promise<WorkspaceLeaf> {
    const existing = terminalToReveal(this.app.workspace);
    if (existing) {
      await this.app.workspace.revealLeaf(existing);
      this.app.workspace.setBottomPanelOpen(true);
      return existing;
    }
    return this.createTerminal();
  }

  private async newTerminalLeaf(activate = true): Promise<WorkspaceLeaf> {
    const workspace = this.app.workspace;
    const leaf = activate ? workspace.getBottomLeaf() : new WorkspaceLeaf();
    if (!activate) {
      workspace.bottomPanel.addChild(leaf);
      workspace.bottomPanel.selected = leaf;
    }
    await leaf.setViewState({
      type: TERMINAL_VIEW_TYPE,
      state: { terminalNumber: this.reserveTerminalNumber() },
    });
    return leaf;
  }

  async createTerminal(): Promise<WorkspaceLeaf> {
    const leaf = await this.newTerminalLeaf();
    await this.app.workspace.revealLeaf(leaf);
    return leaf;
  }

  /** Open one `terminal-mux` leaf for a provider window (LPT-023). */
  async openMuxLeaf(
    state: TerminalMuxViewState,
    placement: TerminalMuxPlacement,
  ): Promise<WorkspaceLeaf> {
    const leaf =
      placement === "main"
        ? this.app.workspace.getLeaf("tab")
        : this.app.workspace.getBottomLeaf();
    await leaf.setViewState({
      type: TERMINAL_MUX_VIEW_TYPE,
      state: { ...state },
      active: false,
    });
    return leaf;
  }

  reserveTerminalNumber(stored?: unknown): number {
    const number =
      typeof stored === "number" &&
      Number.isSafeInteger(stored) &&
      stored > 0 &&
      stored < Number.MAX_SAFE_INTEGER
        ? stored
        : this.#nextTerminalNumber;
    this.#nextTerminalNumber = Math.max(this.#nextTerminalNumber, number + 1);
    return number;
  }

  async onunload(): Promise<void> {
    await this.#activation.drain();
  }

  private async seedDefaultTerminal(current: () => boolean): Promise<void> {
    if (this.app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE).length > 0) {
      return;
    }
    if (!current()) return;
    const leaf = await this.newTerminalLeaf(false);
    if (!current()) {
      if (leaf.parent) leaf.detach();
      return;
    }
    this.app.workspace.setBottomPanelOpen(true);
  }
}

export default TerminalPlugin;
