import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
import type { MuxSplitNode } from "../lib/mux/mux-types";
import TerminalWorkspaceDemo from "./TerminalWorkspaceDemo.svelte";
import { MUX_STORY_SESSION } from "./mux-story-scenarios";

// LPT-007: Rex window catalog driven by the in-memory fake mux client.
const meta = {
  title: "Plugins/Terminal/Rex",
  component: TerminalWorkspaceDemo,
  tags: ["visual-pending"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TerminalWorkspaceDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

function control(canvasElement: HTMLElement): FakeMuxControl {
  const root = canvasElement.querySelector<HTMLElement & { __muxControl?: FakeMuxControl }>(
    '[data-testid="terminal-workspace-demo"]',
  );
  if (!root?.__muxControl) throw new Error("The Rex story has no fake mux control");
  return root.__muxControl;
}

function activeSurface(canvasElement: HTMLElement) {
  return within(canvasElement).getByRole("region", {name:"Terminal workspace"});
}
async function panes(canvasElement: HTMLElement, count: number, renderers = 0) {
  await waitFor(() => {
    const surface = activeSurface(canvasElement);
    expect(within(surface).getAllByTestId("mux-pane")).toHaveLength(count);
    expect(surface.querySelectorAll('[data-testid="mux-pane-surface"] canvas')).toHaveLength(renderers);
  }, {timeout: 10000});
  await new Promise(resolve => setTimeout(resolve, 50));
  return within(activeSurface(canvasElement));
}

function rootSplit(canvasElement: HTMLElement): MuxSplitNode {
  return control(canvasElement).snapshot(MUX_STORY_SESSION).windows[0]!.layers[0]!
    .root as MuxSplitNode;
}

export const TwoWaySplit: Story = {
  args: { muxScenario: "two-way" },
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
  args: { muxScenario: "nested" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 3, 3);
    const dividers = canvas.getAllByRole("separator", { name: "Resize split" });
    expect(dividers).toHaveLength(2);
    expect(dividers[0]).toHaveAttribute("aria-orientation", "vertical");
    expect(dividers[1]).toHaveAttribute("aria-orientation", "horizontal");
    // Like the Lapis split handle, each divider grabs the pointer, with the
    // resize cursor, a few pixels either side of its 1px line.
    for (const divider of dividers) {
      const rect = divider.getBoundingClientRect();
      const row = divider.getAttribute("aria-orientation") === "vertical";
      for (const offset of [-4, 0, 4]) {
        // Probe a quarter along the line, clear of the dividers' junction.
        const hit = canvasElement.ownerDocument.elementFromPoint(
          row ? rect.left + rect.width / 2 + offset : rect.left + rect.width / 4,
          row ? rect.top + rect.height / 4 : rect.top + rect.height / 2 + offset,
        );
        expect(hit).toBe(divider);
        expect(getComputedStyle(hit!).cursor).toBe(row ? "col-resize" : "row-resize");
      }
    }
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
  args: { muxScenario: "zoomed" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    expect(canvas.getByTestId("mux-window-zoom")).toBeTruthy();
    expect(canvas.getByRole("group", { name: "editor" })).toBeTruthy();
    expect(canvas.queryByRole("separator")).toBeNull();
  },
};

export const FloatingLayer: Story = {
  args: { muxScenario: "floating" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 3, 3);
    const layer = canvas.getByTestId("mux-floating-layer");
    expect(within(layer).getByRole("group", { name: "scratch" })).toBeTruthy();
    // Bounds are fractions of the window.
    expect(layer.style.left).toBe("30%");
    expect(layer.style.width).toBe("42%");
    expect(canvas.queryByTestId("mux-minimized")).toBeNull();

    // The tiled divider must stay beneath the floating layer.
    const divider = canvas.getByRole("separator", { name: "Resize split" }).getBoundingClientRect();
    const over = layer.getBoundingClientRect();
    const hit = canvasElement.ownerDocument.elementFromPoint(
      divider.left + divider.width / 2,
      over.top + over.height / 2,
    );
    expect(layer.contains(hit)).toBe(true);

    // Dragging the floating pane's header sends moveLayer (LPT-031).
    const header = within(layer).getByTestId("mux-pane-header");
    const box = canvas.getByTestId("mux-window-body").getBoundingClientRect();
    const from = header.getBoundingClientRect();
    const start = { clientX: from.left + 40, clientY: from.top + 8, pointerId: 1, button: 0 };
    header.dispatchEvent(new PointerEvent("pointerdown", { ...start, bubbles: true }));
    layer.dispatchEvent(
      new PointerEvent("pointermove", {
        ...start,
        clientX: start.clientX - box.width * 0.2,
        clientY: start.clientY + box.height * 0.1,
        bubbles: true,
      }),
    );
    await waitFor(() => expect(layer.style.left).toBe("10%"));
    layer.dispatchEvent(new PointerEvent("pointerup", { ...start, bubbles: true }));
    await waitFor(() => {
      const moved = control(canvasElement).snapshot(MUX_STORY_SESSION).windows[0]!.layers[1]!;
      expect(moved.bounds!.x).toBeCloseTo(0.1);
      expect(moved.bounds!.y).toBeCloseTo(0.2);
    });
  },
};

export const PaneControls: Story = {
  args: { muxScenario: "two-way" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2, 2);
    const editor = canvas.getByRole("group", { name: "editor" });
    expect(within(editor).getByTestId("mux-pane-title")).toHaveTextContent("editor");
    const actions = within(editor).getByRole("toolbar", { name: "editor actions" });

    await userEvent.click(within(actions).getByRole("button", { name: "Split down" }));
    await panes(canvasElement, 3, 3);
    expect(control(canvasElement).calls.some((call) => call.method === "split")).toBe(true);

    await userEvent.click(
      within(canvas.getByRole("group", { name: "shell" })).getByRole("button", { name: "Float pane" }),
    );
    await waitFor(() => {
      const layer = canvas.getByTestId("mux-floating-layer");
      expect(within(layer).getByRole("group", { name: "shell" })).toBeTruthy();
    });
    // A floating pane offers an accented, pressed dock toggle.
    const floated = canvas.getByRole("group", { name: "shell" });
    const dock = within(floated).getByRole("button", { name: "Dock pane" });
    expect(dock).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(dock);
    await waitFor(() => expect(canvas.queryByTestId("mux-floating-layer")).toBeNull());
    await panes(canvasElement, 3, 3);

    // The layout re-rendered, so look the editor pane up again.
    const editorAgain = canvas.getByRole("group", { name: "editor" });
    await userEvent.click(within(editorAgain).getByRole("button", { name: "Zoom pane" }));
    await waitFor(() => expect(canvas.getByTestId("mux-window-zoom")).toBeTruthy());
    const restore = canvas.getByRole("button", { name: "Restore pane" });
    expect(restore).toHaveAttribute("aria-pressed", "true");
    expect(canvas.queryByRole("button", { name: "Split right" })).toBeNull();
    await userEvent.click(restore);
    await waitFor(() => expect(canvas.queryByTestId("mux-window-zoom")).toBeNull());

    // Closing a pane asks first, then sends closePane.
    const shell = canvas.getByRole("group", { name: "shell" });
    await userEvent.click(within(shell).getByRole("button", { name: "Close pane" }));
    expect(control(canvasElement).calls.some(call => call.method === "closePane")).toBe(false);
    await userEvent.click(within(shell).getByRole("button", { name: "Click again to close this pane" }));
    await panes(canvasElement, 2, 2);
    expect(control(canvasElement).calls.some((call) => call.method === "closePane")).toBe(true);
  },
};

