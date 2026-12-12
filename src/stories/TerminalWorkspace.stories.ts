import type { App, Hotkey } from "@lapis-notes/api";
import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import rexGuide from "../../skills/lapis-rex/SKILL.md?raw";
import { placements } from "../lib/interface/terminal-preferences.svelte";
import TerminalWorkspaceDemo from "./TerminalWorkspaceDemo.svelte";

const meta = {
  title: "Plugins/Terminal/Workspace",
  component: TerminalWorkspaceDemo,
  tags: ["visual-pending"],
  args: { position: "Top", surface: "rex" },
  argTypes: {
    surface: { name: "Terminal mode", options: ["rex", "terminal"], control: "select" },
    position: {
      name: "Toolbar placement",
      options: ["Top", "Left", "Right", "Bottom"],
      control: "select",
    },
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TerminalWorkspaceDemo>;
export default meta;
type Story = StoryObj<typeof meta>;
function expectRinglessInput(input: HTMLElement) {
  expect(input).toHaveFocus();
  expect(getComputedStyle(input).outlineStyle).toBe("none");
  expect(getComputedStyle(input).boxShadow).toBe("none");
}

function expectMatchingCloseIcon(header: Element) {
  const close = header.querySelector('[data-icon="x"] svg')!;
  const neighbor =
    header.querySelector('.mux-pane-action:not([data-icon="x"]) svg') ??
    header.querySelector("svg")!;
  const actual = getComputedStyle(close);
  const expected = getComputedStyle(neighbor);
  expect(actual.width).toBe(expected.width);
  expect(actual.height).toBe(expected.height);
  expect(actual.strokeWidth).toBe(expected.strokeWidth);
  expect(actual.color).toBe(expected.color);
}

export const Rex: Story = {
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const palette = await ui.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
    await userEvent.click(palette);
    const search = await ui.findByRole("combobox", { name: /Search commands/ });
    await userEvent.type(search, "change terminal font");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(await ui.findByRole("option", { name: "Monaco" }));
    await waitFor(() => expect(ui.queryByRole("dialog")).toBeNull());
    const active = ui.getByRole("tab", { name: /Feature work/ });
    expect(
      within(active).getByTestId("pane-icons").querySelectorAll("[data-program]"),
    ).toHaveLength(2);
    const openAction = async (name: string) => {
      await userEvent.click(ui.getByRole("button", { name: "Command Palette" }));
      await userEvent.click(await ui.findByRole("option", { name, exact: true }));
    };
    await openAction("Show Next Tab");
    expect(await ui.findByRole("tab", { name: /Code review/, selected: true })).toBeVisible();
    await openAction("Close Tab");
    expect(canvasElement.querySelectorAll(".mux-window-tab-label")).toHaveLength(4);
    await userEvent.click(await ui.findByRole("option", { name: "Confirm Close Tab" }));
    await waitFor(() => expect(ui.queryByRole("tab", { name: /Code review/ })).toBeNull());
  },
};
export const NormalTerminal: Story = {
  args: { surface: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const strip = await ui.findByRole("tablist", { name: "Terminal windows" }, { timeout: 15000 });
    const pill = within(strip).getByRole("tab", { name: "Terminal 1" });
    expect(ui.queryByRole("button", { name: /Switch to Rex/ })).toBeNull();
    const pane = ui.getByRole("group", { name: "Terminal 1" });
    expectMatchingCloseIcon(pane.querySelector(".mux-pane-header")!);
    expect(pill).toHaveAttribute("aria-selected", "true");
    expect(getComputedStyle(strip).borderRadius).toBe("999px");
    expect(getComputedStyle(pane).borderRadius).toBe("12px");
    const main = pane.closest('[data-ui-component="app-shell"][data-ui-part="main"]')!;
    expect(getComputedStyle(main).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(pane).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(pane.getBoundingClientRect().top - strip.getBoundingClientRect().bottom).toBeCloseTo(
      4,
      0,
    );
    const button = await ui.findByRole("button", { name: "Show Activity" }, { timeout: 15000 });
    await userEvent.click(button);
    await waitFor(() => expect(ui.getByText("No reported status")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    const tabs = within(ui.getByRole("toolbar", { name: "Workspace tabs" }));
    const workspaceTabCount = tabs.getAllByRole("button", { name: /^Open .+ tab menu$/ }).length;
    expect(await tabs.findByText("Terminal 1", { exact: true })).toBeVisible();
    await userEvent.click(
      within(ui.getByRole("region", { name: "Terminal workspace" })).getByRole("button", {
        name: "New Terminal",
      }),
    );
    expect(await tabs.findByText("Terminal 2", { exact: true })).toBeVisible();
    expect(tabs.getAllByRole("button", { name: /^Open .+ tab menu$/ })).toHaveLength(
      workspaceTabCount,
    );
    const terminal = within(ui.getByRole("region", { name: "Terminal workspace" }));
    await userEvent.click(button);
    const activity = within(await ui.findByRole("region", { name: "Program activity" }));
    expect(activity.getAllByRole("button")).toHaveLength(2);
    await userEvent.click(activity.getByRole("button", { name: /Terminal 1/ }));
    expect(await tabs.findByText("Terminal 1", { exact: true })).toBeVisible();
    await userEvent.click(terminal.getByRole("button", { name: "Command Palette" }));
    await userEvent.type(await ui.findByRole("combobox", { name: /Search commands/ }), "Terminal 2");
    await userEvent.click(await ui.findByRole("option", { name: "Terminal 2" }));
    expect(await tabs.findByText("Terminal 2", { exact: true })).toBeVisible();
    await userEvent.click(terminal.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await ui.findByRole("option", { name: "Show Previous Tab" }));
    expect(await tabs.findByText("Terminal 1", { exact: true })).toBeVisible();
    await userEvent.click(terminal.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await ui.findByRole("option", { name: /Open Plugin Settings/ }));
    const settings = within(canvasElement.ownerDocument.body);
    await userEvent.click(await settings.findByRole("switch", { name: "Confirm before closing a tab" }));
    expect(settings.getByRole("switch", { name: "Confirm before closing a pane" })).toBeChecked();
    await userEvent.click(settings.getByRole("button", { name: "Close settings" }));
    const other = terminal.getByRole("tab", { name: "Terminal 2" });
    other.focus();
    await userEvent.click(within(other.parentElement!).getByTestId("mux-window-tab-close"));
    await waitFor(() => expect(other).not.toBeInTheDocument());
    expect(tabs.getByText("Terminal 1", { exact: true })).toBeVisible();
  },
};
export const InlinePalette: Story = { args: { initial: "palette" } };
export const FontActions: Story = { args: { initial: "fonts" } };
export const PluginSettings: Story = {
  args: { initial: "page" },
  play: async ({ canvasElement }) => {
    const body = canvasElement.ownerDocument.body;
    await within(body).findByRole("slider", { name: "Font size (pt)" }, { timeout: 15000 });
    const settings = body.querySelectorAll<HTMLElement>(
      '[data-ui-part="setting-item"][data-setting-id^="terminal.appearance."]',
    );
    expect(settings.length).toBeGreaterThan(0);
    for (const setting of settings) {
      const description = within(setting).getByRole("paragraph");
      expect(description).toBeVisible();
      expect(description).toHaveTextContent(/\S/);
    }
  },
};
export const ShowActivity: Story = { args: { initial: "activity" } };
export const DisconnectedActivity: Story = { args: { initial: "activity", offline: true } };
export const Dark: Story = { args: { initial: "palette" }, globals: { colorMode: "dark" } };
export const Narrow: Story = {
  args: { initial: "activity" },
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

/** Exercise the registry through real key events, including persisted overrides in the memory vault. */
export const ShortcutRegistration: Story = {
  args: { surface: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const trigger = await ui.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
    const mod = /mac/i.test(navigator.platform) ? "Meta" : "Control";
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}P{/Shift}{/${mod}}`);
    const input = await ui.findByRole("combobox", { name: /Search commands/ });
    await userEvent.type(input, "Show Activity");
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`);
    await userEvent.click(await ui.findByRole("button", { name: "Add shortcut" }));
    const recorder = await ui.findByRole("button", { name: /Press hotkey/ });
    expect(recorder).toHaveFocus();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    expect(recorder).toHaveTextContent("Y");
    await userEvent.keyboard("{Enter}");
    await ui.findByRole("button", { name: "Add shortcut" });
    await userEvent.click(ui.getByRole("button", { name: "Back to commands" }));
    await waitFor(() =>
      expect(ui.getByRole("option", { name: /Show Activity/ })).toHaveTextContent("Y"),
    );
    await userEvent.keyboard("{Escape}");
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}.{/${mod}}`);
    await waitFor(() => expect(ui.getByRole("dialog", { name: "Activity" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    await waitFor(() => expect(ui.getByRole("dialog", { name: "Activity" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await userEvent.click(trigger);
    await userEvent.type(
      await ui.findByRole("combobox", { name: /Search commands/ }),
      "Show Activity",
    );
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`);
    await userEvent.click(await ui.findByRole("button", { name: /Remove .*Y binding/ }));
    await userEvent.click(ui.getByRole("button", { name: "Back to commands" }));
    expect(ui.getByRole("option", { name: /Show Activity/ })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    expect(ui.queryByRole("dialog")).toBeNull();
  },
};

// Disabled buttons are skipped by axe. Measure the label and fill after the
// button opacity is composited over the actual dialog in each theme.
function bindingLabelContrast(button: HTMLElement, dialog: HTMLElement) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const style = getComputedStyle(button);
  function luminance(paint: string) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = getComputedStyle(dialog).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    ctx.globalAlpha = Number(style.opacity);
    ctx.fillStyle = paint;
    ctx.fillRect(0, 0, 1, 1);
    const channels = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
  }
  const text = luminance(style.color);
  const fill = luminance(style.backgroundColor);
  return (Math.max(text, fill) + 0.05) / (Math.min(text, fill) + 0.05);
}

