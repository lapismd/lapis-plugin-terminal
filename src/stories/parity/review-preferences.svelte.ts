import type { PluginSettingsDefinition } from "@lapis-notes/api";

type Field = Extract<
  NonNullable<PluginSettingsDefinition["section"]["fields"]>[number],
  { type: "enum" | "number" | "integer" | "boolean" | "string" }
>;
function choice(id: string, title: string, values: string[], initial = values[0]!): Field {
  return {
    id,
    title,
    type: "enum",
    default: initial,
    options: values.map((value) => ({ value, label: value })),
  };
}
function number(id: string, title: string, value: number, minimum: number, maximum: number): Field {
  return { id, title, type: "integer", default: value, minimum, maximum };
}
function toggle(id: string, title: string, value: boolean): Field {
  return { id, title, type: "boolean", default: value };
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

const groups = [
  {
    id: "interface",
    title: "Interface",
    fields: [
      choice(
        "placement",
        "Toolbar position",
        placements.map(({ position }) => position),
      ),
      toggle("confirmClose", "Confirm before closing a pane", true),
    ],
  },
  {
    id: "typography",
    title: "Typography",
    fields: [
      choice("family", "Terminal font", fonts, "Menlo"),
      choice("face", "Font style", ["Regular", "Bold", "Italic"]),
      number("size", "Font size (pt)", 12, 7, 36),
      number("height", "Line height adjustment (%)", 0, -20, 100),
    ],
  },
  {
    id: "advanced-font",
    title: "Advanced font settings",
    fields: [
      number("spacing", "Character spacing (px)", 0, -2, 8),
      toggle("ligatures", "Ligatures", true),
      toggle("smoothing", "Font smoothing", true),
      choice("emphasis", "Render bold and italic", ["Both", "Bold only", "Italic only", "Neither"]),
      choice("boldFace", "Bold face", ["Automatic (Bold)", "Regular"]),
      choice("italicFace", "Italic face", ["Automatic (Italic)", "Regular"]),
      choice("boldItalicFace", "Bold italic face", ["Automatic (Bold Italic)", "Regular"]),
      {
        id: "fallback",
        title: "Fallback fonts",
        type: "string",
        default: "monospace",
      } satisfies Field,
    ],
  },
  {
    id: "tabs-activity",
    title: "Tabs and activity",
    fields: [
      number("icons", "Show tab icons", 3, 0, 5),
      choice("color", "Use color for tab icons", ["Always", "Selected tab", "Never"]),
      toggle("fill", "Tabs fill available space", false),
      toggle("indicators", "Show activity in tabs", true),
      toggle("idle", "Include idle processes in activity", true),
    ],
  },
];
const fields = groups.flatMap((group) => group.fields);
export class ReviewPreferences {
  values = $state<Record<string, unknown>>(
    Object.fromEntries(fields.map((field) => [field.id, field.default])),
  );
  #listeners = new Set<(id?: string) => void>();
  get = (id: string) => this.values[id.replace(/^terminal\.appearance\./, "")];
  set = async (id: string, value: unknown) => {
    const key = id.replace(/^terminal\.appearance\./, "");
    const field = fields.find((item) => item.id === key);
    if (!field) return;
    if (field.type === "integer") {
      if (value === "" || !Number.isFinite(Number(value))) return;
      value = Math.min(field.maximum!, Math.max(field.minimum!, Math.round(Number(value))));
    }
    if (this.values[key] === value) return;
    this.values[key] = value;
    for (const listener of this.#listeners) listener("terminal.appearance." + key);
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
    return (Number(this.values.size) * 96) / 72;
  }
  definition(): PluginSettingsDefinition {
    return {
      section: {
        id: "terminal-appearance",
        title: "Terminal appearance",
        icon: "square-terminal",
        navigationGroupId: "core-plugins",
        fields: groups.map((group) => ({
          type: "group",
          id: "terminal.appearance.group." + group.id,
          title: group.title,
          fields: group.fields.map((field) => ({
            ...field,
            id: "terminal.appearance." + field.id,
          })),
        })),
      },
      source: this,
    };
  }
}