// LPT-031: the only tiled pane cannot float, so the tiled layer never empties.
export const SinglePaneCannotFloat: Story = {
  args: { muxScenario: "single" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const only = canvas.getByRole("group", { name: "zsh" });
    const float = within(only).getByRole("button", { name: "Float pane" });
    expect(float).toHaveAttribute("aria-disabled", "true");
    expect(float).toHaveAttribute("title", expect.stringMatching(/only tiled pane/i));
    await userEvent.click(float);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(control(canvasElement).calls.some((call) => call.method === "floatPane")).toBe(false);
    expect(canvas.queryByTestId("mux-floating-layer")).toBeNull();

    // A second tiled pane makes floating available again.
    await userEvent.click(within(only).getByRole("button", { name: "Split right" }));
    await panes(canvasElement, 2, 2);
    for (const button of canvas.getAllByRole("button", { name: "Float pane" })) {
      expect(button).not.toHaveAttribute("aria-disabled");
    }
    const first = canvas.getAllByTestId("mux-pane")[0]!;
    await userEvent.click(within(first).getByRole("button", { name: "Float pane" }));
    await waitFor(() => expect(canvas.getByTestId("mux-floating-layer")).toBeTruthy());

    // The pane left tiled is alone again, so it cannot float; the floating one docks.
    await waitFor(() => {
      const tiled = canvasElement.querySelector<HTMLElement>(
        '[data-testid="mux-pane"].mux-pane--docked',
      )!;
      expect(within(tiled).getByRole("button", { name: "Float pane" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
    const layer = canvas.getByTestId("mux-floating-layer");
    const dock = within(layer).getByRole("button", { name: "Dock pane" });
    expect(dock).not.toHaveAttribute("aria-disabled");
    await userEvent.click(dock);
    await waitFor(() => expect(canvas.queryByTestId("mux-floating-layer")).toBeNull());
  },
};

export const PaneMove: Story = {
  args: { muxScenario: "two-way" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2, 2);
    const editor = canvas.getByRole("group", { name: "editor" });
    const server = canvas.getByRole("group", { name: "server" });
    const grip = within(editor).getByTestId("mux-pane-grip");
    expect(grip).toHaveAttribute("data-mux-move-handle");

    // Dragging the title chip highlights the drop edge, like Lapis tab drops.
    const from = grip.getBoundingClientRect();
    const start = { clientX: from.left + 8, clientY: from.top + 8, pointerId: 1, button: 0 };
    grip.dispatchEvent(new PointerEvent("pointerdown", { ...start, bubbles: true }));
    const target = server.getBoundingClientRect();
    const bottom = {
      ...start,
      clientX: target.left + target.width / 2,
      clientY: target.bottom - 10,
      bubbles: true,
    };
    grip.dispatchEvent(new PointerEvent("pointermove", bottom));
    const overlay = await canvas.findByTestId("mux-drop-target");
    expect(overlay).toHaveAttribute("data-target-pane", server.dataset.paneId!);
    expect(overlay).toHaveAttribute("data-direction", "column");
    expect(overlay).toHaveAttribute("data-side", "after");

    grip.dispatchEvent(new PointerEvent("pointerup", bottom));
    await waitFor(() => {
      const root = rootSplit(canvasElement);
      expect(root.direction).toBe("column");
      expect(control(canvasElement).snapshot(MUX_STORY_SESSION).panes[(root.after as { paneId: string }).paneId]?.label).toBe("editor");
    });
    expect(canvas.queryByTestId("mux-drop-target")).toBeNull();
  },
};

export const MinimizedLayer: Story = {
  args: { muxScenario: "minimized" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const chips = within(canvas.getByRole("list", { name: "Minimized layers" }));
    expect(chips.getByText("htop")).toBeTruthy();
    expect(canvas.queryByTestId("mux-floating-layer")).toBeNull();

    // The chip restores the layer, and its minimize control hides it again.
    await userEvent.click(chips.getByRole("button", { name: "Restore htop" }));
    await panes(canvasElement, 2, 2);
    const layer = canvas.getByTestId("mux-floating-layer");
    expect(canvas.queryByTestId("mux-minimized")).toBeNull();
    await userEvent.click(within(layer).getByRole("button", { name: "Minimize pane" }));
    await waitFor(() => expect(canvas.queryByTestId("mux-floating-layer")).toBeNull());
    expect(canvas.getByRole("button", { name: "Restore htop" })).toBeTruthy();
  },
};

export const OwnedByAnotherClient: Story = {
  args: { muxScenario: "foreign" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const pane = canvas.getByTestId("mux-pane");
    expect(pane).toHaveAttribute("data-ownership", "other");
    expect(control(canvasElement).resizes).toEqual([]);
    // The renderer holds the provider's grid instead of fitting the pane.
    const size = control(canvasElement).snapshot(MUX_STORY_SESSION).panes[
      pane.dataset.paneId!
    ]!.size!;
    expect(canvas.getByTestId("mux-pane-surface")).toHaveAttribute("data-cols", String(size.cols));
    // The canvas spans the imposed grid, not a stale fitted viewport: its cell
    // aspect stays a terminal cell's, not 80x24 squeezed into 132 columns.
    const grid = canvas.getByTestId("mux-pane-surface").querySelector("canvas")!;
    await waitFor(() => {
      const cell =
        parseFloat(grid.style.width) / size.cols / (parseFloat(grid.style.height) / size.rows);
      expect(cell).toBeGreaterThan(0.4);
      expect(cell).toBeLessThan(0.75);
    });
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

export const TakesControlOnFocus: Story = {
  args: { muxScenario: "foreign", claimMode: "focus" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 1, 1);
    const pane = canvas.getByTestId("mux-pane");
    expect(pane).toHaveAttribute("data-ownership", "other");
    expect(control(canvasElement).resizes).toEqual([]);
    // Focusing the pane claims it; the renderer then fits and sizes the pane.
    await userEvent.click(canvas.getByTestId("mux-pane-surface"));
    await waitFor(() => expect(pane).toHaveAttribute("data-ownership", "self"));
    await waitFor(() => expect(control(canvasElement).resizes.length).toBeGreaterThan(0));
    const frame = pane.querySelector<HTMLElement>(".mux-pane-frame")!;
    const grid = canvas.getByTestId("mux-pane-surface").querySelector("canvas")!;
    await waitFor(() => {
      expect(canvas.getByTestId("mux-pane-surface")).not.toHaveAttribute("data-cols");
      // Fitted, the canvas stays within the pane instead of the 132-column grid.
      expect(parseFloat(grid.style.width)).toBeLessThanOrEqual(frame.clientWidth);
    });
  },
};

export const WindowHeader: Story = {
  args: { muxScenario: "two-way" },
  play: async ({ canvasElement }) => {
    await panes(canvasElement, 2, 2);
    expect(within(activeSurface(canvasElement)).getByTestId("mux-session-label")).toHaveTextContent("work");
    expect(within(activeSurface(canvasElement)).getAllByRole("tab")).toHaveLength(1);
    expect(within(activeSurface(canvasElement)).getByRole("tab")).toHaveAttribute("aria-selected", "true");
    await userEvent.click(within(within(activeSurface(canvasElement)).getByTestId("mux-window-header")).getByRole("button", { name: "New Tab" }));
    await waitFor(() => expect(within(activeSurface(canvasElement)).getAllByRole("tab")).toHaveLength(2));
    await waitFor(() => expect(within(activeSurface(canvasElement)).getAllByRole("tab")[1]).toHaveAttribute("aria-selected","true"));
    await userEvent.click(within(activeSurface(canvasElement)).getAllByRole("tab")[0]!);
    await waitFor(() => expect(within(activeSurface(canvasElement)).getAllByRole("tab")[0]).toHaveAttribute("aria-selected","true"));
    const body = within(canvasElement.ownerDocument.body);
    // LPT-032: hovering a tab reveals its close button.
    const closeControls = within(activeSurface(canvasElement)).getAllByTestId("mux-window-tab-close");
    expect(closeControls).toHaveLength(2);
    const tab = within(activeSurface(canvasElement)).getAllByTestId("mux-window-tab")[0]!;
    const closeControl = closeControls[0]!;
    const restingBounds = tab.getBoundingClientRect();
    expect(getComputedStyle(tab).paddingInlineEnd).toBe(getComputedStyle(tab).paddingInlineStart);
    expect(getComputedStyle(closeControl).position).toBe("absolute");
    tab.focus();
    await waitFor(() => expect(getComputedStyle(closeControl).opacity).toBe("1"));
    expect(tab.getBoundingClientRect().width).toBe(restingBounds.width);
    // LPT-032: the session menu renames the session in place.
    await userEvent.click(within(activeSurface(canvasElement)).getByTestId("mux-session-menu"));
    await userEvent.click(await body.findByTestId("mux-session-rename"));
    const sessionName = await within(activeSurface(canvasElement)).findByRole("textbox", { name: "Session name" });
    await waitFor(() => expect(sessionName).toHaveFocus());
    expect(getComputedStyle(sessionName).outlineStyle).toBe("none");
    expect(getComputedStyle(sessionName).boxShadow).toBe("none");
    await userEvent.clear(sessionName);
    await userEvent.type(sessionName, "  Ops  {Enter}");
    await waitFor(() => expect(within(activeSurface(canvasElement)).getByTestId("mux-session-label")).toHaveTextContent("Ops"));
    expect(
      control(canvasElement).calls.find((call) => call.method === "renameSession")?.request,
    ).toMatchObject({ label: "Ops" });
    // LPT-032: double-clicking a tab renames its window; F2 does too.
    await userEvent.dblClick(within(activeSurface(canvasElement)).getAllByRole("tab")[0]!);
    const windowName = await within(activeSurface(canvasElement)).findByRole("textbox", { name: "Window name" });
    await waitFor(() => expect(windowName).toHaveFocus());
    expect(getComputedStyle(windowName).outlineStyle).toBe("none");
    expect(getComputedStyle(windowName).boxShadow).toBe("none");
    await userEvent.clear(windowName);
    await userEvent.type(windowName, "build{Enter}");
    await waitFor(() => expect(within(activeSurface(canvasElement)).getAllByRole("tab")[0]).toHaveTextContent("build"));
    within(activeSurface(canvasElement)).getAllByRole("tab")[1]!.focus();
    await userEvent.keyboard("{F2}");
    const second = await within(activeSurface(canvasElement)).findByRole("textbox", { name: "Window name" });
    await userEvent.clear(second);
    await userEvent.type(second, "logs{Escape}");
    await waitFor(() => expect(within(activeSurface(canvasElement)).queryByRole("textbox", { name: "Window name" })).toBeNull());
    expect(within(activeSurface(canvasElement)).getAllByRole("tab")[1]).not.toHaveTextContent("logs");
    expect(
      control(canvasElement).calls.filter((call) => call.method === "renameWindow"),
    ).toHaveLength(1);
    // LPT-032: a new session is named in the header before it is created.
    await userEvent.click(within(activeSurface(canvasElement)).getByTestId("mux-session-menu"));
    await waitFor(() => expect(body.getAllByTestId("mux-session-option")).toHaveLength(1));
    await userEvent.click(body.getByTestId("mux-session-new"));
    const name = await within(activeSurface(canvasElement)).findByRole("textbox", { name: "New session name" });
    await waitFor(() => expect(name).toHaveFocus());
    expect(getComputedStyle(name).outlineStyle).toBe("none");
    expect(getComputedStyle(name).boxShadow).toBe("none");
    await userEvent.type(name, "Onboarding{Enter}");
    await waitFor(() =>
      expect(
        control(canvasElement).calls.find((call) => call.method === "createSession")?.request,
      ).toEqual({ label: "Onboarding" }),
    );
    // LPT-032: the picker is a searchable command view that can create the
    // session it does not find.
    await userEvent.click(within(activeSurface(canvasElement)).getByTestId("mux-session-menu"));
    const search = await body.findByTestId("mux-session-search");
    await userEvent.type(search, "Release");
    await waitFor(() => expect(body.queryAllByTestId("mux-session-option")).toHaveLength(0));
    await userEvent.click(body.getByTestId("mux-session-create"));
    await waitFor(() =>
      expect(
        control(canvasElement).calls.filter((call) => call.method === "createSession").at(-1)?.request,
      ).toEqual({ label: "Release" }),
    );

  },
};

/**
 * A realistic Rex session for reviewing UI changes before host wiring: a
 * named session with three windows, a split with a pane another client
 * sizes, and panes that behave like zsh (try `ls`, `printf hi`, `clear`).
 */
export const Playground: Story = {
  args: { muxScenario: "playground" },
  play: async ({ canvasElement }) => {
    await panes(canvasElement, 3, 3);
    expect(within(activeSurface(canvasElement)).getByTestId("mux-session-label")).toHaveTextContent("Onboarding");
    const tabs = within(activeSurface(canvasElement)).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(["zsh ~", "logs", "scratch"]);
    expect(within(activeSurface(canvasElement)).getAllByTestId("mux-pane").find((pane) => pane.dataset.focused === "true"))
      .toHaveAttribute("aria-label", "zsh");
    await userEvent.click(tabs[1]!);
    await waitFor(() => expect(within(activeSurface(canvasElement)).getAllByRole("tab")[1]).toHaveAttribute("aria-selected", "true"));
    await panes(canvasElement, 1, 1);
    await userEvent.click(within(activeSurface(canvasElement)).getAllByRole("tab")[0]!);
    await panes(canvasElement, 3, 3);
  },
};

export const RemotePane: Story = {
  args: { muxScenario: "remote" },
  play: async ({ canvasElement }) => {
    // A remote terminal that streams renders; one that cannot shows the
    // remote placeholder (LPT-029).
    const canvas = await panes(canvasElement, 3, 1);
    expect(canvas.getAllByTestId("mux-pane-placeholder")).toHaveLength(2);
    expect(canvas.getByText("Remote pane")).toBeTruthy();
    expect(canvas.getByText("Unsupported pane")).toBeTruthy();
    const surfaces = canvas.getAllByTestId("mux-pane-surface");
    expect(surfaces).toHaveLength(1);
    const buildBox = canvas.getByRole("group", { name: "build-box" });
    expect(buildBox).toContainElement(surfaces[0]!);
    expect(within(buildBox).getByRole("img", { name: "Runs on another host" })).toBeTruthy();
    expect(canvas.getAllByTestId("mux-pane-remote")).toHaveLength(1);
    const streams = control(canvasElement).calls.filter((call) => call.method === "openStream");
    expect(streams).toHaveLength(1);
  },
};

export const Unavailable: Story = {
  args: { muxScenario: "unavailable" },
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

// LPT-038 to LPT-041: application icons and live program status from
// provider metadata, without remounting any renderer.
export const ProgramStatus: Story = {
  args: { muxScenario: "two-way" },
  play: async ({ canvasElement }) => {
    const canvas = await panes(canvasElement, 2, 2);
    const fake = control(canvasElement);
    const view = fake.snapshot(MUX_STORY_SESSION);
    const [left, right] = Object.keys(view.panes);
    const surfaces = [...canvasElement.querySelectorAll('[data-testid="mux-pane-surface"] canvas')];
    const pane = (paneId: string) =>
      canvasElement.querySelector<HTMLElement>(`[data-testid="mux-pane"][data-pane-id="${paneId}"]`)!;
    const indicator = (paneId: string) =>
      pane(paneId).querySelector<HTMLElement>('[data-testid="mux-activity"]')!;
    const icon = (paneId: string) =>
      pane(paneId).querySelector<HTMLElement>('[data-testid="mux-app-icon"]')!;
    const zsh = { name: "zsh", argv0: "-zsh" };

    // Unknown activity shows the shell's icon and no indicator.
    fake.setProgram(MUX_STORY_SESSION, left!, { processKnown: true, foreground: zsh });
    await waitFor(() => expect(icon(left!)).toHaveAttribute("data-icon", "zsh"));
    expect(indicator(left!)).toHaveAttribute("data-state", "unknown");

    fake.setProgram(MUX_STORY_SESSION, left!, {
      processKnown: true,
      foreground: { name: "node", argv0: "claude" },
      ancestors: [zsh],
      statuses: [
        {
          id: "",
          state: "blocked",
          kind: "permission",
          app: "claude-code",
          effectiveApp: "claude-code",
          message: "<b>Allow</b> Bash(ls)?",
          updatedAt: "2026-12-12T00:00:00Z",
        },
      ],
    });
    fake.setProgram(MUX_STORY_SESSION, right!, {
      processKnown: true,
      foreground: { name: "node", script: "/usr/lib/node_modules/@openai/codex/bin/codex.js" },
      statuses: [{ id: "", state: "working", progress: 40, app: "codex", updatedAt: "2026-12-12T00:00:01Z" }],
    });
    await waitFor(() => expect(icon(left!)).toHaveAttribute("data-icon", "claudecode"));
    expect(icon(right!)).toHaveAttribute("data-icon", "codex");
    const blocked = indicator(left!);
    expect(blocked).toHaveAttribute("data-state", "blocked");
    expect(blocked).toHaveAttribute("data-reason", "permission");
    // Program text stays plain text.
    expect(blocked).toHaveAccessibleName("Claude Code: Waiting for permission — <b>Allow</b> Bash(ls)?");
    expect(blocked.querySelector("b")).toBeNull();
    expect(indicator(right!)).toHaveAccessibleName("OpenAI Codex: Working, 40%");

    // The tab shows the focused pane's app and the window's most urgent state.
    const tab = canvas.getByRole("tab");
    expect(tab.querySelector('[data-testid="mux-app-icon"]')).toHaveAttribute("data-icon", "claudecode");
    expect(tab.querySelector('[data-testid="mux-activity"]')).toHaveAttribute("data-state", "blocked");
    const tabWidth = tab.getBoundingClientRect().width;

    fake.setProgram(MUX_STORY_SESSION, left!, {
      processKnown: true,
      foreground: zsh,
      statuses: [{ id: "", state: "done", app: "claude-code", owner: { pid: 4, name: "node" }, updatedAt: "2026-12-12T00:00:02Z" }],
    });
    await waitFor(() => expect(indicator(left!)).toHaveAttribute("data-state", "done"));
    // The agent exited: the shell icon returns while its done record stays.
    expect(icon(left!)).toHaveAttribute("data-icon", "zsh");
    expect(tab.querySelector('[data-testid="mux-activity"]')).toHaveAttribute("data-state", "working");
    expect(tab.getBoundingClientRect().width).toBeCloseTo(tabWidth, 0);

    // Metadata changes never remount a renderer.
    expect([...canvasElement.querySelectorAll('[data-testid="mux-pane-surface"] canvas')]).toEqual(surfaces);
  },
};
