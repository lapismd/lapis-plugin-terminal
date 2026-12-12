export const TERMINAL_SHELL_SETTING_ID = "terminal.shell";
export const TERMINAL_CWD_SETTING_ID = "terminal.cwd";
export const TERMINAL_REX_PLACEMENT_SETTING_ID = "terminal.rex.placement";
export const TERMINAL_REX_FOLLOW_SETTING_ID = "terminal.rex.followActiveWindow";
export const TERMINAL_REX_CLAIM_SETTING_ID = "terminal.rex.claimMode";
/** The standalone Rex plugin's setting IDs (LPT-042). */
export const REX_PLACEMENT_SETTING_ID = "rex.placement";
export const REX_FOLLOW_SETTING_ID = "rex.followActiveWindow";
export const REX_CLAIM_SETTING_ID = "rex.claimMode";

/** Where attached multiplexer windows open. */
export type TerminalMuxPlacement = "bottom" | "main";
/** `manual` shows Take control; `focus` claims a pane when it gains focus. */
export type TerminalMuxClaimSetting = "manual" | "focus";

export const TERMINAL_MUX_PLACEMENTS: readonly TerminalMuxPlacement[] = ["bottom", "main"];
export const TERMINAL_MUX_CLAIM_MODES: readonly TerminalMuxClaimSetting[] = ["manual", "focus"];

export type TerminalPluginSettings = {
  shell: string;
  cwd: string;
  rexPlacement: TerminalMuxPlacement;
  rexFollowActiveWindow: boolean;
  rexClaimMode: TerminalMuxClaimSetting;
};

export const DEFAULT_TERMINAL_SETTINGS: TerminalPluginSettings = {
  shell: "",
  cwd: "",
  rexPlacement: "main",
  rexFollowActiveWindow: false,
  rexClaimMode: "focus",
};

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

function trimSetting(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseTerminalPluginSettings(
  stored: unknown,
): TerminalPluginSettings {
  const record =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  return {
    shell: trimSetting(record.shell ?? record[TERMINAL_SHELL_SETTING_ID]),
    cwd: trimSetting(record.cwd ?? record[TERMINAL_CWD_SETTING_ID]),
    rexPlacement: pick(
      record.rexPlacement ?? record[TERMINAL_REX_PLACEMENT_SETTING_ID],
      TERMINAL_MUX_PLACEMENTS,
      DEFAULT_TERMINAL_SETTINGS.rexPlacement,
    ),
    rexFollowActiveWindow: flag(
      record.rexFollowActiveWindow ?? record[TERMINAL_REX_FOLLOW_SETTING_ID],
      DEFAULT_TERMINAL_SETTINGS.rexFollowActiveWindow,
    ),
    rexClaimMode: pick(
      record.rexClaimMode ?? record[TERMINAL_REX_CLAIM_SETTING_ID],
      TERMINAL_MUX_CLAIM_MODES,
      DEFAULT_TERMINAL_SETTINGS.rexClaimMode,
    ),
  };
}

export type TerminalSettingsStore = {
  readonly settings: TerminalPluginSettings;
  hydrate(stored: unknown): void;
  replace(next: Partial<TerminalPluginSettings>): void;
};

export function createTerminalSettingsStore(
  initial?: unknown,
): TerminalSettingsStore {
  let settings = parseTerminalPluginSettings(initial);

  return {
    get settings() {
      return settings;
    },
    hydrate(stored) {
      settings = parseTerminalPluginSettings(stored);
    },
    replace(next) {
      settings = parseTerminalPluginSettings({ ...settings, ...next });
    },
  };
}
