import type { TerminalAppearanceOptions } from "../renderers/ghostty-engine";
import type { PluginSettingsDefinition } from "@lapis-notes/api";

type Field = Extract<
  NonNullable<PluginSettingsDefinition["section"]["fields"]>[number],
  { type: "enum" | "number" | "integer" | "boolean" | "string" }
>;
function choice(
  id: string,
  title: string,
  description: string,
  values: string[],
  initial = values[0]!,
): Field {
  return {
    id,
    title,
    description,
    type: "enum",
    default: initial,
    options: values.map((value) => ({ value, label: value })),
  };
}
function number(
  id: string,
  title: string,
  description: string,
  value: number,
  minimum: number,
  maximum: number,
): Field {
  return {
    id,
    title,
    description,
    type: id === "size" ? "number" : "integer",
    default: value,
    minimum,
    maximum,
  };
}
function toggle(id: string, title: string, description: string, value: boolean): Field {
  return { id, title, description, type: "boolean", default: value };
}
export const fonts = [
  "Andale Mono",
  "Courier New",
  "Fira Code",
  "JetBrainsMono Nerd Font Mono",
  "JetBrainsMonoNL Nerd Font Mono",
  "Menlo",
  "MesloLGS NF",
  "Monaco",
  "PT Mono",
  "SauceCodePro Nerd Font",
  "SauceCodePro Nerd Font Mono",
  "Source Code Pro",
  "SpaceMono Nerd Font",
  "Symbols Nerd Font Mono",
  "monospace",
];
export const placements = [
  { position: "Top", command: "above", label: "Tabs Above" },
  { position: "Bottom", command: "below", label: "Tabs Below" },
  { position: "Left", command: "left", label: "Tabs on the Left" },
  { position: "Right", command: "right", label: "Tabs on the Right" },
] as const;

export const cursorStyles = ["Block", "Bar", "Underline"];

