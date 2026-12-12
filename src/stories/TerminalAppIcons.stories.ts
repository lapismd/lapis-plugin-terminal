import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, within } from "storybook/test";
import { MUX_APPS, MUX_EXECUTABLE_ICON, MUX_TERMINAL_ICON } from "../lib/mux/app-registry";
import MuxAppIconGallery from "./MuxAppIconGallery.svelte";

// LPT-039: every bundled application icon the registry can show, at the
// tab (12px), pane header (16px) and enlarged (32px) sizes.
const meta = {
  title: "Plugins/Terminal/App Icons",
  component: MuxAppIconGallery,
  tags: ["visual-pending"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MuxAppIconGallery>;

export default meta;
type Story = StoryObj<typeof meta>;

const iconName = (icon: (typeof MUX_APPS)[number]["icon"]) => ("glyph" in icon ? icon.glyph : icon.lucide);

export const AllIcons: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const entries = await canvas.findAllByTestId("mux-app-icon-entry", {}, {timeout:15000});
    const expected = [
      ...MUX_APPS.map((app) => ({ id: app.id, icon: iconName(app.icon) })),
      { id: "executable", icon: iconName(MUX_EXECUTABLE_ICON) },
      { id: "terminal", icon: iconName(MUX_TERMINAL_ICON) },
    ];
    expect(entries).toHaveLength(expected.length);
    for (const { id, icon } of expected) {
      const entry = entries.find((node) => node.dataset.appId === id);
      expect(entry, id).toBeDefined();
      const icons = within(entry!).getAllByTestId("mux-app-icon");
      expect(icons).toHaveLength(3);
      for (const node of icons) {
        expect(node).toHaveAttribute("data-icon", icon);
        // Every icon draws something: a glyph path or a Lucide svg.
        expect(node.matches("svg") ? node.querySelector("path") : node.querySelector("svg")).not.toBeNull();
        expect(node.getBoundingClientRect().width).toBeGreaterThan(0);
      }
    }
  },
};
