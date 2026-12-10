import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
import type { MuxSplitNode } from "../lib/mux/mux-types";
import MuxStoryHarness from "./MuxStoryHarness.svelte";
import { MUX_STORY_SESSION } from "./mux-story-scenarios";

// LPT-007: Rex window catalog driven by the in-memory fake mux client.
const meta = {
  title: "Plugins/Terminal/Rex",
  component: MuxStoryHarness,
  tags: ["visual-pending"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MuxStoryHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

function control(canvasElement: HTMLElement): FakeMuxControl {
  const root = canvasElement.querySelector<HTMLElement & { __muxControl?: FakeMuxControl }>(
    '[data-testid="mux-story"]',
  );
  if (!root?.__muxControl) throw new Error("The Rex story has no fake mux control");
  return root.__muxControl;
}

async function panes(canvasElement: HTMLElement, count: number, renderers = 0) {
  const canvas = within(canvasElement);
  await waitFor(
    () => {
      expect(canvas.getAllByTestId("mux-pane")).toHaveLength(count);
      // Wait for Ghostty to mount so a late mount cannot take focus mid-test.
      expect(canvasElement.querySelectorAll('[data-testid="mux-pane-surface"] canvas')).toHaveLength(
        renderers,
      );
    },
    { timeout: 10_000 },
  );
  // Let the focused pane's deferred Ghostty focus settle first.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return canvas;
}

function rootSplit(canvasElement: HTMLElement): MuxSplitNode {
  return control(canvasElement).snapshot(MUX_STORY_SESSION).windows[0]!.layers[0]!
    .root as MuxSplitNode;
}

export const TwoWaySplit: Story = {
  args: { scenario: "two-way" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2, 2);
    expect(canvas.getAllByTestId("mux-split")).toHaveLength(1);
    expect(canvasElement.querySelector('[data-direction="row"]')).toBeTruthy();
    const divider = canvas.getByRole("separator", { name: "Resize split" });
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    divider.focus();
    await userEvent.keyboard("{ArrowRight}");
    // Lapis re-renders from the provider's next revision (LPT-025).
    await waitFor(() => expect(rootSplit(canvasElement).ratio).toBeCloseTo(0.55));
    await waitFor(() =>
      expect(canvas.getByTestId("mux-window")).toHaveAttribute("data-revision", "2"),
    );
    expect(divider).toHaveAttribute("aria-valuenow", "55");
    expect(canvas.getAllByTestId("mux-pane-surface")).toHaveLength(2);
  },
};

export const NestedSplit: Story = {
  args: { scenario: "nested" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 3, 3);
    const dividers = canvas.getAllByRole("separator", { name: "Resize split" });
    expect(dividers).toHaveLength(2);
    expect(dividers[0]).toHaveAttribute("aria-orientation", "vertical");
    expect(dividers[1]).toHaveAttribute("aria-orientation", "horizontal");
    dividers[1]!.focus();
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => {
      const inner = rootSplit(canvasElement).after as MuxSplitNode;
      expect(inner.ratio).toBeCloseTo(0.55);
    });
    expect(rootSplit(canvasElement).ratio).toBeCloseTo(0.45);
  },
};

export const Zoomed: Story = {
  args: { scenario: "zoomed" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    expect(canvas.getByTestId("mux-window-zoom")).toBeTruthy();
    expect(canvas.getByRole("group", { name: "editor" })).toBeTruthy();
    expect(canvas.queryByRole("separator")).toBeNull();
  },
};

export const FloatingLayer: Story = {
  args: { scenario: "floating" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2, 2);
    const layer = canvas.getByTestId("mux-floating-layer");
    expect(within(layer).getByRole("group", { name: "scratch" })).toBeTruthy();
    // Bounds are fractions of the window.
    expect(layer.style.left).toBe("50%");
    expect(layer.style.width).toBe("42%");
    expect(canvas.queryByTestId("mux-minimized")).toBeNull();
  },
};

export const MinimizedLayer: Story = {
  args: { scenario: "minimized" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const chips = within(canvas.getByRole("list", { name: "Minimized layers" }));
    expect(chips.getByText("htop")).toBeTruthy();
    expect(canvas.queryByTestId("mux-floating-layer")).toBeNull();
  },
};

export const OwnedByAnotherClient: Story = {
  args: { scenario: "foreign" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const pane = canvas.getByTestId("mux-pane");
    expect(pane).toHaveAttribute("data-ownership", "other");
    expect(control(canvasElement).resizes).toEqual([]);
    await userEvent.click(canvas.getByRole("button", { name: "Take control" }));
    await waitFor(() => expect(pane).toHaveAttribute("data-ownership", "self"));
    expect(canvas.queryByRole("button", { name: "Take control" })).toBeNull();
    // The same renderer now sends this client's size (LPT-027).
    await waitFor(() => expect(control(canvasElement).resizes.length).toBeGreaterThan(0));
    expect(
      control(canvasElement).calls.some(
        (call) => call.method === "claimPane" && (call.request as { mode: string }).mode === "take",
      ),
    ).toBe(true);
  },
};

export const RemotePane: Story = {
  args: { scenario: "remote" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2);
    expect(canvas.getAllByTestId("mux-pane-placeholder")).toHaveLength(2);
    expect(canvas.getByText("Remote pane")).toBeTruthy();
    expect(canvas.getByText("Unsupported pane")).toBeTruthy();
    expect(canvas.queryAllByTestId("mux-pane-surface")).toHaveLength(0);
    expect(
      control(canvasElement).calls.some((call) => call.method === "openStream"),
    ).toBe(false);
  },
};

export const Unavailable: Story = {
  args: { scenario: "unavailable" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("terminal-unavailable");
    expect(
      within(empty).getByRole("heading", { name: "Terminal multiplexer unavailable" }),
    ).toBeTruthy();
    // LPT-006: provider-neutral text.
    expect(empty.textContent).not.toMatch(/Rex|lapis-terminal-host/u);
    expect(canvas.queryByTestId("mux-pane")).toBeNull();
  },
};
