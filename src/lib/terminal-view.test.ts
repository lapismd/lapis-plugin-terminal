import { expect, it, vi } from "vitest";
import { mount, unmount } from "svelte";
import type { WorkspaceLeaf } from "@lapis-notes/api";
import { TerminalView } from "./terminal-view";
import type { TerminalPlugin } from "./terminal-plugin";

vi.mock("@lapis-notes/api", () => ({
  View: class {
    state: Record<string, unknown> = {};
    constructor(public leaf: WorkspaceLeaf) {}
    getState() {
      return this.state;
    }
    async setState(state: Record<string, unknown>) {
      this.state = state;
    }
    get app() {
      return this.leaf.app;
    }
    get containerEl() {
      return this.leaf.containerEl;
    }
  },
}));
vi.mock("svelte", () => ({
  mount: vi.fn(() => ({})),
  unmount: vi.fn(async () => {}),
}));
vi.mock("./interface/TerminalSurface.svelte", () => ({ default: {} }));

it("retires the view's PTY when layout replacement unloads it", async () => {
  const stop = vi.fn(async () => {});
  const plugin = {
    sessions: {
      create: vi.fn(async () => ({ sessionId: "owned" })),
      stop,
      onExit: vi.fn(() => vi.fn()),
    },
  } as unknown as TerminalPlugin;
  const leaf = { app: {}, containerEl: {} } as WorkspaceLeaf;
  const view = new TerminalView(leaf, plugin);
  view.onload();
  const owner = view.tabs.active.owner;
  await owner.acquire({});
  await view.onunload();
  expect(unmount).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledExactlyOnceWith("owned");
  await expect(owner.acquire({})).rejects.toThrow(/closed/);
});

it("hands a pending PTY to a replacement view on the same leaf", async () => {
  vi.mocked(mount).mockClear();
  let resolve!: (session: { sessionId: string }) => void;
  const create = vi.fn(
    () =>
      new Promise<{ sessionId: string }>((done) => {
        resolve = done;
      }),
  );
  const stop = vi.fn(async () => {});
  const plugin = {
    sessions: { create, stop, onExit: vi.fn(() => vi.fn()) },
  } as unknown as TerminalPlugin;
  const leaf = { app: {}, containerEl: {} } as WorkspaceLeaf;
  const first = new TerminalView(leaf, plugin);
  leaf.view = first;
  first.onload();
  const owner = first.tabs.active.owner;
  const pending = owner.acquire({});
  const retiring = first.onunload();
  const replacement = new TerminalView(leaf, plugin);
  leaf.view = replacement;
  replacement.onload();
  const next = replacement.tabs.active.owner;
  expect(next).toBe(owner);
  const attaching = next.acquire({});
  resolve({ sessionId: "retained" });
  await Promise.all([pending, attaching, retiring]);
  expect(create).toHaveBeenCalledOnce();
  expect(stop).not.toHaveBeenCalled();
  expect(replacement.getState()).toEqual({ sessionId: "retained" });
  await replacement.onunload();
  expect(stop).toHaveBeenCalledExactlyOnceWith("retained");
});

it("omits an unbound session from layout snapshots so richer live state survives projection", async () => {
  const plugin = {
    reserveTerminalNumber: () => 1,
  } as unknown as TerminalPlugin;
  const view = new TerminalView({} as WorkspaceLeaf, plugin);
  await view.setState({ terminalNumber: 1, sessionId: null });
  expect(view.getState()).toEqual({ terminalNumber: 1 });
});

it("persists a bound session in layout snapshots", async () => {
  const plugin = {
    reserveTerminalNumber: () => 1,
  } as unknown as TerminalPlugin;
  const view = new TerminalView({} as WorkspaceLeaf, plugin);
  await view.setState({ terminalNumber: 1, sessionId: "bound" });
  expect(view.getState()).toEqual({ terminalNumber: 1, sessionId: "bound" });
});

it("keeps inactive shells live and restores each tab and the selection", async () => {
  let next = 1;
  const stop = vi.fn(async () => {});
  const plugin = {
    sessions: { stop },
    reserveTerminalNumber(stored?: number) {
      const number = stored ?? next;
      next = Math.max(number + 1, next);
      return number;
    },
  } as unknown as TerminalPlugin;
  const view = new TerminalView({} as WorkspaceLeaf, plugin);
  await view.setState({ terminalNumber: 1, sessionId: "shell-one" });
  view.addTab();
  view.tabs.active.owner.restore("shell-two");
  const saved = view.getState();
  expect(saved).toEqual({
    terminalNumber: 2,
    sessionId: "shell-two",
    terminalTabs: [
      { terminalNumber: 1, sessionId: "shell-one" },
      { terminalNumber: 2, sessionId: "shell-two" },
    ],
  });
  const restored = new TerminalView({} as WorkspaceLeaf, plugin);
  await restored.setState(saved);
  expect(restored.getState()).toEqual(saved);
  expect(restored.getDisplayText()).toBe("Terminal 2");
  restored.selectTab(restored.tabs.items[0]!);
  expect(restored.getDisplayText()).toBe("Terminal 1");
  expect(stop).not.toHaveBeenCalled();
  restored.closeTab(restored.tabs.active);
  await Promise.resolve();
  expect(stop).toHaveBeenCalledExactlyOnceWith("shell-one");
  expect(restored.getState()).toEqual({ terminalNumber: 2, sessionId: "shell-two" });
});
it("retires the last tab's shell when its leaf closes without unloading the View (LPT-049)", async () => {
  const stop = vi.fn(async () => {});
  const plugin = {
    sessions: {
      create: vi.fn(async () => ({ sessionId: "last" })),
      stop,
      onExit: vi.fn(() => vi.fn()),
    },
  } as unknown as TerminalPlugin;
  const detach = vi.fn();
  const leaf = {
    app: { workspace: { bottomPanel: {}, requestSaveLayout: vi.fn() } },
    containerEl: {},
    parent: {},
    detach,
  } as unknown as WorkspaceLeaf;
  const view = new TerminalView(leaf, plugin);
  await view.tabs.active.owner.acquire({});
  view.closeTab(view.tabs.active);
  await vi.waitFor(() => expect(stop).toHaveBeenCalledExactlyOnceWith("last"));
  expect(detach).toHaveBeenCalledOnce();
  await view.onunload();
  expect(stop).toHaveBeenCalledOnce();
});
it("never restores a start request from view state (LPT-045)", async () => {
  const plugin = { reserveTerminalNumber: () => 1 } as unknown as TerminalPlugin;
  const view = new TerminalView({} as WorkspaceLeaf, plugin);
  await view.setState({ terminalNumber: 1, start: true });
  const owner = view.tabs.active.owner;
  expect(owner.startRequested).toBe(false);
  expect(view.getState()).toEqual({ terminalNumber: 1 });
  const started = vi.fn();
  owner.onStart(started);
  view.requestStart();
  expect(owner.startRequested).toBe(true);
  expect(started).toHaveBeenCalledOnce();
});
