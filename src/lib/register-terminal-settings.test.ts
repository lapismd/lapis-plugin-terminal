import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMINAL_SETTINGS, type TerminalPluginSettings } from "./terminal-settings";

const host = vi.hoisted(() => ({
  values: {} as Record<string, unknown>,
  update: vi.fn(() => true),
}));

vi.mock("@lapis-notes/api/workspace-host", () => ({
  getWorkspaceHostBinding: () => ({
    controller: {
      registerSettingsSection: () => () => {},
      settings: {
        getSnapshot: () => ({ values: host.values }),
        update: host.update,
        on: () => ({}),
        offref: () => {},
      },
    },
  }),
}));

const { registerTerminalSettings } = await import("./register-terminal-settings");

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
  "terminal.rex.placement": "bottom",
  "terminal.rex.followActiveWindow": false,
  "terminal.rex.claimMode": "manual",
};

describe("terminal settings registration (LPT-030)", () => {
  beforeEach(() => {
    host.update.mockClear();
    host.values = { ...stored };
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
