import {
  promptConfirm,
  type App,
  type Plugin,
  type WorkspaceLeaf,
} from "@lapis-notes/api";
import type { TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalSessionClient } from "../terminal-session-fake";
import type { TerminalMuxPlacement, TerminalPluginSettings } from "../terminal-settings";
import type { TerminalMuxClient } from "./mux-types";
import { TERMINAL_MUX_VIEW_TYPE, type TerminalMuxViewState } from "./mux-view-type";
import { type MuxWindowLeaf, MuxWorkspace } from "./mux-workspace";

/**
 * What the multiplexer commands, window view and host settings need from the
 * plugin that owns them (LPT-042). `TerminalPlugin` and `TerminalMuxPlugin`
 * both provide it.
 */
export type TerminalMuxPluginHost = {
  readonly app: App;
  /** The runtime plugin id, used as the settings source. */
  readonly id: string;
  readonly sessions: TerminalSessionClient;
  /** Mirrors the host's own multiplexer (`sessions.mux`). */
  readonly mux: MuxWorkspace;
  /** The workspace for an added host, or the host's own without one. */
  muxFor(hostId?: string | null): MuxWorkspace;
  onHostChange(listener: () => void): () => void;
  addCommand: Plugin["addCommand"];
  register: Plugin["register"];
  registerSettingsSection: Plugin["registerSettingsSection"];
};

export type MuxWorkspacesOptions = {
  app: App;
  sessions(): TerminalSessionClient;
  settings(): TerminalPluginSettings;
  workspaceTabs(): boolean;
  createRenderer(): Promise<TerminalRenderer>;
  openLeaf(state: TerminalMuxViewState, placement: TerminalMuxPlacement): Promise<unknown>;
};

/** One workspace for the host's own multiplexer, plus one per added host (LPT-037). */
export class MuxWorkspaces {
  readonly own: MuxWorkspace;
  readonly #hosts = new Map<string, MuxWorkspace>();

  constructor(private readonly options: MuxWorkspacesOptions) {
    this.own = this.#create();
  }

  for(hostId?: string | null): MuxWorkspace {
    if (!hostId) return this.own;
    let workspace = this.#hosts.get(hostId);
    if (!workspace) {
      workspace = this.#create({
        hostId,
        client: () => this.options.sessions().mux?.hosts?.client(hostId) ?? null,
      });
      this.#hosts.set(hostId, workspace);
    }
    return workspace;
  }

  /** Workspaces for added hosts that have been used. */
  hosts(): MuxWorkspace[] {
    return [...this.#hosts.values()];
  }

  dispose(): void {
    this.own.dispose();
    for (const workspace of this.#hosts.values()) workspace.dispose();
    this.#hosts.clear();
  }

  #create(remote?: { hostId: string; client(): TerminalMuxClient | null }): MuxWorkspace {
    const { app } = this.options;
    return new MuxWorkspace({
      sessions: () => this.options.sessions(),
      ...(remote ? { remote } : {}),
      settings: () => this.options.settings(),
      workspaceTabs: () => this.options.workspaceTabs(),
      activeView: () => {
        const view = app.workspace.activeLeaf?.view;
        return view?.getViewType() === TERMINAL_MUX_VIEW_TYPE && "muxState" in view && "select" in view
          ? view as unknown as MuxWindowLeaf : undefined;
      },
      createRenderer: () => this.options.createRenderer(),
      openLeaf: async (state, placement) => {
        await this.options.openLeaf(state, placement);
      },
      commitLayout: (operation) => app.workspace.requestSaveLayout({ source: "api", operation }),
      confirm: ({ document, ...options }) =>
        promptConfirm(document, { ...options, confirmVariant: "destructive" }),
    });
  }
}

/** Open one `terminal-mux` leaf for a provider window (LPT-023). */
export async function openMuxLeaf(
  app: App,
  state: TerminalMuxViewState,
  placement: TerminalMuxPlacement,
): Promise<WorkspaceLeaf> {
  const leaf = placement === "main" ? app.workspace.getLeaf("tab") : app.workspace.getBottomLeaf();
  await leaf.setViewState({
    type: TERMINAL_MUX_VIEW_TYPE,
    state: { ...state },
    active: false,
  });
  return leaf;
}

/**
 * `terminal-mux` has one owner per App (LPT-043). Returns false, after a
 * warning, when another plugin already registers it.
 */
export function claimMuxView(plugin: Pick<TerminalMuxPluginHost, "app" | "id">): boolean {
  if (!plugin.app.workspace.viewCreator(TERMINAL_MUX_VIEW_TYPE)) return true;
  plugin.app.notifications.notify({
    title: "Rex",
    message: `Another plugin already provides Rex windows, so "${plugin.id}" does not add them.`,
    severity: "warning",
    source: plugin.id,
  });
  return false;
}
