import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { placements } from "./parity/review-preferences.svelte";
import ReviewStory from "./parity/ReviewStory.svelte";

const meta = {
  title: "Plugins/Terminal/Parity",
  component: ReviewStory,
  tags: ["visual-pending"],
  args: { position: "Top" },
  argTypes: {
    position: {
      name: "Toolbar placement",
      options: ["Top", "Left", "Right", "Bottom"],
      control: "select",
    },
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ReviewStory>;
export default meta;
type Story = StoryObj<typeof meta>;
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
  },
};
export const NormalTerminal: Story = {
  args: { mode: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const button = await ui.findByRole("button", { name: "Show Activity" }, { timeout: 15000 });
    await userEvent.click(button);
    await waitFor(() => expect(ui.getByText("No reported status")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    const tabs = within(ui.getByRole("toolbar", { name: "Workspace tabs" }));
    expect(await tabs.findByText("Shell 1", { exact: true })).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "New Tab" }));
    expect(await tabs.findByText("Shell 2", { exact: true })).toBeVisible();
    const terminal = within(ui.getByRole("region", { name: "Terminal review" }));
    await userEvent.click(terminal.getByRole("button", { name: "Shell 1" }));
    expect(await tabs.findByText("Shell 1", { exact: true })).toBeVisible();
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
  args: { mode: "terminal" },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const trigger = await ui.findByRole("button", { name: "Command Palette" }, { timeout: 15000 });
    const mod = /mac/i.test(navigator.platform) ? "Meta" : "Control";
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}P{/Shift}{/${mod}}`);
    const input = await ui.findByRole("combobox", { name: /Search commands/ });
    await userEvent.type(input, "Show Activity");
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`);
    const recorder = await ui.findByRole("button", { name: /Press a shortcut/ });
    recorder.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    await waitFor(() =>
      expect(ui.getByRole("option", { name: /Show Activity/ })).toHaveTextContent("Y"),
    );
    await userEvent.keyboard("{Escape}");
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}.{/${mod}}`);
    expect(ui.queryByRole("dialog")).toBeNull();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    await waitFor(() => expect(ui.getByRole("dialog", { name: "Activity" })).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await userEvent.click(trigger);
    await userEvent.type(
      await ui.findByRole("combobox", { name: /Search commands/ }),
      "Show Activity",
    );
    await userEvent.keyboard(`{${mod}>}{Enter}{/${mod}}`);
    await userEvent.click(await ui.findByRole("button", { name: "Remove binding" }));
    expect(ui.getByRole("option", { name: "Show Activity" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    trigger.focus();
    await userEvent.keyboard(`{${mod}>}{Shift>}Y{/Shift}{/${mod}}`);
    expect(ui.queryByRole("dialog")).toBeNull();
  },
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
    await userEvent.click(ui.getByRole("button", { name: "Command Palette" }));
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
    const tabs = within(ui.getByRole("toolbar", { name: "Workspace tabs" }));
    expect(tabs.getByText("Studio", { exact: true })).toBeVisible();
    await userEvent.type(filter, "missing");
    expect(ui.getByText("No activity for this host")).toBeVisible();
    await userEvent.clear(filter);
    await userEvent.type(filter, "Build");
    await userEvent.click(ui.getByRole("button", { name: /Build server/ }));
    await waitFor(() =>
      expect(ui.getByRole("tab", { name: /Deploy/ })).toHaveAttribute("aria-selected", "true"),
    );
    expect(await tabs.findByText("Build server", { exact: true })).toBeVisible();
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
    const mode = args.mode ?? "rex";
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
    const paneCards = canvas.getAllByTestId("mux-pane");
    expect(paneCards).toHaveLength(2);
    for (const card of paneCards) {
      const rect = card.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(100);
      expect(rect.height).toBeGreaterThan(100);
      expect(rect.right).toBeLessThanOrEqual(shell.right);
      expect(rect.bottom).toBeLessThanOrEqual(shell.bottom);
    }
    if (position === "Top") {
      const bounds = canvasElement.querySelector(".review")!.getBoundingClientRect();
      const strip = canvas.getByRole("tablist", { name: "Studio windows" }).getBoundingClientRect();
      for (const gap of [
        panes.left - bounds.left,
        bounds.right - panes.right,
        bounds.bottom - panes.bottom,
        panes.top - strip.bottom,
      ])
        expect(gap).toBeCloseTo(8, 0);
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
      expect(region.closest('[data-ui-part="main"]')?.closest(".review")).toBeNull();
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
    const origin = menu.getBoundingClientRect();
    await userEvent.click(within(menu).getByRole("option", { name: "Rename Session" }));
    const rename = await canvas.findByRole("textbox", { name: "Rename Session" });
    expect(rename).toHaveAttribute("placeholder", "Studio");
    expect(rename).toHaveValue("");
    expect(within(menu).getByText("Type a new session name")).toBeVisible();
    expect(menu.getBoundingClientRect().top).toBeCloseTo(origin.top, 0);
    expect(menu.getBoundingClientRect().left).toBe(origin.left);
    await userEvent.keyboard("{Escape}");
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
      const review = canvas.getByRole("region", { name: "Terminal review" });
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
          target.position === "Left" ? panesBox.left - railBox.right : railBox.left - panesBox.right;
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
      expect(canvas.getAllByTestId("mux-pane")[0]).toBe(paneCards[0]);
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
    const confirm = await body.findByRole("switch", { name: "Confirm before closing a pane" });
    expect(confirm).toBeChecked();
    await userEvent.click(confirm);
    await userEvent.click(body.getByRole("button", { name: "Close settings" }));
    await userEvent.click(ui.getByRole("button", { name: "Close window" }));
    await waitFor(() =>
      expect(ui.getByRole("tab", { name: /Code review/ })).toHaveAttribute("aria-selected", "true"),
    );
  },
};