const groups = [
  {
    id: "interface",
    title: "Interface",
    fields: [
      choice(
        "placement",
        "Toolbar position",
        "Place tabs above or below the panes, or in a sidebar on either side.",
        placements.map(({ position }) => position),
      ),
      toggle(
        "workspaceTabs",
        "Open terminal tabs as Lapis tabs",
        "Open new terminal tabs in separate Lapis workspace tabs. Turn off to keep tabs inside this view.",
        false,
      ),
      toggle(
        "confirmTabClose",
        "Confirm before closing a tab",
        "Click the tab’s close button twice to close it and its panes.",
        true,
      ),
      toggle(
        "confirmClose",
        "Confirm before closing a pane",
        "Require a second click on the close button to close a pane.",
        true,
      ),
    ],
  },
  {
    id: "typography",
    title: "Typography",
    fields: [
      choice(
        "family",
        "Terminal font",
        "Choose the typeface for text inside terminal panes.",
        fonts,
        "Menlo",
      ),
      number(
        "size",
        "Font size (pt)",
        "Set the size of terminal text using the same scale as Rex Desktop.",
        12,
        7,
        36,
      ),
    ],
  },
  {
    id: "advanced-font",
    title: "Advanced font settings",
    fields: [
      toggle("smoothing", "Font smoothing", "Soften the edges of terminal characters.", true),
      {
        id: "fallback",
        title: "Fallback fonts",
        description: "List fonts in the order to try for missing characters, separated by commas.",
        type: "string",
        default: "monospace",
      } satisfies Field,
    ],
  },
  {
    id: "cursor",
    title: "Cursor",
    fields: [
      choice(
        "cursorStyle",
        "Cursor style",
        "Choose a block, bar, or underline for the focused terminal cursor.",
        cursorStyles,
      ),
      toggle(
        "cursorBlink",
        "Blink cursor",
        "Blink the cursor in the focused pane. Turn off for a steady cursor.",
        true,
      ),
    ],
  },
  {
    id: "tabs-activity",
    title: "Tabs and activity",
    fields: [
      choice(
        "activityGroup",
        "Group Activity by",
        "Group programs by priority or by the session they belong to.",
        ["Priority", "Session"],
      ),
      number(
        "icons",
        "Show tab icons",
        "Limit how many pane icons appear on each tab. Set to zero to hide them.",
        3,
        0,
        5,
      ),
      choice(
        "color",
        "Use color for tab icons",
        "Choose which tabs display their icons in color.",
        ["Always", "Selected tab", "Never"],
      ),
      toggle(
        "fill",
        "Tabs fill available space",
        "Stretch tabs across the available width when they appear above or below the panes.",
        false,
      ),
      toggle(
        "indicators",
        "Show activity in tabs",
        "Show a status indicator on a tab when a program is working or needs attention.",
        true,
      ),
      toggle(
        "idle",
        "Include idle processes in activity",
        "Keep programs that report an idle status in the Activity list.",
        true,
      ),
    ],
  },
];
const fields = groups.flatMap((group) => group.fields);
export class TerminalPreferences {
  values = $state<Record<string, unknown>>(
    Object.fromEntries(fields.map((field) => [field.id, field.default])),
  );
  constructor(readonly pluginId: string) {}
  defaultSize = 12;
  #hostFamily?: string;
  #overrides: Record<string, unknown> = {};
  #write: () => Promise<void> = async () => {};
  load(data: unknown, write: () => Promise<void>, host?: TerminalAppearanceOptions) {
    this.defaultSize = host?.fontSize ?? 12;
    this.#hostFamily = host?.fontFamily;
    this.#write = write;
    this.#overrides = {};
    const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    for (const field of fields) {
      const supplied = record[field.id];
      const value = this.normalize(field, supplied);
      this.values[field.id] = value ?? this.defaultValue(field);
      if (value !== undefined) this.#overrides[field.id] = value;
    }
  }
  private defaultValue(field: Field) {
    if (field.id === "size") return this.defaultSize;
    if (field.id === "family") return this.#hostFamily ?? field.default;
    return field.default;
  }
  snapshot() {
    return { ...this.#overrides };
  }
  private normalize(field: Field, value: unknown) {
    if (field.type === "integer" || field.type === "number") {
      if (
        (typeof value !== "number" && typeof value !== "string") ||
        String(value).trim() === "" ||
        !Number.isFinite(Number(value))
      )
        return;
      return Math.min(
        field.maximum!,
        Math.max(
          field.minimum!,
          field.type === "integer" ? Math.round(Number(value)) : Number(value),
        ),
      );
    }
    if (field.type === "boolean") return typeof value === "boolean" ? value : undefined;
    if (field.id === "family" && this.#hostFamily && value === this.#hostFamily)
      return this.#hostFamily;
    if (field.type === "enum" && !field.options?.some((option) => option.value === value)) return;
    return typeof value === "string" ? value : undefined;
  }
  #key(id: string) {
    const prefix = this.pluginId + ".appearance.";
    return id.startsWith(prefix) ? id.slice(prefix.length) : id;
  }
  #listeners = new Set<(id?: string) => void>();
  get = (id: string) => this.values[this.#key(id)];
  set = async (id: string, value: unknown) => {
    const key = this.#key(id);
    const field = fields.find((item) => item.id === key);
    if (!field) return;
    value = this.normalize(field, value);
    if (value === undefined || this.values[key] === value) return;
    this.values[key] = value;
    this.#overrides[key] = value;
    for (const listener of this.#listeners) listener(this.pluginId + ".appearance." + key);
    await this.#write();
  };
  subscribe = (listener: (id?: string) => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  get family() {
    return String(this.values.family) + ", " + (this.values.fallback || "monospace");
  }
  get sizePx() {
    // AppKit points and CSS pixels are both logical display units at default zoom.
    return Number(this.values.size);
  }
  notify() {
    for (const listener of this.#listeners) listener();
  }
  groups(): NonNullable<PluginSettingsDefinition["section"]["fields"]> {
    return groups.map((group) => ({
      type: "group",
      id: this.pluginId + ".appearance.group." + group.id,
      title: group.title,
      fields: group.fields.map((field): Field => {
        const id = this.pluginId + ".appearance." + field.id;
        if (field.type === "number" && field.id === "size")
          return { ...field, id, default: this.defaultSize };
        if (field.type === "enum" && field.id === "family" && this.#hostFamily) {
          const options = field.options ?? [];
          return {
            ...field,
            id,
            default: this.#hostFamily,
            options: fonts.includes(this.#hostFamily)
              ? options
              : [{ label: this.#hostFamily, value: this.#hostFamily }, ...options],
          };
        }
        return { ...field, id };
      }),
    }));
  }
}
