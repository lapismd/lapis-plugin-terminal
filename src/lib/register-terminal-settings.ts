import type { Plugin, PluginSettingsDefinition } from "@lapis-notes/api";
import type { TerminalInterface } from "./interface/terminal-interface";
import {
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

type SettingsHost = Pick<Plugin, "id" | "registerSettingsSection"> & {
  terminalUI: TerminalInterface;
  getSettings(): TerminalPluginSettings;
  updateSettings(patch: Partial<TerminalPluginSettings>): Promise<void>;
};

type SettingsSection = PluginSettingsDefinition["section"];
type SettingsField = NonNullable<SettingsSection["fields"]>[number];

/** One settings field and the plugin setting it holds. */
type BoundField = { key: keyof TerminalPluginSettings; field: SettingsField };

/** Rex window fields (LPT-030) under the given setting IDs. */
function rexWindowFields(ids: { placement: string; follow: string; claim: string }): BoundField[] {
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
        description: "Where attached Rex windows open. Each Rex window gets its own tab.",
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
        description: "How Lapis takes size control of a pane that another Rex client controls.",
        default: "focus",
      },
    },
  ];
}

function bindSettingsSection(
  plugin: SettingsHost,
  section: Omit<SettingsSection, "fields" | "sourcePluginId">,
  fields: BoundField[],
) {
  const appearance = plugin.terminalUI.preferences;
  const byId = new Map(fields.map((entry) => [entry.field.id, entry.key]));
  const groups: SettingsField[] = [];
  for (const [id, title] of [
    ["shell", "Shell sessions"],
    ["rex", "Rex windows"],
  ]) {
    const options = fields
      .filter(({ key }) => key.startsWith("rex") === (id === "rex"))
      .map(({ field }) => field);
    if (options.length)
      groups.push({
        type: "group",
        id: plugin.id + ".group." + id,
        title: title!,
        fields: options,
      });
  }
  return plugin.registerSettingsSection({
    section: { ...section, sourcePluginId: plugin.id, fields: [...appearance.groups(), ...groups] },
    source: {
      get(id) {
        const key = byId.get(id);
        return key ? plugin.getSettings()[key] : appearance.get(id);
      },
      async set(id, value) {
        const key = byId.get(id);
        if (key) await plugin.updateSettings({ [key]: value });
        else await appearance.set(id, value);
      },
      subscribe: appearance.subscribe,
    },
  });
}

export function registerTerminalSettings(plugin: SettingsHost) {
  return bindSettingsSection(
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
          description: "Absolute shell binary. Leave empty to use $SHELL.",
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
export function registerRexSettings(plugin: SettingsHost) {
  return bindSettingsSection(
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