async function checkKeybindingEditor(canvasElement: HTMLElement, pluginId: string) {
  const ui = within(canvasElement);
  const trigger = await ui.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
  const { __lapisApp: app } = ui.getByTestId("terminal-workspace-demo") as HTMLElement & { __lapisApp: App };
  const id = pluginId + ":decrease-font";
  const mac = /mac/i.test(navigator.platform);
  const openEditor = async () => {
    const search = await ui.findByRole("combobox", { name: /Search commands/ });
    const promptWidth = ui.getByRole("dialog").getBoundingClientRect().width;
    await userEvent.type(search, "Decrease Font Size");
    await userEvent.keyboard(mac ? "{Meta>}{Enter}{/Meta}" : "{Control>}{Enter}{/Control}");
    const add = await ui.findByRole("button", { name: "Add shortcut" });
    expect(add).toHaveFocus();
    expect(ui.queryByRole("button", { name: /Press hotkey/ })).toBeNull();
    expect(ui.getByRole("dialog").getBoundingClientRect().width).toBe(promptWidth);
  };
  const startCapture = async () => {
    await userEvent.click(ui.getByRole("button", { name: "Add shortcut" }));
    return ui.findByRole("button", { name: /Press hotkey/ });
  };
  await userEvent.click(trigger);
  await openEditor();
  const recorder = await startCapture();
  const dialog = ui.getByRole("dialog");
  const row = ui.getByRole("group", { name: "Decrease Font Size" });
  const save = within(row).getByRole("button", { name: "Save binding" });
  const back = ui.getByRole("button", { name: "Back to commands" });
  const cancel = within(row).getByRole("button", { name: "Cancel" });
  expect(cancel.textContent?.trim()).toBe("");
  expect(save.textContent?.trim()).toBe("");
  expect(back.getBoundingClientRect().right).toBeLessThan(ui.getByRole("heading", { name: "Change keybinding" }).getBoundingClientRect().left);
  expect(getComputedStyle(back).borderRadius).toMatch(/50%|999/);
  expect(recorder).toHaveFocus();
  await waitFor(() => expect(bindingLabelContrast(recorder, dialog)).toBeGreaterThanOrEqual(4.5));
  await waitFor(() => expect(bindingLabelContrast(save, dialog)).toBeGreaterThanOrEqual(4.5));
  expect(save).toBeDisabled();
  await userEvent.keyboard("{Control>}{Alt>}x{/Alt}{/Control}");
  expect(recorder).toHaveTextContent(mac ? "⌃⌥X" : "Ctrl+Alt+X");
  // Moving focus within the editor must not stop an armed recorder.
  await userEvent.tab();
  expect(save).toHaveFocus();
  await userEvent.keyboard("{Control>}{Shift>}Y{/Shift}{/Control}");
  const label = mac ? "⌃⇧Y" : "Ctrl+Shift+Y";
  expect(recorder).toHaveTextContent(label);
  expect(save).toBeEnabled();
  await waitFor(() => expect(bindingLabelContrast(save, dialog)).toBeGreaterThanOrEqual(4.5));
  await userEvent.click(recorder);
  await userEvent.keyboard("{Control>}z{/Control}");
  expect(recorder).toHaveTextContent("Z");
  expect(app.commands.isHotkeyCustomized(id)).toBe(false);
  await userEvent.click(cancel);
  const add = await ui.findByRole("button", { name: "Add shortcut" });
  expect(add).toHaveFocus();
  await userEvent.keyboard("{Control>}k{/Control}");
  expect(ui.queryByRole("button", { name: /Press hotkey/ })).toBeNull();
  expect(app.commands.isHotkeyCustomized(id)).toBe(false);
  await startCapture();
  expect(ui.getByRole("button", { name: "Save binding" })).toBeDisabled();
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.click(back);
  expect(app.commands.isHotkeyCustomized(id)).toBe(false);

  const original: Hotkey[] = [{ modifiers: ["Alt"], key: "A" }, { modifiers: ["Shift"], key: "B" }];
  await app.commands.setHotkeys(id, original);
  await openEditor();
  expect(ui.getByRole("button", { name: mac ? "Remove ⌥A binding" : "Remove Alt+A binding" })).toBeVisible();
  await app.commands.addHotkey(id, { modifiers: ["Mod"], key: "J" });
  expect(await ui.findByRole("button", { name: mac ? "Remove ⌘J binding" : "Remove Ctrl+J binding" })).toBeVisible();
  await app.commands.removeHotkey(id, { modifiers: ["Mod"], key: "J" });
  await waitFor(() => expect(ui.queryByRole("button", { name: mac ? "Remove ⌘J binding" : "Remove Ctrl+J binding" })).toBeNull());
  await startCapture();
  await userEvent.keyboard("{Control>}z{/Control}{Escape}");
  expect(ui.getByRole("button", { name: "Add shortcut" })).toHaveFocus();
  expect(app.commands.getEffectiveHotkeys(id)).toEqual(original);
  const edit = await startCapture();
  await userEvent.keyboard("{Control>}x{/Control}{Control>}{Shift>}Y{/Shift}{/Control}");
  expect(edit).toHaveTextContent(label);
  expect(app.commands.getEffectiveHotkeys(id)).toEqual(original);
  await userEvent.tab();
  await userEvent.keyboard("{Enter}");
  expect(await ui.findByRole("button", { name: "Add shortcut" })).toHaveFocus();
  await userEvent.click(ui.getByRole("button", { name: "Back to commands" }));
  await waitFor(() => expect(ui.getByRole("option", { name: /Decrease Font Size/ })).toHaveTextContent(label));
  expect(app.commands.getEffectiveHotkeys(id)).toEqual([...original, { modifiers: [mac ? "Ctrl" : "Mod", "Shift"], key: "Y" }]);
  await openEditor();
  const remove = ui.getByRole("button", { name: "Remove " + label + " binding" });
  expect(remove.textContent?.trim()).toBe("");
  await userEvent.click(remove);
  expect(app.commands.getEffectiveHotkeys(id)).toEqual(original);
  expect(ui.queryByRole("button", { name: "Remove " + label + " binding" })).toBeNull();
  const finalRow = ui.getByRole("group", { name: "Decrease Font Size" });
  await waitFor(() => expect(ui.getByRole("button", { name: "Add shortcut" })).toHaveFocus());
  const finalRecorder = await startCapture();
  await waitFor(() => expect(finalRecorder).toHaveFocus());
  const title = within(finalRow).getByText("Decrease Font Size");
  expect(title.getBoundingClientRect().right).toBeLessThan(finalRecorder.getBoundingClientRect().left);
  const chips = within(finalRow).getByRole("group", { name: "Current bindings" });
  expect(chips.scrollWidth).toBeLessThanOrEqual(chips.clientWidth + 1);
  const bounds = ui.getByRole("dialog").getBoundingClientRect();
  const captureRect = finalRecorder.getBoundingClientRect();
  const center = captureRect.top + captureRect.height / 2;
  expect(chips.getBoundingClientRect().bottom).toBeLessThanOrEqual(captureRect.top);
  const titleRect = title.getBoundingClientRect();
  expect(chips.getBoundingClientRect().bottom).toBeLessThanOrEqual(titleRect.top);
  expect(chips.getBoundingClientRect().left).toBeCloseTo(titleRect.left, 0);
  expect(titleRect.top + titleRect.height / 2).toBeCloseTo(center, 0);
  const saveRect = within(finalRow).getByRole("button", { name: "Save binding" }).getBoundingClientRect();
  const cancelRect = within(finalRow).getByRole("button", { name: "Cancel" }).getBoundingClientRect();
  expect(cancelRect.left).toBeGreaterThanOrEqual(saveRect.right);
  expect(chips.getBoundingClientRect().right).toBeCloseTo(cancelRect.right, 0);
  expect(cancelRect.top + cancelRect.height / 2).toBeCloseTo(center, 0);
  expect(saveRect.top + saveRect.height / 2).toBeCloseTo(center, 0);
  for (const element of [title, ...within(finalRow).getAllByRole("button")]) {
    const rect = element.getBoundingClientRect();
    expect(rect.top).toBeGreaterThanOrEqual(bounds.top);
    expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
    expect(rect.right).toBeLessThanOrEqual(bounds.right);
    expect(rect.bottom).toBeLessThanOrEqual(bounds.bottom);
    expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
  }
  await userEvent.click(within(finalRow).getByRole("button", { name: "Cancel" }));
  expect(within(finalRow).getByRole("button", { name: "Add shortcut" })).toHaveFocus();
}

