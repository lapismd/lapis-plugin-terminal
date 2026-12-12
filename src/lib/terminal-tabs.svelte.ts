import type { TerminalPlugin } from "./terminal-plugin";
import { TerminalSessionOwner } from "./terminal-session-owner";

export type ShellTab = { number: number; owner: TerminalSessionOwner };

/** Session owners survive renderer remounts and stay with their containing Lapis view. */
export class TerminalTabs {
  items = $state.raw<ShellTab[]>([]);
  selected = $state(1);
  constructor(private plugin: TerminalPlugin) {
    this.items = [this.make(1)];
  }
  private make(number: number): ShellTab {
    return { number, owner: new TerminalSessionOwner(this.plugin.sessions) };
  }
  get active() {
    return this.items.find((tab) => tab.number === this.selected)!;
  }
  restore(state: Record<string, unknown>) {
    const number = this.plugin.reserveTerminalNumber(state.terminalNumber);
    const first = this.items[0]!;
    const tabs: ShellTab[] = [];
    if (Array.isArray(state.terminalTabs)) {
      for (const entry of state.terminalTabs) {
        if (
          !entry ||
          !Number.isSafeInteger(entry.terminalNumber) ||
          entry.terminalNumber < 1 ||
          entry.terminalNumber >= Number.MAX_SAFE_INTEGER ||
          tabs.some((tab) => tab.number === entry.terminalNumber)
        )
          continue;
        const tab = this.make(this.plugin.reserveTerminalNumber(entry.terminalNumber));
        if (typeof entry.sessionId === "string") tab.owner.restore(entry.sessionId);
        tabs.push(tab);
      }
    }
    this.items = tabs.length ? tabs : [{ number, owner: first.owner }];
    this.selected = this.items.some((tab) => tab.number === number)
      ? number
      : this.items[0]!.number;
    if (typeof state.sessionId === "string") this.active.owner.restore(state.sessionId);
    if (state.start === true) this.active.owner.requestStart();
  }
  add() {
    const tab = this.make(this.plugin.reserveTerminalNumber());
    tab.owner.requestStart();
    this.items = [...this.items, tab];
    this.selected = tab.number;
  }
  remove(tab: ShellTab) {
    const index = this.items.indexOf(tab);
    if (index < 0) return;
    this.items = this.items.filter((item) => item !== tab);
    if (this.selected === tab.number && this.items.length)
      this.selected = this.items[Math.min(index, this.items.length - 1)]!.number;
    return tab.owner.close();
  }
  async close() {
    await Promise.all(this.items.map((item) => item.owner.close()));
  }
}
