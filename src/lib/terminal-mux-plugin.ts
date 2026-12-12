import { contributeRexSkill } from "./mux/rex-skill";
import { TerminalInterface } from "./interface/terminal-interface";
import {
  Plugin,
  type App,
  type PackagedSkill,
  type PluginManifest,
  type WorkspaceLeaf,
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
import { registerRexSettings } from "./register-terminal-settings";
import {
  createGhosttyRenderer,
  type TerminalAppearanceOptions,
} from "./renderers/ghostty-engine";
import type {
  TerminalRenderer,
  TerminalRendererFactory,
} from "./renderers/terminal-renderer";
import { TERMINAL_PLUGIN_VERSION } from "./terminal-plugin";
import {
  hostBridgeTerminalSessionClient,
  type TerminalSessionClient,
} from "./terminal-session-client";
import {
  createTerminalSettingsStore,
  type TerminalMuxPlacement,
  type TerminalPluginSettings,
} from "./terminal-settings";

export const TERMINAL_MUX_PLUGIN_ID = "rex";

export const TERMINAL_MUX_PLUGIN_MANIFEST: PluginManifest = {
  id: TERMINAL_MUX_PLUGIN_ID,
  name: "Rex",
  version: TERMINAL_PLUGIN_VERSION,
  minAppVersion: "0.0.1",
  description: "Rex sessions, windows and panes in the workspace.",
  author: "Lapis Notes",
};

/** Shell and start directory for new Rex sessions; the host owns that policy. */
export type TerminalMuxSessionDefaults = { shell?: string; cwd?: string };

export type TerminalMuxPluginOptions = {
  appearance?: TerminalAppearanceOptions;
  /** Read on every new session. Omitted, Rex picks the shell and directory. */
  sessionDefaults?: () => TerminalMuxSessionDefaults;
};

/** The Rex window settings this plugin persists (LPT-042). */
type StoredRexSettings = Pick<
  TerminalPluginSettings,
  "rexPlacement" | "rexFollowActiveWindow" | "rexClaimMode"
>;

/**
 * Only the multiplexer features of the Terminal plugin, under its own plugin
 * identity (LPT-042), for hosts that keep their own `terminal` plugin. Do not
 * load it beside `TerminalPlugin`: `terminal-mux` has one owner (LPT-043).
 */
export class TerminalMuxPlugin extends Plugin implements TerminalMuxPluginHost {
  readonly packagedAgentSkills: PackagedSkill[] = [];
  readonly terminalUI = new TerminalInterface(this);
  #appearance?: TerminalAppearanceOptions;
  #sessions: TerminalSessionClient;
  readonly #sessionDefaults: (() => TerminalMuxSessionDefaults) | undefined;
  #settingsStore = createTerminalSettingsStore();
  #rendererFactory: TerminalRendererFactory;
  #hostListeners = new Set<() => void>();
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
    pluginManifest: PluginManifest = TERMINAL_MUX_PLUGIN_MANIFEST,
    sessions?: TerminalSessionClient,
    options: TerminalMuxPluginOptions = {},
  ) {
    super(app, pluginManifest);
    this.#sessions = sessions ?? hostBridgeTerminalSessionClient();
    this.#sessionDefaults = options.sessionDefaults;
    const appearance = options.appearance;
    this.#appearance = appearance;
    this.#rendererFactory = () => createGhosttyRenderer(appearance);
  }

  get sessions(): TerminalSessionClient {
    return this.#sessions;
  }

  muxFor(hostId?: string | null): MuxWorkspace {
    return this.#workspaces.for(hostId);
  }

  /** Workspaces for added hosts that have been used. */
  hostWorkspaces(): MuxWorkspace[] {
    return this.#workspaces.hosts();
  }

  /** Rex settings, with the host's session defaults as shell and cwd. */
  getSettings(): TerminalPluginSettings {
    const defaults = this.#sessionDefaults?.() ?? {};
    return {
      ...this.#settingsStore.settings,
      shell: defaults.shell?.trim() ?? "",
      cwd: defaults.cwd?.trim() ?? "",
    };
  }

  async updateSettings(patch: Partial<TerminalPluginSettings>): Promise<void> {
    this.#settingsStore.replace({ ...this.#settingsStore.settings, ...patch });
    const { rexPlacement, rexFollowActiveWindow, rexClaimMode } = this.#settingsStore.settings;
    const stored: StoredRexSettings = { rexPlacement, rexFollowActiveWindow, rexClaimMode };
    if (Object.keys(patch).length) this.terminalUI.preferences.notify();
    await this.terminalUI.persist(stored);
  }

  onHostChange(listener: () => void): () => void {
    this.#hostListeners.add(listener);
    return () => {
      this.#hostListeners.delete(listener);
    };
  }

  /** Remount Rex windows, for example after the host's client changed. */
  refreshHostSessions(): void {
    for (const listener of this.#hostListeners) listener();
  }

  /** Replace the host's session client, then remount. */
  useSessions(sessions: TerminalSessionClient): void {
    this.#sessions = sessions;
    this.refreshHostSessions();
  }

  useTestRenderer(factory: TerminalRendererFactory): void {
    this.#rendererFactory = factory;
  }

  createRenderer(): Promise<TerminalRenderer> {
    return this.terminalUI.renderer(this.#rendererFactory, this.#appearance);
  }

  async onload(): Promise<void> {
    const stored = (await this.loadData()) as Record<string, unknown> | null;
    // Only Rex settings are read; shell and cwd come from the host.
    this.#settingsStore.hydrate({
      rexPlacement: stored?.rexPlacement,
      rexFollowActiveWindow: stored?.rexFollowActiveWindow,
      rexClaimMode: stored?.rexClaimMode,
    });
    this.register(() => this.#workspaces.dispose());
    // Another plugin already owns Rex windows (LPT-043).
    if (!claimMuxView(this)) return;
    this.terminalUI.load(stored?.appearance, () => this.updateSettings({}), true, this.#appearance);
    this.terminalUI.settings = registerRexSettings(this);
    registerRexHostsSettings(this);
    this.registerView(
      TERMINAL_MUX_VIEW_TYPE,
      (leaf: WorkspaceLeaf) => new MuxWindowView(leaf, this),
      { kind: "internal" },
    );
    registerMuxCommands(this);
    contributeRexSkill(this, this.packagedAgentSkills);
  }

  async onunload(): Promise<void> { await this.terminalUI.drain(); }

  /** Open one `terminal-mux` leaf for a provider window (LPT-023). */
  openMuxLeaf(
    state: TerminalMuxViewState,
    placement: TerminalMuxPlacement,
  ): Promise<WorkspaceLeaf> {
    return openMuxLeaf(this.app, state, placement);
  }
}