export const KeybindingReview: Story = {
  args: { surface: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const trigger = await ui.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
    const { __lapisApp: app } = ui.getByTestId("terminal-workspace-demo") as HTMLElement & { __lapisApp: App };
    await app.commands.setHotkeys("terminal:decrease-font", [{ modifiers: ["Mod"], key: "J" }]);
    await userEvent.click(trigger);
    await userEvent.type(await ui.findByRole("combobox", { name: /Search commands/ }), "Decrease Font Size");
    const mod = /mac/i.test(navigator.platform) ? "Meta" : "Control";
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`);
  },
};

export const ShortTerminalPanel: Story = {
  args: { surface: undefined, mode: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await ui.findByTestId("terminal-surface", {}, { timeout: 15000 });
    const { __lapisApp: app } = ui.getByTestId("terminal-workspace-demo") as HTMLElement & { __lapisApp: App };
    app.workspace.setBottomPanelSize(180);
    const workspace = ui.getByRole("region", { name: "Terminal workspace" });
    await waitFor(() => {
      const pane = workspace.querySelector<HTMLElement>(".plain-shell:not([hidden])")!;
      const header = pane.querySelector<HTMLElement>(".terminal-pane-heading")!;
      const title = header.querySelector<HTMLElement>(".plain-pane-title")!;
      expect(pane.getBoundingClientRect().height).toBeLessThan(160);
      expect(getComputedStyle(header).position).toBe("static");
      expect(getComputedStyle(header).opacity).toBe("1");
      expect(getComputedStyle(title).display).not.toBe("none");
      expect(header.getBoundingClientRect().height).toBeGreaterThan(24);
      expect(header.getBoundingClientRect().bottom).toBeLessThanOrEqual(pane.getBoundingClientRect().bottom);
    });
  },
};

export const TerminalKeybindingEditor: Story = {
  args: { surface: "terminal" },
  play: ({ canvasElement }) => checkKeybindingEditor(canvasElement, "terminal"),
};
export const DarkKeybindingEditor: Story = {
  ...TerminalKeybindingEditor,
  globals: { colorMode: "dark" },
};
export const RexKeybindingEditor: Story = {
  args: { surface: undefined, mode: "standalone-rex" },
  play: ({ canvasElement }) => checkKeybindingEditor(canvasElement, "rex"),
};

export const SharedPreferences: Story = {
  args: { initial: "palette" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const search = await ui.findByRole("combobox", { name: /Search commands/ }, { timeout: 15000 });
    const font = getComputedStyle(search).font;
    await userEvent.click(ui.getByRole("option", { name: /Increase Font Size/ }));
    await userEvent.click(ui.getByRole("button", { name: "Command Palette" }));
    expect(
      getComputedStyle(await ui.findByRole("combobox", { name: /Search commands/ })).font,
    ).toBe(font);
    await userEvent.click(ui.getByRole("option", { name: /Switch to Terminal/ }));
    const normal = await ui.findByTestId("terminal-panel");
    await userEvent.click(
      within(normal.closest<HTMLElement>('[aria-label="Terminal workspace"]')!).getByRole(
        "button",
        { name: "Command Palette" },
      ),
    );
    await userEvent.click(await ui.findByRole("option", { name: /Open Plugin Settings/ }));
    for (const heading of [
      "Interface",
      "Typography",
      "Advanced font settings",
      "Tabs and activity",
    ]) {
      const title = await body.findByRole("heading", { name: heading });
      expect(title).toBeVisible();
      expect(getComputedStyle(title).fontFamily).toContain("DM Sans Variable");
      expect(getComputedStyle(title).fontSize).toBe("16px");
      expect(getComputedStyle(title).fontWeight).toBe("700");
    }
    expect(await body.findByRole("slider", { name: "Font size (pt)" })).toHaveAttribute(
      "aria-valuenow",
      "13",
    );
  },
};
export const NavigateActivity: Story = {
  args: { initial: "activity" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const filter = await ui.findByRole("searchbox", { name: "Filter hosts" }, { timeout: 15000 });
    const options = ui.getByRole("button", { name: "Filter Hosts", exact: true });
    await userEvent.click(options);
    const menu = await within(canvasElement.ownerDocument.body).findByRole("menu", {
      name: "Activity filter options",
    });
    for (const row of menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')) {
      expect(getComputedStyle(row).whiteSpace).toBe("nowrap");
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    }
    expect(within(menu).getByRole("menuitemradio", { name: "Group by Priority" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.click(within(menu).getByRole("menuitemradio", { name: "Group by Session" }));
    await waitFor(() => expect(ui.getByRole("heading", { name: "Studio" })).toBeVisible());
    await userEvent.click(filter);
    expectRinglessInput(filter);
    const tabs = within(ui.getByRole("toolbar", { name: "Workspace tabs" }));
    expect(tabs.getByText("Studio · Feature work", { exact: true })).toBeVisible();
    await userEvent.type(filter, "missing");
    expect(ui.getByText("No activity for this host")).toBeVisible();
    await userEvent.clear(filter);
    await userEvent.type(filter, "Build");
    await userEvent.click(ui.getByRole("button", { name: /Build server/ }));
    await waitFor(() =>
      expect(ui.getByRole("tab", { name: /Deploy/ })).toHaveAttribute("aria-selected", "true"),
    );
    expect(await tabs.findByText("Build server", { exact: true })).toBeVisible();
    expect(tabs.getAllByRole("button", { name: /^Open .+ tab menu$/ })).toHaveLength(2);
    await userEvent.click(ui.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await ui.findByRole("option", { name: "Rename Session" }));
    const input = await ui.findByRole("textbox", { name: "Rename Session" });
    await userEvent.type(input, "Release{Enter}");
    expect(await tabs.findByText("Release", { exact: true })).toBeVisible();
    expect(ui.getByRole("tab", { name: /Deploy/ })).toHaveAttribute("aria-selected", "true");
  },
};
export const Toolbar: Story = {
  play: async ({ canvasElement, args }) => {
    const position = args.position ?? "Top";
    const mode = args.surface ?? "rex";
    const canvas = within(canvasElement);
    const bar = await canvas.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
    const vertical = position === "Left" || position === "Right";
    const region = bar.closest<HTMLElement>(
      vertical
        ? '[data-ui-part="sidebar"]'
        : position === "Top"
          ? '[data-testid="mux-window-header"], [data-ui-part="topbar"]'
          : '[data-ui-part="toolbar"]',
    )!;
    expect(region).toBeTruthy();
    const shell = region
      .closest('[data-ui-component="lapis-workspace-shell"]')!
      .getBoundingClientRect();
    expect(shell.left).toBe(0);
    expect(shell.top).toBe(0);
    expect(shell.width).toBe(window.innerWidth);
    expect(shell.height).toBe(window.innerHeight);
    const toolbar = region.getBoundingClientRect();
    const panes = canvasElement.querySelector(".shell-panes")!.getBoundingClientRect();
    const cards = () =>
      mode === "rex"
        ? canvas.getAllByTestId("mux-pane")
        : [canvas.getByRole("group", { name: "Terminal 1" })];
    const paneCards = cards();
    expectMatchingCloseIcon(paneCards[0]!.querySelector(".mux-pane-header")!);
    expect(paneCards).toHaveLength(mode === "rex" ? 2 : 1);
    for (const card of paneCards) {
      const rect = card.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(100);
      expect(rect.height).toBeGreaterThan(100);
      expect(rect.right).toBeLessThanOrEqual(shell.right);
      expect(rect.bottom).toBeLessThanOrEqual(shell.bottom);
    }
    if (position === "Top") {
      const bounds = canvasElement.querySelector(".terminal-workspace")!.getBoundingClientRect();
      const strip = canvas
        .getByRole("tablist", { name: mode === "rex" ? "Studio windows" : "Terminal windows" })
        .getBoundingClientRect();
      for (const gap of [
        panes.left - bounds.left,
        bounds.right - panes.right,
        bounds.bottom - panes.bottom,
      ])
        expect(gap).toBeCloseTo(8, 0);
      expect(panes.top - strip.bottom).toBeCloseTo(4, 0);
    }
    if (position === "Left") expect(toolbar.right).toBeLessThanOrEqual(panes.left + 1);
    if (position === "Right") expect(toolbar.left).toBeGreaterThanOrEqual(panes.right - 1);
    if (position === "Top") expect(toolbar.bottom).toBeLessThanOrEqual(panes.top + 1);
    if (position === "Bottom") expect(toolbar.top).toBeGreaterThanOrEqual(panes.bottom - 1);
    if (vertical) {
      expect(region).toHaveAttribute("data-variant", "rail");
      expect(getComputedStyle(region).backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(region).borderInlineStartColor).toBe("rgba(0, 0, 0, 0)");
    }
    if (position === "Top")
      expect(region.closest('[data-ui-part="main"]')?.closest(".terminal-workspace")).toBeNull();
    if (vertical) {
      const hide = canvas.getByRole("button", { name: "Hide terminal sidebar" });
      const anchor = hide.getBoundingClientRect();
      await userEvent.click(hide);
      const toggle = await canvas.findByRole("button", { name: "Show terminal sidebar" });
      await waitFor(() => expect(region.getBoundingClientRect().width).toBe(0));
      expect(toggle.getBoundingClientRect().left).toBe(anchor.left);
      expect(toggle.getBoundingClientRect().top).toBe(anchor.top);
      expect(
        canvasElement.querySelector(".shell-panes")!.getBoundingClientRect().width,
      ).toBeGreaterThan(panes.width + 100);
      await userEvent.click(toggle);
    }
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    const menu = await canvas.findByRole("dialog", { name: "Terminal command palette" });
    const field = menu.querySelector('[data-ui-part="input-wrapper"]')!;
    await waitFor(() => expect(field.getBoundingClientRect().height).toBeCloseTo(30, 1));
    expectRinglessInput(within(menu).getByRole("combobox"));
    expect(getComputedStyle(field.querySelector('[data-ui-part="input-group"]')!).boxShadow).toBe(
      "none",
    );
    expect(getComputedStyle(field).borderRadius).toBe("12px");
    const scrim = getComputedStyle(canvasElement.querySelector('[data-ui-part="dialog-overlay"]')!);
    expect(scrim.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(scrim.backdropFilter).toBe("none");
    await waitFor(() => {
      const box = menu.getBoundingClientRect();
      expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThan(2);
      expect(Math.abs(box.top + box.height / 2 - window.innerHeight / 2)).toBeLessThan(2);
    });
    if (mode === "rex") {
      const next = within(menu).getByRole("option", { name: /Change Session/ });
      const arrow = next.querySelector(".command-trailing svg")!.getBoundingClientRect();
      const row = next.getBoundingClientRect();
      expect(row.right - arrow.right).toBeLessThan(16);
      expect(Math.abs((arrow.top + arrow.bottom - row.top - row.bottom) / 2)).toBeLessThan(2);
    }
    if (mode === "rex") {
      const origin = menu.getBoundingClientRect();
      await userEvent.click(within(menu).getByRole("option", { name: "Rename Session" }));
      const rename = await canvas.findByRole("textbox", { name: "Rename Session" });
      expect(rename).toHaveAttribute("placeholder", "Studio");
      expect(rename).toHaveValue("");
      expectRinglessInput(rename);
      expect(within(menu).getByText("Type a new session name")).toBeVisible();
      expect(menu.getBoundingClientRect().top).toBeCloseTo(origin.top, 0);
      expect(menu.getBoundingClientRect().left).toBe(origin.left);
      await userEvent.click(within(menu).getByRole("button", { name: "Back from Rename Session" }));
      for (const [command, chip] of [
        ["Rename Tab", "Rename Tab"],
        ["Change Cursor Style", "Cursor Style"],
        ["Change Terminal Font", "Terminal Font"],
        ["Change Session…", "Session"],
      ]) {
        await userEvent.click(
          await within(menu).findByRole("option", { name: new RegExp("^" + command) }),
        );
        const input = within(menu).queryByRole("textbox") ?? within(menu).getByRole("combobox");
        expectRinglessInput(input);
        await userEvent.click(within(menu).getByRole("button", { name: "Back from " + chip }));
      }
    }
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: "Show Activity" }));
    const activity = await canvas.findByRole("region", { name: "Program activity" });
    expect(!!activity.closest('[data-ui-part="sidebar"]')).toBe(vertical);
    if (vertical) await userEvent.click(canvas.getByRole("button", { name: "Show Activity" }));
    else await userEvent.keyboard("{Escape}");
    for (const target of [
      ...placements.filter((p) => p.position !== position),
      placements.find((p) => p.position === position)!,
    ]) {
      await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
      const option = await canvas.findByRole("option", { name: target.label });
      await userEvent.click(option);
      const review = canvas.getByRole("region", { name: "Terminal workspace" });
      await waitFor(() => expect(review).toHaveAttribute("data-position", target.position));
      const sidebar = review.querySelector('[data-ui-part="sidebar"]');
      if (target.position === "Left" || target.position === "Right") {
        expect(sidebar).toHaveAttribute("data-variant", "rail");
        expect(getComputedStyle(sidebar!).backgroundColor).toBe("rgba(0, 0, 0, 0)");
        if (target.position === "Left" && mode === "rex") {
          const chips = within(sidebar as HTMLElement).getAllByTestId("mux-activity");
          for (const chip of chips) {
            const card = chip.closest("button")!;
            const inset = card.getBoundingClientRect().right - chip.getBoundingClientRect().right;
            expect(inset).toBeCloseTo(parseFloat(getComputedStyle(card).paddingRight), 1);
          }
        }
        const railBox = sidebar!.getBoundingClientRect();
        const panes = review.querySelector(".shell-panes")!;
        const panesBox = panes.getBoundingClientRect();
        const railGap =
          target.position === "Left"
            ? panesBox.left - railBox.right
            : railBox.left - panesBox.right;
        expect(railGap).toBe(8);
        const toggle = canvas.getByRole("button", { name: "Hide terminal sidebar" });
        const toggleBox = toggle.getBoundingClientRect();
        const actions = sidebar!.querySelector(".bar-actions")!;
        for (const button of actions.querySelectorAll("button")) {
          const box = button.getBoundingClientRect();
          expect(box.top + box.height / 2).toBeCloseTo(toggleBox.top + toggleBox.height / 2, 0);
        }
        const actionBox = actions.getBoundingClientRect();
        const outsideGap =
          target.position === "Left"
            ? actionBox.left - toggleBox.right
            : toggleBox.left - actionBox.right;
        expect(outsideGap).toBeGreaterThan(8);
        await userEvent.click(toggle);
        const reopen = await canvas.findByRole("button", { name: "Show terminal sidebar" });
        expect(reopen.getBoundingClientRect().left).toBe(toggleBox.left);
        expect(reopen.getBoundingClientRect().top).toBe(toggleBox.top);
        await waitFor(() => expect(sidebar!.getBoundingClientRect().width).toBe(0));
        expect(panes.getBoundingClientRect().width).toBe(panesBox.width + railBox.width + railGap);
        await userEvent.click(reopen);
        const activityToggle = canvas.getByRole("button", { name: "Show Activity" });
        const restingColor = getComputedStyle(activityToggle).backgroundColor;
        await userEvent.click(activityToggle);
        await userEvent.unhover(activityToggle);
        expect(sidebar).toContainElement(
          await canvas.findByRole("region", { name: "Program activity" }),
        );
        expect(activityToggle).toHaveAttribute("aria-pressed", "true");
        expect(getComputedStyle(activityToggle).backgroundColor).not.toBe(restingColor);
        await userEvent.click(activityToggle);
        await userEvent.unhover(activityToggle);
        expect(activityToggle).toHaveAttribute("aria-pressed", "false");
        expect(getComputedStyle(activityToggle).backgroundColor).toBe(restingColor);
      }
      expect(cards()[0]).toBe(paneCards[0]);
      for (const card of paneCards) {
        expect(card.clientWidth).toBeGreaterThan(100);
        expect(card.clientHeight).toBeGreaterThan(100);
      }
    }
  },
};
export const CloseConfirmation: Story = {
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelectorAll('[data-testid="mux-pane-surface"] canvas'),
        ).toHaveLength(2),
      { timeout: 15000 },
    );
    const first = ui.getAllByRole("button", { name: "Close pane" })[0]!;
    const actions = within(first.closest<HTMLElement>('[role="toolbar"]')!);
    const zoom = actions.getByRole("button", { name: "Zoom pane" });
    const closeStyle = getComputedStyle(first);
    const zoomStyle = getComputedStyle(zoom);
    for (const property of ["width", "height", "padding", "border-radius"]) {
      expect(closeStyle.getPropertyValue(property)).toBe(zoomStyle.getPropertyValue(property));
    }
    await userEvent.click(first);
    expect(first).toHaveAttribute("data-armed", "true");
    expect(getComputedStyle(first).color).toBe("rgb(255, 255, 255)");
    expect(getComputedStyle(first.querySelector("svg")!).color).toBe("rgb(255, 255, 255)");
    expect(ui.getAllByTestId("mux-pane")).toHaveLength(2);
    expect(body.queryByRole("alertdialog")).toBeNull();
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.querySelector('[data-slot="tooltip-content"][data-side="top"]'),
      ).toHaveTextContent("Click again to close this pane"),
    );
    await userEvent.keyboard("{Escape}");
    expect(first).toHaveAttribute("data-armed", "false");
    await userEvent.click(first);
    await userEvent.click(first);
    await waitFor(() => expect(ui.getAllByTestId("mux-pane")).toHaveLength(1));
    await userEvent.click(ui.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await ui.findByRole("option", { name: /Open Plugin Settings/ }));
    const tabConfirm = await body.findByRole("switch", { name: "Confirm before closing a tab" });
    expect(tabConfirm).toBeChecked();
    const confirm = await body.findByRole("switch", { name: "Confirm before closing a pane" });
    expect(confirm).toBeChecked();
    await userEvent.click(confirm);
    await userEvent.click(body.getByRole("button", { name: "Close settings" }));
    await userEvent.click(ui.getByRole("button", { name: "Close window" }));
    await waitFor(() =>
      expect(ui.getByRole("tab", { name: /Code review/ })).toHaveAttribute("aria-selected", "true"),
    );
    const strip = within(ui.getByTestId("mux-window-header"));
    const close = strip.getAllByTestId("mux-window-tab-close")[0]!;
    strip.getAllByRole("tab")[0]!.focus();
    await userEvent.click(close);
    expect(close).toHaveAttribute("data-armed", "true");
    expect(getComputedStyle(close).color).toBe("rgb(255, 255, 255)");
    expect(getComputedStyle(close.querySelector("svg")!).color).toBe("rgb(255, 255, 255)");
    expect(body.queryByRole("alertdialog")).toBeNull();
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelector('[data-slot="tooltip-content"]')).toHaveTextContent(
        "Click again to close this tab",
      ),
    );
    await userEvent.keyboard("{Escape}");
    expect(close).toHaveAttribute("data-armed", "false");
    const tab = strip.getAllByRole("tab")[0]!;
    tab.focus();
    await userEvent.keyboard("{Delete}");
    expect(tab).toHaveFocus();
    expect(tab).toHaveAccessibleDescription("Press Delete again to close this tab");
    await userEvent.keyboard("{Delete}");
    await waitFor(() => expect(close).not.toBeInTheDocument());
  },
};

export const DarkCloseConfirmation: Story = {
  ...CloseConfirmation,
  globals: { colorMode: "dark" },
};

async function ready(canvasElement: HTMLElement) {
  await waitFor(
    () =>
      expect(
        canvasElement.querySelector('[data-testid="terminal-workspace-demo"]'),
      ).toHaveAttribute("data-status", "ready"),
    { timeout: 15_000 },
  );
  return within(canvasElement);
}

/** The "Onboarding" Rex session attached in the main area, as on a server. */
export const RexSession: Story = {
  args: { surface: undefined, mode: "rex" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    await waitFor(
      () => expect(canvas.getAllByTestId("mux-session-label")[0]).toHaveTextContent("Onboarding"),
      {
        timeout: 15_000,
      },
    );
    // Only the selected Rex window contributes panes to this leaf.
    const visible = () =>
      canvas.getAllByTestId("mux-pane").filter((pane) => pane.getClientRects().length > 0);
    await waitFor(() => expect(visible()).toHaveLength(3), { timeout: 15_000 });
    // LPT-035: pane surfaces draw with grayscale smoothing; titles are regular weight.
    const [pane] = visible();
    const paneSurface = within(pane!).getByTestId("mux-pane-surface");
    expect(getComputedStyle(paneSurface).getPropertyValue("-webkit-font-smoothing")).toBe(
      "antialiased",
    );
    const title = pane!.querySelector<HTMLElement>(".mux-pane-title");
    expect(title).not.toBeNull();
    expect(getComputedStyle(title!).fontWeight).toBe("400");
    // The leaf tab carries the session and window names (LPT-032).
    await waitFor(() =>
      expect(
        within(canvas.getByRole("toolbar", { name: "Workspace tabs" })).getAllByText(
          /^Onboarding · /,
        ).length,
      ).toBeGreaterThan(0),
    );
    // Rex windows open in the main area; the bottom panel stays closed.
    const app = (
      canvasElement.querySelector("[data-testid=terminal-workspace-demo]") as
        | (HTMLElement & { __lapisApp?: { workspace: { bottomPanel: { collapsed: boolean } } } })
        | null
    )?.__lapisApp;
    await waitFor(() => expect(app?.workspace.bottomPanel.collapsed).toBe(true));
  },
};

/** The bottom Terminal panel with a zsh-like session. */
export const TerminalPanel: Story = {
  args: { surface: undefined, mode: "terminal" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    const surface = await canvas.findByTestId("terminal-surface");
    const terminal = within(surface.closest<HTMLElement>('[aria-label="Terminal workspace"]')!);
    const newTab = terminal.getByRole("button", { name: "New Terminal" });
    expect(newTab.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      surface.getBoundingClientRect().top,
    );
    // LPT-035: canvas glyphs draw with grayscale smoothing.
    expect(getComputedStyle(surface).getPropertyValue("-webkit-font-smoothing")).toBe(
      "antialiased",
    );
  },
};

type ExplicitApp = {
  workspace: {
    getLeavesOfType(type: string): Array<{ view: { getState(): Record<string, unknown> } }>;
    getBottomLeaf(): {
      setViewState(state: { type: string; state: Record<string, unknown> }): Promise<void>;
    };
  };
  plugins: { plugins: Map<string, { createTerminal(): Promise<unknown> }> };
};

/**
 * A host that starts shells only on request (LPT-045, LPT-046): no seeded
 * leaf, New Terminal starts a shell, a restored tab whose shell is gone waits
 * for Start, and a restored tab whose shell is retained reattaches.
 */
export const ExplicitLaunch: Story = {
  args: { surface: undefined, mode: "explicit" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    const demo = canvasElement.querySelector(
      "[data-testid=terminal-workspace-demo]",
    ) as HTMLElement & {
      __lapisApp?: ExplicitApp;
    };
    const app = demo.__lapisApp!;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(app.workspace.getLeavesOfType("terminal")).toHaveLength(0);

    await app.plugins.plugins.get("terminal")!.createTerminal();
    await waitFor(
      () => expect(canvas.getByTestId("terminal-panel")).toHaveAttribute("aria-busy", "false"),
      {
        timeout: 15_000,
      },
    );
    expect(canvas.queryByTestId("terminal-start")).toBeNull();
    const retained = await waitFor(() => {
      const id = app.workspace.getLeavesOfType("terminal")[0]!.view.getState().sessionId;
      expect(typeof id).toBe("string");
      return id as string;
    });

    // A tab restored from a saved layout carries only its session ID.
    const restore = async (sessionId: string) => {
      const leaf = app.workspace.getBottomLeaf();
      await leaf.setViewState({ type: "terminal", state: { sessionId } });
    };
    await restore("story-shell-gone");
    const start = await waitFor(() => canvas.getByTestId("terminal-start"), { timeout: 15_000 });
    await within(start).getByRole("button", { name: "Start" }).click();
    await waitFor(() => expect(canvas.queryByTestId("terminal-start")).toBeNull(), {
      timeout: 15_000,
    });

    await restore(retained);
    await waitFor(
      () =>
        expect(canvas.getAllByTestId("terminal-panel").at(-1)).toHaveAttribute(
          "aria-busy",
          "false",
        ),
      { timeout: 15_000 },
    );
    expect(canvas.queryByTestId("terminal-start")).toBeNull();
  },
};

/**
 * Only the Rex features, under the `rex` plugin, for a host that keeps its
 * own `terminal` plugin (LPT-042): Rex windows and commands, no Terminal panel.
 */
export const StandaloneRex: Story = {
  args: { surface: undefined, mode: "standalone-rex" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    await waitFor(
      () => expect(canvas.getAllByTestId("mux-session-label")[0]).toHaveTextContent("Onboarding"),
      {
        timeout: 15_000,
      },
    );
    const visible = () =>
      canvas.getAllByTestId("mux-pane").filter((pane) => pane.getClientRects().length > 0);
    await waitFor(() => expect(visible()).toHaveLength(3), { timeout: 15_000 });
    const app = canvas.getByTestId("terminal-workspace-demo") as HTMLElement & { __lapisApp: App };
    const skillApp = app.__lapisApp;
    const [origin] = skillApp.workspace.getLeavesOfType("terminal-mux");
    const initialState = origin!.view.getState();
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Move Tab Right" }));
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Move Tab Left" }));
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await canvas.findByRole("option", { name: /Move Tab to Session/ }));
    await userEvent.click(await canvas.findByRole("option", { name: "Release 2.4" }));
    await waitFor(() => expect(origin!.view.getState()).toMatchObject({
      sessionId: "story-release", windowId: initialState.windowId,
    }));
    expect(skillApp.workspace.getLeavesOfType("terminal-mux")).toEqual([origin]);
    await waitFor(() => expect(visible()).toHaveLength(3));
    const sources = skillApp.agentSkills.list().filter((entry) => entry.skill?.name === "lapis-rex");
    expect(sources).toHaveLength(1);
    expect(sources[0]?.ownerPluginId).toBe("rex");
    const installed = await skillApp.skillManagement.manage("install", "lapis-rex");
    expect(installed).toEqual([expect.objectContaining({ source: "rex", status: "installed" })]);
    const guide = await skillApp.vault.adapter.read(".agents/skills/lapis-rex/SKILL.md");
    expect(guide).toBe(rexGuide);
    expect(skillApp.commands.isCommandAvailable("rex:rex-attach-session")).toBe(true);
    expect(skillApp.commands.getCommand("rex:rex-split-right")).toBeTruthy();
    expect(skillApp.commands.getCommand("terminal:open-terminal")).toBeFalsy();
    expect(skillApp.commands.getCommand("terminal:new")).toBeFalsy();
    expect(skillApp.workspace.viewCreator("terminal")).toBeFalsy();
    expect(skillApp.workspace.getLeavesOfType("terminal")).toHaveLength(0);
    expect(skillApp.workspace.getLeavesOfType("terminal-mux").length).toBeGreaterThan(0);
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Change Cursor Style" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Underline" }));
    await userEvent.click(canvas.getByRole("button", { name: "Command Palette" }));
    await userEvent.click(await canvas.findByRole("option", { name: /Open Plugin Settings/ }));
    const body = within(canvasElement.ownerDocument.body);
    expect(await body.findByRole("heading", { name: "Cursor" })).toBeVisible();
    const blink = await body.findByRole("switch", { name: "Blink cursor" });
    expect(blink).toBeChecked();
    await userEvent.click(blink);
    expect(blink).not.toBeChecked();
    await userEvent.click(body.getByRole("button", { name: "Close settings" }));
    expect(canvas.queryByRole("button", { name: "Open Terminal" })).toBeNull();

  },
};
