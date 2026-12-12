import { contributeRexSkill } from "./mux/rex-skill";
import { TerminalInterface } from "./interface/terminal-interface";
import { TerminalActivation } from "./terminal-activation";
import {
  Plugin,
  type App,
  type PackagedSkill,
  type PluginManifest,
  WorkspaceLeaf,
} from "@lapis-notes/api";
import { registerMuxCommands } from "./mux/mux-commands";
import {
  claimMuxView,
  MuxWorkspaces,
  openMuxLeaf,
  type TerminalMuxPluginHost,
} from "./mux/mux-plugin-host";
import { TERMINAL_MUX_VIEW_TYPE, type TerminalMuxViewState } from "./mux/mux-view-type";
import { MuxWindowView } from "./mux/mux-window-view";
import type { MuxWorkspace } from "./mux/mux-workspace";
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
  hostBridgeTerminalSessionClient,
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
  version: "0.10.0",
  minAppVersion: "0.0.1",
  description: "Interactive shell sessions in the workspace bottom panel.",
  author: "Lapis Notes",
};

/** The package version, shared by every plugin it ships. */
export const TERMINAL_PLUGIN_VERSION = MANIFEST.version;

export class TerminalPlugin extends Plugin implements TerminalMuxPluginHost {
  readonly packagedAgentSkills: PackagedSkill[] = [];
  readonly terminalUI = new TerminalInterface(this);
  #appearance?: TerminalAppearanceOptions;
  #sessions: TerminalSessionClient;
  readonly #activation = new TerminalActivation();
  #settingsStore = createTerminalSettingsStore();
  #rendererFactory: TerminalRendererFactory = createGhosttyRenderer;
  #hostListeners = new Set<() => void>();
  #hostGeneration = 0;
  #nextTerminalNumber = 1;
  /** The host's own Rex and one workspace per added Rex host (LPT-037). */
  readonly #workspaces = new MuxWorkspaces({
    app: this.app,
    sessions: () => this.#sessions,
    settings: () => this.getSettings(),
    workspaceTabs: () => Boolean(this.terminalUI.preferences.values.workspaceTabs),
    createRenderer: () => this.createRenderer(),
    openLeaf: (state, placement) => this.openMuxLeaf(state, placement),
  });
  /** Mirrors the host's own Rex (`sessions.mux`). */
  readonly mux: MuxWorkspace = this.#workspaces.own;

  constructor(
    app: App,
    pluginManifest: PluginManifest = MANIFEST,
    sessions?: TerminalSessionClient,
    appearance?: TerminalAppearanceOptions,
  ) {
    super(app, pluginManifest);
    this.#sessions = sessions ?? hostBridgeTerminalSessionClient();
    this.#appearance = appearance;
    this.#rendererFactory = () => createGhosttyRenderer(appearance);
  }

  get sessions(): TerminalSessionClient {
    return this.#sessions;
  }

  /** The workspace for an added Rex host, or the host's own Rex without one. */
  muxFor(hostId?: string | null): MuxWorkspace {
    return this.#workspaces.for(hostId);
  }

  /** Workspaces for added hosts that have been used. */
  hostWorkspaces(): MuxWorkspace[] {
    return this.#workspaces.hosts();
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
    if (Object.keys(patch).length) this.terminalUI.preferences.notify();
    await this.terminalUI.persist({ ...this.#settingsStore.settings });
  }

  createRenderer(): Promise<TerminalRenderer> {
    return this.terminalUI.renderer(this.#rendererFactory, this.#appearance);
  }

  useFakeSessions(sessions: TerminalSessionClient = createFakeTerminalSessionClient()): void {
    this.#sessions = sessions;
    this.refreshHostSessions();
  }

  useTestRenderer(factory: TerminalRendererFactory): void {
    this.#rendererFactory = factory;
  }

  async onload(): Promise<void> {
    const stored = await this.loadData();
    this.#settingsStore.hydrate(stored);
    // Rex windows have one owner per App (LPT-043).
    const ownsMux = claimMuxView(this);
    this.terminalUI.load(stored?.appearance, () => this.updateSettings({}), ownsMux, this.#appearance);
    this.terminalUI.settings = registerTerminalSettings(this);
    if (ownsMux) registerRexHostsSettings(this);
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
    if (ownsMux) {
      this.registerView(
        TERMINAL_MUX_VIEW_TYPE,
        (leaf: WorkspaceLeaf) => new MuxWindowView(leaf, this),
        { kind: "internal" },
      );
      registerMuxCommands(this);
      contributeRexSkill(this, this.packagedAgentSkills);
    }
    this.register(() => this.#workspaces.dispose());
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

  private async newTerminalLeaf(activate = true, origin?: WorkspaceLeaf): Promise<WorkspaceLeaf> {
    const workspace = this.app.workspace;
    const leaf = !activate || origin?.parent ? new WorkspaceLeaf() : workspace.getBottomLeaf();
    if (activate && origin?.parent) origin.parent.addChild(leaf);
    if (!activate) {
      workspace.bottomPanel.addChild(leaf);
      workspace.bottomPanel.selected = leaf;
    }
    await leaf.setViewState({
      type: TERMINAL_VIEW_TYPE,
      state: { terminalNumber: this.reserveTerminalNumber() },
    });
    // Only user commands ask for a shell; a seeded leaf never does. The
    // request goes to the view, never into persisted leaf state (LPT-045).
    if (activate && leaf.view instanceof TerminalView) leaf.view.requestStart();
    return leaf;
  }

  async createTerminal(origin?: WorkspaceLeaf): Promise<WorkspaceLeaf> {
    const leaf = await this.newTerminalLeaf(true, origin);
    await this.app.workspace.revealLeaf(leaf);
    return leaf;
  }

  /** Open one `terminal-mux` leaf for a provider window (LPT-023). */
  openMuxLeaf(
    state: TerminalMuxViewState,
    placement: TerminalMuxPlacement,
  ): Promise<WorkspaceLeaf> {
    return openMuxLeaf(this.app, state, placement);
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
    await Promise.all([this.#activation.drain(), this.terminalUI.drain()]);
  }

  private async seedDefaultTerminal(current: () => boolean): Promise<void> {
    // Hosts that start shells only on request seed no leaf (LPT-045).
    if (this.#sessions.launch === "explicit") return;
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
