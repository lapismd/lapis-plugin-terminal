import type { Plugin } from "@lapis-notes/api";
import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
import type { TerminalPlugin } from "./terminal-plugin";
import {
  parseTerminalPluginSettings,
  TERMINAL_CWD_SETTING_ID,
  TERMINAL_MUX_CLAIM_MODES,
  TERMINAL_MUX_PLACEMENTS,
  TERMINAL_REX_CLAIM_SETTING_ID,
  TERMINAL_REX_FOLLOW_SETTING_ID,
  TERMINAL_REX_PLACEMENT_SETTING_ID,
  TERMINAL_SHELL_SETTING_ID,
} from "./terminal-settings";

const SETTING_IDS = new Set([
  TERMINAL_SHELL_SETTING_ID,
  TERMINAL_CWD_SETTING_ID,
  TERMINAL_REX_PLACEMENT_SETTING_ID,
  TERMINAL_REX_FOLLOW_SETTING_ID,
  TERMINAL_REX_CLAIM_SETTING_ID,
]);

export function registerTerminalSettings(plugin: TerminalPlugin & Plugin): void {
  let binding: ReturnType<typeof getWorkspaceHostBinding>;
  try {
    binding = getWorkspaceHostBinding(plugin.app.workspace);
  } catch {
    return;
  }
  if (!binding) return;

  const controller = binding.controller;
  const settings = plugin.getSettings();

  plugin.register(
    controller.registerSettingsSection({
      id: "terminal",
      title: "Terminal",
      description: "Interactive shell start directory, shell binary, and Rex windows.",
      icon: "square-terminal",
      order: 45,
      navigationGroupId: "core-plugins",
      sourcePluginId: plugin.id,
      fields: [
        {
          id: TERMINAL_SHELL_SETTING_ID,
          type: "string" as const,
          title: "Shell path",
          description:
            "Absolute shell binary. Leave empty to use $SHELL.",
          default: "",
          placeholder: "/bin/zsh",
        },
        {
          id: TERMINAL_CWD_SETTING_ID,
          type: "string" as const,
          title: "Start directory",
          description:
            "Directory for new sessions. Leave empty to use the desktop vault path or the native host workspace.",
          default: "",
          placeholder: "notes",
        },
        {
          id: TERMINAL_REX_PLACEMENT_SETTING_ID,
          type: "enum" as const,
          options: [
            { value: TERMINAL_MUX_PLACEMENTS[0], label: "Bottom panel" },
            { value: TERMINAL_MUX_PLACEMENTS[1], label: "Main area" },
          ],
          title: "Rex window placement",
          description:
            "Where attached Rex windows open. Each Rex window gets its own tab.",
          default: "bottom",
        },
        {
          id: TERMINAL_REX_FOLLOW_SETTING_ID,
          type: "boolean" as const,
          title: "Follow the active Rex window",
          description:
            "Reveal the tab of the window Rex marks active, including changes made in other Rex clients.",
          default: false,
        },
        {
          id: TERMINAL_REX_CLAIM_SETTING_ID,
          type: "enum" as const,
          options: [
            { value: TERMINAL_MUX_CLAIM_MODES[0], label: "Ask with Take control" },
            { value: TERMINAL_MUX_CLAIM_MODES[1], label: "Take control on focus" },
          ],
          title: "Rex pane control",
          description:
            "How Lapis takes size control of a pane that another Rex client controls.",
          default: "manual",
        },
      ],
    }),
  );
  // Every update persists the host's settings file, so startup writes only
  // values that differ from what the host already holds (LPT-030).
  const current = controller.settings.getSnapshot().values;
  const sync = (id: string, value: unknown) => {
    if (!Object.is(current[id], value)) controller.settings.update(id, value);
  };
  sync(TERMINAL_SHELL_SETTING_ID, settings.shell);
  sync(TERMINAL_CWD_SETTING_ID, settings.cwd);
  sync(TERMINAL_REX_PLACEMENT_SETTING_ID, settings.rexPlacement);
  sync(TERMINAL_REX_FOLLOW_SETTING_ID, settings.rexFollowActiveWindow);
  sync(TERMINAL_REX_CLAIM_SETTING_ID, settings.rexClaimMode);

  const changeRef = controller.settings.on("change", (event) => {
    if (typeof event.id !== "string" || !SETTING_IDS.has(event.id)) return;
    const values = controller.settings.getSnapshot().values;
    void plugin.updateSettings(
      parseTerminalPluginSettings({
        [TERMINAL_SHELL_SETTING_ID]: String(values[TERMINAL_SHELL_SETTING_ID] ?? ""),
        [TERMINAL_CWD_SETTING_ID]: String(values[TERMINAL_CWD_SETTING_ID] ?? ""),
        [TERMINAL_REX_PLACEMENT_SETTING_ID]: values[TERMINAL_REX_PLACEMENT_SETTING_ID],
        [TERMINAL_REX_FOLLOW_SETTING_ID]: values[TERMINAL_REX_FOLLOW_SETTING_ID],
        [TERMINAL_REX_CLAIM_SETTING_ID]: values[TERMINAL_REX_CLAIM_SETTING_ID],
      }),
    );
  });
  plugin.register(() => controller.settings.offref(changeRef));
}
