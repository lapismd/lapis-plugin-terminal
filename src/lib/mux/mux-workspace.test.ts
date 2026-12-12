import { describe, expect, it, vi } from "vitest";
import { createPlainRenderer } from "../renderers/plain-renderer";
import { DEFAULT_TERMINAL_SETTINGS, type TerminalPluginSettings } from "../terminal-settings";
import { createFakeMuxTerminalClient } from "./fake-mux-client";
import type { TerminalMuxViewState } from "./mux-view-type";
import { MuxWorkspace, type MuxWindowLeaf } from "./mux-workspace";

const flush = async () => {
  for (let index = 0; index < 5; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

function setup(settings: Partial<TerminalPluginSettings> = {}, remoteHostId?: string, workspaceTabs = true) {
  const fake = createFakeMuxTerminalClient();
  fake.control.seedSession({
    sessionId: "s",
    label: "work",
    windows: [
      { label: "one", layout: "a" },
      { label: "two", layout: "b" },
    ],
    activeWindow: 1,
  });
  const opened: Array<{ state: TerminalMuxViewState; placement: string }> = [];
  const revealed: string[] = [];
  const commits: string[] = [];
  const deferred: Array<() => void> = [];
  const leaves: MuxWindowLeaf[] = [];
  let workspace!: MuxWorkspace;
  const makeLeaf = (state: TerminalMuxViewState): MuxWindowLeaf => {
    const leaf: MuxWindowLeaf = {
      muxState: state,
      select(next) {
        const moved = state.sessionId !== next.sessionId;
        if (moved) workspace.unregister(leaf);
        Object.assign(state, next);
        if (moved) workspace.register(leaf);
      },
      close: vi.fn(() => {
        leaves.splice(leaves.indexOf(leaf), 1);
        workspace.unregister(leaf);
      }),
      reveal: vi.fn(async () => {
        revealed.push(state.windowId);
      }),
    };
    leaves.push(leaf);
    workspace.register(leaf);
    return leaf;
  };
  workspace = new MuxWorkspace({
    sessions: () => fake.client,
    workspaceTabs: () => workspaceTabs,
    settings: () => ({ ...DEFAULT_TERMINAL_SETTINGS, ...settings }),
    createRenderer: async () => createPlainRenderer(),
    openLeaf: async (state, placement) => {
      opened.push({ state, placement });
      makeLeaf(state);
    },
    commitLayout: (operation) => commits.push(operation),
    defer: (run) => deferred.push(run),
    ...(remoteHostId ? { remote: { hostId: remoteHostId, client: () => fake.mux } } : {}),
  });
  const windowIds = () => fake.control.snapshot("s").windows.map((window) => window.windowId);
  const runDeferred = () => deferred.splice(0).forEach((run) => run());
  return { ...fake, workspace, opened, revealed, commits, leaves, makeLeaf, windowIds, runDeferred };
}

describe("mux workspace leaf lifecycle (LPT-023, LPT-026)", () => {
  it("opens a single leaf showing the active window and reuses it on tab changes", async () => {
    const { workspace, opened, leaves, windowIds, mux } = setup({}, undefined, false);
    await workspace.attachSession("s");
    expect(opened).toHaveLength(1);
    const leaf = leaves[0]!;
    expect(leaf.muxState.windowId).toBe(windowIds()[1]);
    await workspace.revealWindow("s", windowIds()[0]!);
    expect(leaf.muxState.windowId).toBe(windowIds()[0]);
    await mux.closeWindow({ sessionId: "s", windowId: windowIds()[0]! });
    await flush();
    expect(leaves).toEqual([leaf]);
    expect(leaf.muxState.windowId).toBe(windowIds()[0]);
    expect(opened).toHaveLength(1);
  });

  it("moves the last tab to a session without replacing the originating leaf", async () => {
    const { workspace, leaves, opened, mux, control, windowIds, runDeferred } = setup({}, undefined, false);
    control.seedSession({sessionId:"dest", label:"Destination", windows:[]});
    await workspace.attachSession("s");
    const leaf = leaves[0]!;
    await mux.closeWindow({sessionId:"s", windowId:windowIds()[0]!});
    await flush();
    const id = leaf.muxState.windowId;
    const pane = Object.values(control.snapshot("s").panes)[0]!;
    await workspace.transferWindow(leaf, "dest");
    runDeferred();
    expect(leaves).toEqual([leaf]);
    expect(opened).toHaveLength(1);
    expect(leaf.muxState).toMatchObject({sessionId:"dest",windowId:id});
    const dest = workspace.store()!.view("dest")!;
    expect(dest.panes[pane.paneId]!.streamId).not.toBe(pane.streamId);
    expect(workspace.store()!.isAttached("s")).toBe(false);
    expect(control.snapshot("s").windows).toEqual([]);
  });

  it("opens in the main area by default and honours the bottom-panel setting", async () => {
    const main = setup();
    await main.workspace.attachSession("s");
    await flush();
    expect(main.opened.map((entry) => entry.placement)).toEqual(["main", "main"]);
    const bottom = setup({ rexPlacement: "bottom" });
    await bottom.workspace.attachSession("s");
    await flush();
    expect(bottom.opened.map((entry) => entry.placement)).toEqual(["bottom", "bottom"]);
  });

  it("opens and closes leaves when the provider adds or removes windows", async () => {
    const { workspace, mux, leaves, windowIds } = setup();
    await workspace.attachSession("s");
    await flush();
    const { windowId } = await mux.newWindow({ sessionId: "s" });
    await flush();
    expect(leaves.map((leaf) => leaf.muxState.windowId)).toEqual(windowIds());
    expect(windowIds()).toContain(windowId);
    await mux.closeWindow({ sessionId: "s", windowId: windowIds()[0]! });
    await flush();
    expect(leaves.map((leaf) => leaf.muxState.windowId)).toEqual(windowIds());
  });

  it("does not reopen a leaf the user closed while its window lives", async () => {
    const { workspace, control, leaves } = setup();
    await workspace.attachSession("s");
    await flush();
    leaves[0]!.close();
    control.mutate("s", (view) => {
      view.windows[1]!.label = "renamed";
    });
    await flush();
    expect(leaves).toHaveLength(1);
  });

  it("follows the active window only when the setting allows it", async () => {
    for (const follow of [false, true]) {
      const { workspace, control, revealed, windowIds } = setup({ rexFollowActiveWindow: follow });
      await workspace.attachSession("s");
      await flush();
      revealed.length = 0;
      control.mutate("s", (view) => {
        view.activeWindowId = view.windows[0]!.windowId;
      });
      await flush();
      expect(revealed).toEqual(follow ? [windowIds()[0]] : []);
    }
  });

  it("detaches and disowns after the last leaf closes, without destroying state", async () => {
    const { workspace, control, leaves, runDeferred } = setup();
    await workspace.attachSession("s");
    await flush();
    for (const leaf of [...leaves]) leaf.close();
    expect(control.calls.some((call) => call.method === "detach")).toBe(false);
    runDeferred();
    await flush();
    const methods = control.calls.map((call) => call.method);
    expect(methods).toContain("detach");
    expect(methods).not.toContain("closeWindow");
    expect(methods).not.toContain("closePane");
    expect(workspace.store()?.isAttached("s")).toBe(false);
    expect(control.snapshot("s").windows).toHaveLength(2);
  });

  it("creates a named session and opens its windows (LPT-032)", async () => {
    const { workspace, control, opened } = setup({ shell: "/bin/zsh" });
    const view = await workspace.createSession("  Onboarding ");
    await flush();
    expect(control.calls.find((call) => call.method === "createSession")?.request).toEqual({
      label: "Onboarding",
      shell: "/bin/zsh",
    });
    expect(view?.label).toBe("Onboarding");
    expect(opened.map((entry) => entry.state.sessionId)).toContain(view!.sessionId);
  });

  it("addresses an added host: leaves carry hostId and no cwd is sent (LPT-037)", async () => {
    const { workspace, control, opened } = setup({ cwd: "/srv/notes" }, "host-1");
    expect(workspace.hostId).toBe("host-1");
    const view = await workspace.createSession("Remote");
    await flush();
    expect(control.calls.find((call) => call.method === "createSession")?.request).toEqual({
      label: "Remote",
    });
    const states = opened.filter((entry) => entry.state.sessionId === view!.sessionId);
    expect(states.length).toBeGreaterThan(0);
    for (const { state } of states) expect(state.hostId).toBe("host-1");
  });

  it("leaves on the server's own Rex carry no hostId (LPT-037)", async () => {
    const { workspace, opened } = setup({ cwd: "/srv/notes" });
    expect(workspace.hostId).toBeNull();
    await workspace.attachSession("s");
    await flush();
    expect(opened.length).toBeGreaterThan(0);
    for (const { state } of opened) expect(state).not.toHaveProperty("hostId");
  });

  it("reveals a window's leaf, reopening it when it was closed (LPT-032)", async () => {
    const { workspace, leaves, opened, revealed, windowIds } = setup();
    await workspace.attachSession("s");
    await flush();
    const [first, second] = windowIds();
    await workspace.revealWindow("s", first!);
    expect(revealed.at(-1)).toBe(first);
    const count = opened.length;
    leaves.find((leaf) => leaf.muxState.windowId === second)!.close();
    await workspace.revealWindow("s", second!);
    expect(opened).toHaveLength(count + 1);
    expect(revealed.at(-1)).toBe(second);
  });

  it("keeps the session attached when a leaf moves (unload then load)", async () => {
    const { workspace, control, leaves, makeLeaf, runDeferred } = setup();
    await workspace.attachSession("s");
    await flush();
    const [first, second] = [...leaves];
    first!.close();
    second!.close();
    makeLeaf(second!.muxState);
    runDeferred();
    await flush();
    expect(control.calls.some((call) => call.method === "detach")).toBe(false);
  });

  it("closes restored leaves whose window or session no longer exists", async () => {
    const { workspace, control, leaves, makeLeaf, windowIds, commits } = setup();
    makeLeaf({ provider: "fake-mux", sessionId: "s", windowId: windowIds()[0]! });
    makeLeaf({ provider: "fake-mux", sessionId: "s", windowId: "window-gone" });
    await flush();
    expect(leaves.map((leaf) => leaf.muxState.windowId)).toEqual([windowIds()[0]]);
    // Restore never opens windows the layout did not have.
    expect(control.calls.filter((call) => call.method === "attach")).toHaveLength(1);
    makeLeaf({ provider: "fake-mux", sessionId: "missing", windowId: "w" });
    await flush();
    expect(leaves.map((leaf) => leaf.muxState.sessionId)).toEqual(["s"]);
    expect(commits.length).toBeGreaterThan(0);
  });

  it("closes every leaf when the provider closes the session", async () => {
    const { workspace, control, leaves } = setup();
    await workspace.attachSession("s");
    await flush();
    control.closeSession("s");
    expect(leaves).toHaveLength(0);
  });
});
