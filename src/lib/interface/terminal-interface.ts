import type { Hotkey, Plugin, PluginSettingsRegistration, WorkspaceLeaf } from "@lapis-notes/api";
import { placements, TerminalPreferences } from "./terminal-preferences.svelte";
import type { TerminalCursorStyle, TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalAppearanceOptions } from "../renderers/ghostty-engine";

type Command = { id: string; label: string; next?: boolean; rex?: boolean; keys?: Hotkey[] };
const mod = (key: string): Hotkey[] => [{ modifiers: ["Mod"], key }];
export const interfaceCommands: Command[] = [
  {
    id: "command-palette",
    label: "Command Palette",
    keys: [{ modifiers: ["Mod", "Shift"], key: "P" }],
  },
  { id: "change-session", label: "Change Session…", next: true, rex: true, keys: mod("K") },
  { id: "rename-session", label: "Rename Session", next: true, rex: true },
  { id: "rename-tab", label: "Rename Tab", next: true, rex: true },
  { id: "remote-host", label: "Add Remote Host…", rex: true },
  { id: "new-session", label: "New Session", rex: true, keys: mod("N") },
  { id: "move-tab-left", label: "Move Tab Left", rex: true },
  { id: "move-tab-right", label: "Move Tab Right", rex: true },
  { id: "move-tab-to-session", label: "Move Tab to Session…", next: true, rex: true },
  { id: "move-tab-to-previous-session", label: "Move Tab to Previous Session", rex: true },
  { id: "move-tab-to-next-session", label: "Move Tab to Next Session", rex: true },
  { id: "previous-tab", label: "Show Previous Tab" },
  { id: "next-tab", label: "Show Next Tab" },
  { id: "previous-session", label: "Previous Session", rex: true },
  { id: "next-session", label: "Next Session", rex: true },
  { id: "close-tab", label: "Close Tab" },
  { id: "new-tab", label: "New Tab", keys: mod("T") },
  { id: "show-activity", label: "Show Activity", keys: mod(".") },
  { id: "change-cursor", label: "Change Cursor Style", next: true },
  { id: "change-font", label: "Change Terminal Font", next: true },
  { id: "increase-font", label: "Increase Font Size" },
  { id: "decrease-font", label: "Decrease Font Size" },
  { id: "reset-font", label: "Reset Font Size" },
  ...placements.map(({ command, label }) => ({ id: "tabs-" + command, label })),
  { id: "group-activity-session", label: "Group Activity by Session" },
  { id: "group-activity-status", label: "Group Activity by Priority" },
  { id: "plugin-settings", label: "Open Plugin Settings…" },
  { id: "switch-terminal", label: "Switch Terminal" },
];

type Target = {
  leaf: WorkspaceLeaf;
  element: HTMLElement;
  run(id: string, checking: boolean): boolean;
};
export class TerminalInterface {
  readonly preferences: TerminalPreferences;
  private targets = new Set<Target>();
  private pending: Promise<void> = Promise.resolve();
  settings?: PluginSettingsRegistration;
  constructor(private plugin: Plugin) {
    this.preferences = new TerminalPreferences(plugin.id);
  }
  load(
    stored: unknown,
    save: () => Promise<void>,
    mux: boolean,
    appearance?: TerminalAppearanceOptions,
  ) {
    this.preferences.load(stored, save, appearance);

    for (const cmd of interfaceCommands) {
      if ((!mux && cmd.rex) || (cmd.id === "switch-terminal" && (!mux || this.plugin.id === "rex")))
        continue;
      this.plugin.addCommand({
        id: cmd.id,
        name: cmd.label,
        hotkeys: cmd.keys,
        checkCallback: (checking) => {
          const targets = [...this.targets];
          const target =
            targets.find((t) => t.element.contains(t.element.ownerDocument.activeElement)) ??
            targets.find((t) => t.leaf === this.plugin.app.workspace.activeLeaf);
          return target?.run(cmd.id, checking) ?? false;
        },
      });
    }
    this.plugin.register(() => this.targets.clear());
  }
  attach(target: Target) {
    this.targets.add(target);
    return () => {
      this.targets.delete(target);
    };
  }
  drain() {
    return this.pending;
  }
  openSettings() {
    this.settings?.open();
  }
  persist(settings: Record<string, unknown>) {
    const appearance = this.preferences.snapshot();
    const data = Object.keys(appearance).length ? { ...settings, appearance } : settings;
    const write = this.pending.then(() => this.plugin.saveData(data));
    this.pending = write.catch(() => {});
    return write;
  }
  async renderer(factory: () => Promise<TerminalRenderer>, host?: TerminalAppearanceOptions) {
    const renderer = await factory();
    const apply = () => {
      const overrides = this.preferences.snapshot();
      renderer.setFont?.(
        overrides.family !== undefined || overrides.fallback !== undefined
          ? this.preferences.family
          : (host?.fontFamily ?? this.preferences.family),
        overrides.size !== undefined
          ? this.preferences.sizePx
          : (host?.fontSize ?? this.preferences.sizePx),
      );
    };
    const applyCursor = () =>
      renderer.setCursor?.(
        String(this.preferences.values.cursorStyle).toLowerCase() as TerminalCursorStyle,
        Boolean(this.preferences.values.cursorBlink),
      );
    apply();
    applyCursor();
    const stop = this.preferences.subscribe((id) => {
      if (id?.endsWith(".cursorStyle") || id?.endsWith(".cursorBlink")) applyCursor();
      if (id && /\.(family|fallback|size)$/.test(id)) apply();
    });
    return {
      kind: renderer.kind,
      mount: renderer.mount.bind(renderer),
      write: renderer.write.bind(renderer),
      resize: renderer.resize.bind(renderer),
      onData: renderer.onData.bind(renderer),
      onResize: renderer.onResize.bind(renderer),
      setCursor: renderer.setCursor?.bind(renderer),
      setFont: renderer.setFont?.bind(renderer),
      setActive: renderer.setActive?.bind(renderer),
      setFixedSize: renderer.setFixedSize?.bind(renderer),
      dispose() {
        stop();
        renderer.dispose();
      },
    };
  }
}
