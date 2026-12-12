import { View, type WorkspaceLeaf } from "@lapis-notes/api";
import { mount, unmount } from "svelte";
import { muxWindowTitle } from "./mux-layout";
import TerminalSurface from "../interface/TerminalSurface.svelte";
import {
  parseTerminalMuxViewState,
  TERMINAL_MUX_VIEW_TYPE,
  type TerminalMuxViewState,
} from "./mux-view-type";
import type { MuxWindowLeaf } from "./mux-workspace";
import type { TerminalPlugin } from "../terminal-plugin";
import type { TerminalMuxPlugin } from "../terminal-mux-plugin";

/**
 * One leaf per multiplexer window (LPT-021). State is
 * `{provider, sessionId, windowId}`; the layout itself always comes from the
 * provider's latest view.
 */
export class MuxWindowView extends View implements MuxWindowLeaf {
  #state: TerminalMuxViewState | null = null;
  #component: Record<string, unknown> | null = null;
  #stopHost: (() => void) | null = null;
  #registered = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: TerminalPlugin | TerminalMuxPlugin,
  ) {
    super(leaf);
  }

  get muxState(): TerminalMuxViewState {
    return this.#state ?? { provider: "", sessionId: "", windowId: "" };
  }

  getViewType(): string {
    return TERMINAL_MUX_VIEW_TYPE;
  }

  getDisplayText(): string {
    const state = this.#state;
    if (!state) return "Terminal window";
    const view = this.plugin.muxFor(state.hostId).store()?.view(state.sessionId);
    return muxWindowTitle(view, state.windowId);
  }

  getIcon(): string {
    return "square-terminal";
  }

  getState(): Record<string, unknown> {
    return { ...(this.#state ?? {}) };
  }

  async setState(
    state: Record<string, unknown>,
    result?: Parameters<View["setState"]>[1],
  ): Promise<void> {
    this.#state = parseTerminalMuxViewState(state);
    await super.setState(state, result);
  }

  protected onOpen(): Promise<void> {
    return Promise.resolve();
  }

  protected onClose(): Promise<void> {
    return Promise.resolve();
  }

  onload(): void {
    if (this.#state) {
      this.plugin.muxFor(this.#state?.hostId).register(this);
      this.#registered = true;
    }
    this.#stopHost = this.plugin.onHostChange(() => this.#remount());
    this.#remount();
  }

  #remount(): void {
    if (this.#component) void unmount(this.#component);
    const state = this.muxState;
    const context = this.plugin.muxFor(this.#state?.hostId).context();
    if (context) context.confirmPaneClose = () => Boolean(this.plugin.terminalUI.preferences.values.confirmClose);
    this.#component = mount(TerminalSurface, {
      target: this.containerEl,
      props: {
        context,
        provider: state.provider,
        session: state.sessionId,
        windowId: state.windowId,
        plugin: this.plugin, leaf: this.leaf, hostId: state.hostId,
      },
    }) as Record<string, unknown>;
  }

  get active(): boolean { return this.app.workspace.activeLeaf === this.leaf; }

  close(): void {
    if (!this.leaf.parent) return;
    const panel = this.app.workspace.bottomPanel;
    const wasBottom = this.leaf.parent === panel;
    this.leaf.detach();
    if (wasBottom && panel.children.length === 0) {
      this.app.workspace.setBottomPanelOpen(false);
    }
  }

  async reveal(): Promise<void> {
    await this.app.workspace.revealLeaf(this.leaf);
    if (this.leaf.parent === this.app.workspace.bottomPanel) {
      this.app.workspace.setBottomPanelOpen(true);
    }
  }

  onunload(): void {
    this.#stopHost?.();
    this.#stopHost = null;
    if (this.#registered) this.plugin.muxFor(this.#state?.hostId).unregister(this);
    this.#registered = false;
    if (this.#component) void unmount(this.#component);
    this.#component = null;
  }
}
