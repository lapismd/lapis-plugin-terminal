import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMINAL_SETTINGS, type TerminalPluginSettings } from "./terminal-settings";

const host = vi.hoisted(() => ({
  values: {} as Record<string, unknown>,
  update: vi.fn(() => true),
  sections: [] as Array<{ id: string; sourcePluginId?: string; fields: Array<{ id: string }> }>,
  change: null as ((event: { id?: string }) => void) | null,
}));

vi.mock("@lapis-notes/api/workspace-host", () => ({
  getWorkspaceHostBinding: () => ({
    controller: {
      registerSettingsSection: (section: (typeof host.sections)[number]) => {
        host.sections.push(section);
        return () => {};
      },
      settings: {
        getSnapshot: () => ({ values: host.values }),
        update: host.update,
        on: (_name: string, listener: (event: { id?: string }) => void) => {
          host.change = listener;
          return {};
        },
        offref: () => {},
      },
    },
  }),
}));

const { registerRexSettings, registerTerminalSettings, REX_SETTINGS_SECTION_ID } = await import(
  "./register-terminal-settings"
);

function register(settings: TerminalPluginSettings) {
  registerTerminalSettings({
    id: "terminal",
    app: { workspace: {} },
    getSettings: () => settings,
    register: () => {},
    updateSettings: async () => {},
  } as never);
}

const stored = {
  "terminal.shell": "",
  "terminal.cwd": "",
  "terminal.rex.placement": "main",
  "terminal.rex.followActiveWindow": false,
  "terminal.rex.claimMode": "focus",
};

describe("terminal settings registration (LPT-030)", () => {
  beforeEach(() => {
    host.update.mockClear();
    host.values = { ...stored };
    host.sections = [];
    host.change = null;
  });

  it("keeps the Terminal section and its setting IDs", () => {
    register(DEFAULT_TERMINAL_SETTINGS);
    expect(host.sections).toHaveLength(1);
    expect(host.sections[0]).toMatchObject({ id: "terminal", sourcePluginId: "terminal" });
    expect(host.sections[0]!.fields.map((field) => field.id)).toEqual(Object.keys(stored));
  });

  it("registers only Rex fields in the standalone Rex section (LPT-042)", async () => {
    host.values = {};
    const updates: unknown[] = [];
    registerRexSettings({
      id: "rex",
      app: { workspace: {} },
      getSettings: () => DEFAULT_TERMINAL_SETTINGS,
      register: () => {},
      updateSettings: async (patch: unknown) => {
        updates.push(patch);
      },
    } as never);
    expect(host.sections[0]).toMatchObject({ id: REX_SETTINGS_SECTION_ID, sourcePluginId: "rex" });
    expect(host.sections[0]!.fields.map((field) => field.id)).toEqual([
      "rex.placement",
      "rex.followActiveWindow",
      "rex.claimMode",
    ]);
    expect(host.update.mock.calls).toEqual([
      ["rex.placement", "main"],
      ["rex.followActiveWindow", false],
      ["rex.claimMode", "focus"],
    ]);
    host.values = { "rex.placement": "bottom", "rex.followActiveWindow": true, "rex.claimMode": "x" };
    host.change?.({ id: "terminal.shell" });
    host.change?.({ id: "rex.placement" });
    expect(updates).toEqual([
      { ...DEFAULT_TERMINAL_SETTINGS, rexPlacement: "bottom", rexFollowActiveWindow: true },
    ]);
  });

  it("writes nothing at startup when the host already holds the values", () => {
    register(DEFAULT_TERMINAL_SETTINGS);
    expect(host.update).not.toHaveBeenCalled();
  });

  it("writes only the values that differ", () => {
    register({ ...DEFAULT_TERMINAL_SETTINGS, shell: "/bin/zsh" });
    expect(host.update).toHaveBeenCalledExactlyOnceWith("terminal.shell", "/bin/zsh");
  });
});
