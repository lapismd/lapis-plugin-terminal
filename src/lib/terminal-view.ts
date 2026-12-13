import { TerminalTabs, type ShellTab } from "./terminal-tabs.svelte";
import { View, type WorkspaceLeaf } from "@lapis-notes/api";
import { mount, unmount } from "svelte";
import type { TerminalPlugin } from "./terminal-plugin";
import TerminalSurface from "./interface/TerminalSurface.svelte";
import { TERMINAL_VIEW_TYPE } from "./terminal-view-type";

export class TerminalView extends View {
  private component: Record<string, unknown> | null = null;
  readonly tabs: TerminalTabs;
  #inherited = false;
  #transferred = false;
  #stopExit: (() => void) | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: TerminalPlugin,
  ) {
    const previous =
      leaf.view instanceof TerminalView &&
      leaf.view.plugin === plugin &&
      leaf.view.tabs.active &&
      !leaf.view.tabs.active.owner.closed
        ? leaf.view
        : null;
    super(leaf);
    this.tabs = previous?.tabs ?? new TerminalTabs(plugin);
    this.#inherited = Boolean(previous);
    if (previous) previous.#transferred = true;
  }

  getViewType(): string {
    return TERMINAL_VIEW_TYPE;
  }

  getDisplayText(): string {
    return `Terminal ${this.tabs.selected}`;
  }

  getIcon(): string {
    return "square-terminal";
  }

  getState(): Record<string, unknown> {
    const state = { ...super.getState() };
    delete state.terminalTabs;
    if (state.terminalNumber !== undefined || this.tabs.items.length > 1)
      state.terminalNumber = this.tabs.selected;
    const id = this.tabs.active?.owner.sessionId;
    if (id) state.sessionId = id;
    else delete state.sessionId;
    if (this.tabs.items.length > 1)
      state.terminalTabs = this.tabs.items.map(({ number, owner }) => ({
        terminalNumber: number,
        ...(owner.sessionId ? { sessionId: owner.sessionId } : {}),
      }));
    // A start request belongs to one user action and is never restored.
    delete state.start;
    return state;
  }

  async setState(
    state: Record<string, unknown>,
    result?: Parameters<View["setState"]>[1],
  ): Promise<void> {
    if (!this.#inherited) this.tabs.restore(state);
    this.#inherited = true;
    await super.setState({ ...state, terminalNumber: this.tabs.selected }, result);
  }

  requestStart(): void {
    this.tabs.active.owner.requestStart();
  }

  saveTabs = () => {
    if (this.leaf.parent && !this.#transferred)
      this.app.workspace.requestSaveLayout({ source: "api", operation: "update-terminal-tabs" });
  };
  addTab() {
    this.tabs.add();
    this.saveTabs();
  }
  selectTab(tab: ShellTab) {
    this.tabs.selected = tab.number;
    this.saveTabs();
  }
  closeTab(tab: ShellTab) {
    if (!this.tabs.items.includes(tab)) return;
    if (this.tabs.items.length === 1) {
      // Removing a leaf does not unload its View, so retire the shell here
      // instead of waiting for onunload (LPT-049).
      void this.tabs.close().catch(this.reportCloseFailure);
      this.closeOwningLeaf();
      return;
    }
    void this.tabs.remove(tab)?.catch(this.reportCloseFailure);
    this.saveTabs();
  }
  private reportCloseFailure = (error: unknown) =>
    this.plugin.app.notifications.notify({
      source: this.plugin.id,
      title: "Terminal",
      severity: "error",
      message: String(error),
    });

  protected onOpen(): Promise<void> {
    return Promise.resolve();
  }

  protected onClose(): Promise<void> {
    return this.#transferred ? Promise.resolve() : this.tabs.close();
  }

  onload(): void {
    if (this.component) return;
    this.#stopExit = this.plugin.sessions.onExit((sessionId) => {
      const tab = this.tabs.items.find((item) => item.owner.sessionId === sessionId);
      if (tab) this.closeTab(tab);
    });
    this.component = mount(TerminalSurface, {
      target: this.containerEl,
      props: {
        plugin: this.plugin,
        leaf: this.leaf,
        plainPanel: {
          app: this.app,
          plugin: this.plugin,
          view: this,
        },
      },
    }) as Record<string, unknown>;
  }

  private closeOwningLeaf(): void {
    if (!this.leaf.parent) return;
    const panel = this.app.workspace.bottomPanel;
    const wasBottom = this.leaf.parent === panel;
    this.leaf.detach();
    if (wasBottom && panel.children.length === 0) {
      this.app.workspace.setBottomPanelOpen(false);
      return;
    }
    this.app.workspace.requestSaveLayout({
      source: "api",
      operation: "close-terminal-session",
    });
  }

  async onunload(): Promise<void> {
    this.#stopExit?.();
    this.#stopExit = null;
    const component = this.component;
    this.component = null;
    try {
      if (component) await unmount(component);
    } finally {
      // WorkspaceLeaf replaces its View synchronously. Give the replacement
      // constructor a turn to claim this owner before retiring its shell.
      await Promise.resolve();
      if (!this.#transferred) await this.tabs.close();
    }
  }
}
