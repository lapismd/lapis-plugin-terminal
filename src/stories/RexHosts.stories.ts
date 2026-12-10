import type { Meta, StoryObj } from "@storybook/svelte-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { FakeMuxHostsControl } from "../lib/mux/fake-mux-hosts";
import TerminalWorkspaceDemo from "./TerminalWorkspaceDemo.svelte";

// LPT-036: the declarative Rex hosts settings section, opened in Settings
// inside a real Lapis workspace shell over the fake hosts client.
const meta = {
  title: "Plugins/Terminal/Rex Hosts",
  component: TerminalWorkspaceDemo,
  tags: ["visual-pending"],
  parameters: { layout: "fullscreen" },
  args: { mode: "settings", scenario: "connected" },
} satisfies Meta<typeof TerminalWorkspaceDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  await waitFor(
    () =>
      expect(
        canvasElement.querySelector('[data-testid="terminal-workspace-demo"]'),
      ).toHaveAttribute("data-status", "ready"),
    { timeout: 15_000 },
  );
  const body = within(canvasElement.ownerDocument.body);
  const settings = await waitFor(
    () => {
      const found = body
        .getAllByRole("dialog")
        .filter((node) => within(node).queryByText("Server Rex"));
      expect(found.length).toBeGreaterThan(0);
      return found.at(-1)!;
    },
    { timeout: 10_000 },
  );
  return within(settings);
}

function hostsControl(canvasElement: HTMLElement): FakeMuxHostsControl {
  const root = canvasElement.querySelector<HTMLElement & { __hostsControl?: FakeMuxHostsControl }>(
    '[data-testid="terminal-workspace-demo"]',
  );
  if (!root?.__hostsControl) throw new Error("The story has no fake hosts control");
  return root.__hostsControl;
}

export const Connected: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await section(canvasElement);
    await waitFor(() => expect(dialog.getByText("On this machine")).toBeVisible());
    await expect(dialog.getByRole("button", { name: /Copy server Rex host ID/ })).toBeVisible();
    // The private key spans the section below its description.
    const key = dialog.getByLabelText("Existing private key");
    const item = key.closest<HTMLElement>('[data-setting-id="terminal.rex.importKey"]')!;
    const info = item.querySelector(".ui-workspace-setting-item__info")!.getBoundingClientRect();
    const box = key.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(info.bottom);
    expect(box.width).toBeGreaterThan(item.getBoundingClientRect().width * 0.9);
  },
};

export const ServerRexThroughForward: Story = { args: { scenario: "forwarded" } };
export const ServerRexNotConfigured: Story = { args: { scenario: "not-configured" } };
export const HostProblems: Story = { args: { scenario: "problems" } };
export const NoHosts: Story = { args: { scenario: "empty" } };
export const HostsUnsupported: Story = { args: { scenario: "no-hosts-capability" } };

async function confirm(canvasElement: HTMLElement, title: string, label: string) {
  const body = within(canvasElement.ownerDocument.body);
  const prompt = await waitFor(() => body.getByRole("dialog", { name: title }));
  await userEvent.click(within(prompt).getByRole("button", { name: label }));
  await waitFor(() => expect(body.queryByRole("dialog", { name: title })).toBeNull());
}

/** Add a host with a generated key, verify its host key, connect, remove. */
export const AddTrustAndRemove: Story = {
  args: { scenario: "empty" },
  play: async ({ canvasElement }) => {
    const dialog = await section(canvasElement);
    const control = hostsControl(canvasElement);
    await userEvent.click(await dialog.findByRole("button", { name: "Add host" }));
    await userEvent.type(dialog.getByLabelText("SSH hosts Name row 1"), "Build box");
    await userEvent.type(dialog.getByLabelText("SSH hosts Address row 1"), "me@build.example.com:2222");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(dialog.getByText("Verify host key")).toBeVisible());
    await expect(dialog.getByText(/^ssh-ed25/)).toBeInTheDocument();
    control.authorize("host-1");
    await userEvent.click(dialog.getByRole("button", { name: "Verify host key" }));
    await confirm(canvasElement, "Trust this host key?", "Trust and connect");
    await waitFor(() => expect(dialog.getByText("Connected", { selector: "span" })).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await confirm(canvasElement, "Remove this host?", "Remove");
    await waitFor(() => expect(dialog.queryByLabelText("SSH hosts Name row 1")).toBeNull());
    expect(control.calls.map((call) => call.method)).toEqual([
      "list", "add", "probe", "trust", "connect", "remove",
    ]);
    expect(control.calls[1]?.request).toMatchObject({
      label: "Build box", hostname: "build.example.com", port: 2222, username: "me",
      key: { kind: "generate" },
    });
  },
};

/** A pasted key is sent once with the new host and cleared from the field. */
export const ImportedKeyIsCleared: Story = {
  args: { scenario: "empty" },
  play: async ({ canvasElement }) => {
    const dialog = await section(canvasElement);
    const control = hostsControl(canvasElement);
    const key = dialog.getByLabelText("Existing private key") as HTMLTextAreaElement;
    await userEvent.type(key, "-----BEGIN OPENSSH PRIVATE KEY-----");
    await userEvent.click(await dialog.findByRole("button", { name: "Add host" }));
    await userEvent.type(dialog.getByLabelText("SSH hosts Name row 1"), "Lab");
    await userEvent.type(dialog.getByLabelText("SSH hosts Address row 1"), "ops@10.0.0.12");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(key.value).toBe(""));
    expect(control.calls[1]?.request).toMatchObject({ key: { kind: "import" } });
  },
};
