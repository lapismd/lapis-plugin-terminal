import { describe, expect, it, vi } from "vitest";
import type { PluginSettingsDefinition } from "@lapis-notes/api";
import { TerminalPreferences } from "./interface/terminal-preferences.svelte";
import { registerRexSettings, registerTerminalSettings } from "./register-terminal-settings";
import { DEFAULT_TERMINAL_SETTINGS, parseTerminalPluginSettings } from "./terminal-settings";

describe.each(["terminal", "rex"])("%s declarative settings", (id) => {
  it("uses native logical font sizes for defaults, overrides and host sizes", async () => {
    const preferences = new TerminalPreferences(id);
    preferences.load({}, async () => {});
    expect(preferences.sizePx).toBe(12);
    await preferences.set("size", 13);
    expect(preferences.sizePx).toBe(13);
    preferences.load({}, async () => {}, { fontSize: 14 });
    expect(preferences.get("size")).toBe(14);
    expect(preferences.sizePx).toBe(14);
  });

  it("keeps the existing setting IDs, hydrates without writes and edits only the selected value", async () => {
    let settings = { ...DEFAULT_TERMINAL_SETTINGS, rexFollowActiveWindow: true };
    const preferences = new TerminalPreferences(id);
    const writeAppearance = vi.fn(async () => {});
    preferences.load({ size: 14 }, writeAppearance);
    const updateSettings = vi.fn(async (patch) => {
      settings = parseTerminalPluginSettings({ ...settings, ...patch });
    });
    let definition!: PluginSettingsDefinition;
    const host = {
      id,
      terminalUI: { preferences },
      getSettings: () => settings,
      updateSettings,
      registerSettingsSection(value: PluginSettingsDefinition) {
        definition = value;
      },
    };
    (id === "rex" ? registerRexSettings : registerTerminalSettings)(host as never);
    expect(definition.section).toMatchObject({ id, sourcePluginId: id });
    const prefix = id === "terminal" ? "terminal.rex." : "rex.";
    const fields = definition.section.fields!.flatMap((field) =>
      field.type === "group" && "fields" in field ? field.fields.map((child) => child.id) : [],
    );
    expect(fields).toEqual(
      expect.arrayContaining(
        ["placement", "followActiveWindow", "claimMode"].map((key) => prefix + key),
      ),
    );
    expect(fields.includes("terminal.shell")).toBe(id === "terminal");
    expect(fields.includes("terminal.cwd")).toBe(id === "terminal");
    expect(updateSettings).not.toHaveBeenCalled();
    expect(writeAppearance).not.toHaveBeenCalled();
    expect(definition.source.get(id + ".appearance.size")).toBe(14);
    expect(definition.source.get(prefix + "followActiveWindow")).toBe(true);
    await definition.source.set(prefix + "placement", "bottom");
    expect(updateSettings).toHaveBeenCalledExactlyOnceWith({ rexPlacement: "bottom" });
    expect(settings.rexFollowActiveWindow).toBe(true);
    await definition.source.set(id + ".appearance.size", 16);
    expect(writeAppearance).toHaveBeenCalledOnce();
    expect(definition.source.get(id + ".appearance.size")).toBe(16);
  });
});
