import { describe, expect, it } from "vitest";
import {
  createTerminalSettingsStore,
  DEFAULT_TERMINAL_SETTINGS,
  parseTerminalPluginSettings,
} from "./terminal-settings";

const MUX_DEFAULTS = {
  rexPlacement: "main",
  rexFollowActiveWindow: false,
  rexClaimMode: "manual",
} as const;

describe("terminal settings", () => {
  it("defaults optional shell and cwd to empty values", () => {
    expect(parseTerminalPluginSettings(null)).toEqual({ shell: "", cwd: "", ...MUX_DEFAULTS });
    expect(parseTerminalPluginSettings({})).toEqual(DEFAULT_TERMINAL_SETTINGS);
  });

  it("ignores legacy renderer values while retaining shell and cwd", () => {
    expect(parseTerminalPluginSettings({
      renderer: "xterm",
      "terminal.renderer": "xterm",
      shell: " /bin/zsh ",
      cwd: " notes ",
    })).toEqual({ shell: "/bin/zsh", cwd: "notes", ...MUX_DEFAULTS });
  });

  it("replaces the settings used by new sessions", () => {
    const store = createTerminalSettingsStore();
    store.replace({ shell: "/bin/bash", cwd: "vault" });
    expect(store.settings).toEqual({ shell: "/bin/bash", cwd: "vault", ...MUX_DEFAULTS });
  });

  it("LPT-030 reads multiplexer settings by key and rejects unknown values", () => {
    expect(parseTerminalPluginSettings({
      "terminal.rex.placement": "bottom",
      "terminal.rex.followActiveWindow": true,
      "terminal.rex.claimMode": "focus",
    })).toMatchObject({
      rexPlacement: "bottom",
      rexFollowActiveWindow: true,
      rexClaimMode: "focus",
    });
    expect(parseTerminalPluginSettings({
      rexPlacement: "left",
      rexFollowActiveWindow: "yes",
      rexClaimMode: "steal",
    })).toMatchObject(MUX_DEFAULTS);
  });
});
