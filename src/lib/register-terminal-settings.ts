import type { Plugin } from "@lapis-notes/api";
import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
import {
  parseTerminalPluginSettings,
  REX_CLAIM_SETTING_ID,
  REX_FOLLOW_SETTING_ID,
  REX_PLACEMENT_SETTING_ID,
  TERMINAL_CWD_SETTING_ID,
  TERMINAL_MUX_CLAIM_MODES,
  TERMINAL_MUX_PLACEMENTS,
  TERMINAL_REX_CLAIM_SETTING_ID,
  TERMINAL_REX_FOLLOW_SETTING_ID,
  TERMINAL_REX_PLACEMENT_SETTING_ID,
  TERMINAL_SHELL_SETTING_ID,
  type TerminalPluginSettings,
} from "./terminal-settings";

type SettingsHost = Pick<Plugin, "app" | "id" | "register"> & {
  getSettings(): TerminalPluginSettings;
  updateSettings(patch: Partial<TerminalPluginSettings>): Promise<void>;
};

type SettingsSection = Parameters<
  NonNullable<ReturnType<typeof getWorkspaceHostBinding>>["controller"]["registerSettingsSection"]
>[0];
type SettingsField = NonNullable<SettingsSection["fields"]>[number];

/** One settings field and the plugin setting it holds. */
type BoundField = { key: keyof TerminalPluginSettings; field: SettingsField };

/** Rex window fields (LPT-030) under the given setting IDs. */
function rexWindowFields(ids: {
  placement: string;
  follow: string;
  claim: string;
}): BoundField[] {
  return [
    {
      key: "rexPlacement",
      field: {
        id: ids.placement,
        type: "enum" as const,
        options: [
          { value: TERMINAL_MUX_PLACEMENTS[0], label: "Bottom panel" },
          { value: TERMINAL_MUX_PLACEMENTS[1], label: "Main area" },
        ],
        title: "Rex window placement",
        description:
          "Where attached Rex windows open. Each Rex window gets its own tab.",
        default: "main",
      },
    },
    {
      key: "rexFollowActiveWindow",
      field: {
        id: ids.follow,
        type: "boolean" as const,
        title: "Follow the active Rex window",
        description:
          "Reveal the tab of the window Rex marks active, including changes made in other Rex clients.",
        default: false,
      },
    },
    {
      key: "rexClaimMode",
      field: {
        id: ids.claim,
        type: "enum" as const,
        options: [
          { value: TERMINAL_MUX_CLAIM_MODES[0], label: "Ask with Take control" },
          { value: TERMINAL_MUX_CLAIM_MODES[1], label: "Take control on focus" },
        ],
        title: "Rex pane control",
        description:
          "How Lapis takes size control of a pane that another Rex client controls.",
        default: "focus",
      },
    },
  ];
}

/**
 * Registers a host settings section whose fields mirror plugin settings.
 * Every update persists the host's settings file, so startup writes only
 * values that differ from what the host already holds (LPT-030).
 */
function bindSettingsSection(
  plugin: SettingsHost,
  section: Omit<SettingsSection, "fields" | "sourcePluginId">,
  fields: BoundField[],
): void {
  let binding: ReturnType<typeof getWorkspaceHostBinding>;
  try {
    binding = getWorkspaceHostBinding(plugin.app.workspace);
  } catch {
    return;
  }
  if (!binding) return;

  const controller = binding.controller;
  const settings = plugin.getSettings();
  const ids = new Set(fields.map(({ field }) => field.id));

  plugin.register(
    controller.registerSettingsSection({
      ...section,
      sourcePluginId: plugin.id,
      fields: fields.map(({ field }) => field),
    }),
  );
  const current = controller.settings.getSnapshot().values;
  for (const { key, field } of fields) {
    if (!Object.is(current[field.id], settings[key])) {
      controller.settings.update(field.id, settings[key]);
    }
  }

  const changeRef = controller.settings.on("change", (event) => {
    if (typeof event.id !== "string" || !ids.has(event.id)) return;
    const values = controller.settings.getSnapshot().values;
    const next: Record<string, unknown> = { ...plugin.getSettings() };
    for (const { key, field } of fields) {
      const value = values[field.id];
      next[key] = field.type === "string" ? String(value ?? "") : value;
    }
    void plugin.updateSettings(parseTerminalPluginSettings(next));
  });
  plugin.register(() => controller.settings.offref(changeRef));
}

export function registerTerminalSettings(plugin: SettingsHost): void {
  bindSettingsSection(
    plugin,
    {
      id: "terminal",
      title: "Terminal",
      description: "Interactive shell start directory, shell binary, and Rex windows.",
      icon: "square-terminal",
      order: 45,
      navigationGroupId: "core-plugins",
    },
    [
      {
        key: "shell",
        field: {
          id: TERMINAL_SHELL_SETTING_ID,
          type: "string" as const,
          title: "Shell path",
          description:
            "Absolute shell binary. Leave empty to use $SHELL.",
          default: "",
          placeholder: "/bin/zsh",
        },
      },
      {
        key: "cwd",
        field: {
          id: TERMINAL_CWD_SETTING_ID,
          type: "string" as const,
          title: "Start directory",
          description:
            "Directory for new sessions. Leave empty to use the desktop vault path or the native host workspace.",
          default: "",
          placeholder: "notes",
        },
      },
      ...rexWindowFields({
        placement: TERMINAL_REX_PLACEMENT_SETTING_ID,
        follow: TERMINAL_REX_FOLLOW_SETTING_ID,
        claim: TERMINAL_REX_CLAIM_SETTING_ID,
      }),
    ],
  );
}

export const REX_SETTINGS_SECTION_ID = "rex";

/** The standalone Rex plugin's window settings (LPT-042). */
export function registerRexSettings(plugin: SettingsHost): void {
  bindSettingsSection(
    plugin,
    {
      id: REX_SETTINGS_SECTION_ID,
      title: "Rex",
      description: "Where Rex windows open and how Lapis takes pane control.",
      icon: "square-terminal",
      order: 46,
      navigationGroupId: "core-plugins",
    },
    rexWindowFields({
      placement: REX_PLACEMENT_SETTING_ID,
      follow: REX_FOLLOW_SETTING_ID,
      claim: REX_CLAIM_SETTING_ID,
    }),
  );
}
