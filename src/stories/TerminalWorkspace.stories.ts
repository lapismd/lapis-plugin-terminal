import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, waitFor, within } from "storybook/test";
import TerminalWorkspaceDemo from "./TerminalWorkspaceDemo.svelte";

// LPT-007: the Terminal plugin inside a real Lapis workspace shell, for
// reviewing UI changes before host wiring.
const meta = {
  title: "Plugins/Terminal/Workspace",
  component: TerminalWorkspaceDemo,
  tags: ["visual-pending"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TerminalWorkspaceDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

async function ready(canvasElement: HTMLElement) {
  await waitFor(
    () =>
      expect(canvasElement.querySelector('[data-testid="terminal-workspace-demo"]')).toHaveAttribute(
        "data-status",
        "ready",
      ),
    { timeout: 15_000 },
  );
  return within(canvasElement);
}

/** The "Onboarding" Rex session attached in the main area, as on a server. */
export const RexSession: Story = {
  args: { mode: "rex" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    await waitFor(() => expect(canvas.getAllByTestId("mux-session-label")[0]).toHaveTextContent("Onboarding"), {
      timeout: 15_000,
    });
    // Every Rex window has its own leaf; the active one shows its three panes.
    const visible = () =>
      canvas.getAllByTestId("mux-pane").filter((pane) => pane.getClientRects().length > 0);
    await waitFor(() => expect(visible()).toHaveLength(3), { timeout: 15_000 });
    // LPT-035: pane surfaces draw with grayscale smoothing; titles are regular weight.
    const [pane] = visible();
    const paneSurface = within(pane!).getByTestId("mux-pane-surface");
    expect(getComputedStyle(paneSurface).getPropertyValue("-webkit-font-smoothing")).toBe("antialiased");
    const title = pane!.querySelector<HTMLElement>(".mux-pane-title");
    expect(title).not.toBeNull();
    expect(getComputedStyle(title!).fontWeight).toBe("400");
    // The leaf tab carries the session and window names (LPT-032).
    await waitFor(() => expect(canvas.getAllByText("Onboarding · zsh ~").length).toBeGreaterThan(0));
    // Rex windows open in the main area; the bottom panel stays closed.
    const app = (canvasElement.querySelector("[data-testid=terminal-workspace-demo]") as
      | (HTMLElement & { __lapisApp?: { workspace: { bottomPanel: { collapsed: boolean } } } })
      | null)?.__lapisApp;
    await waitFor(() => expect(app?.workspace.bottomPanel.collapsed).toBe(true));
  },
};

/** The bottom Terminal panel with a zsh-like session. */
export const TerminalPanel: Story = {
  args: { mode: "terminal" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    const newTerminal = await waitFor(() => canvas.getByRole("button", { name: "New Terminal" }), {
      timeout: 15_000,
    });
    // LPT-033: a small inset sits above the first row, and the New Terminal
    // button floats over the surface instead of taking a row.
    const surface = canvas.getByTestId("terminal-surface");
    const panel = surface.parentElement!;
    const inset = surface.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    expect(inset).toBeGreaterThanOrEqual(3);
    expect(inset).toBeLessThanOrEqual(6);
    const toolbar = newTerminal.closest<HTMLElement>(".terminal-toolbar")!;
    expect(getComputedStyle(toolbar).position).toBe("absolute");
    expect(toolbar.getBoundingClientRect().bottom).toBeGreaterThan(surface.getBoundingClientRect().top);
    // LPT-035: canvas glyphs draw with grayscale smoothing.
    expect(getComputedStyle(surface).getPropertyValue("-webkit-font-smoothing")).toBe("antialiased");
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
  args: { mode: "explicit" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    const demo = canvasElement.querySelector("[data-testid=terminal-workspace-demo]") as HTMLElement & {
      __lapisApp?: ExplicitApp;
    };
    const app = demo.__lapisApp!;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(app.workspace.getLeavesOfType("terminal")).toHaveLength(0);

    await app.plugins.plugins.get("terminal")!.createTerminal();
    await waitFor(() => expect(canvas.getByTestId("terminal-panel")).toHaveAttribute("aria-busy", "false"), {
      timeout: 15_000,
    });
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
    await waitFor(() => expect(canvas.queryByTestId("terminal-start")).toBeNull(), { timeout: 15_000 });

    await restore(retained);
    await waitFor(
      () => expect(canvas.getAllByTestId("terminal-panel").at(-1)).toHaveAttribute("aria-busy", "false"),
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
  args: { mode: "standalone-rex" },
  play: async ({ canvasElement }) => {
    const canvas = await ready(canvasElement);
    await waitFor(() => expect(canvas.getAllByTestId("mux-session-label")[0]).toHaveTextContent("Onboarding"), {
      timeout: 15_000,
    });
    const visible = () =>
      canvas.getAllByTestId("mux-pane").filter((pane) => pane.getClientRects().length > 0);
    await waitFor(() => expect(visible()).toHaveLength(3), { timeout: 15_000 });
    const app = (canvasElement.querySelector("[data-testid=terminal-workspace-demo]") as
      | (HTMLElement & {
          __lapisApp?: {
            commands: { getCommand(id: string): unknown; isCommandAvailable(id: string): boolean };
            workspace: {
              getLeavesOfType(type: string): unknown[];
              viewCreator(type: string): unknown;
            };
          };
        })
      | null)?.__lapisApp;
    expect(app).toBeTruthy();
    expect(app!.commands.isCommandAvailable("rex:rex-attach-session")).toBe(true);
    expect(app!.commands.getCommand("rex:rex-split-right")).toBeTruthy();
    expect(app!.commands.getCommand("terminal:open-terminal")).toBeFalsy();
    expect(app!.commands.getCommand("terminal:new")).toBeFalsy();
    expect(app!.workspace.viewCreator("terminal")).toBeFalsy();
    expect(app!.workspace.getLeavesOfType("terminal")).toHaveLength(0);
    expect(app!.workspace.getLeavesOfType("terminal-mux").length).toBeGreaterThan(0);
    expect(canvas.queryByRole("button", { name: "Open Terminal" })).toBeNull();
  },
};
