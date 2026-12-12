import { afterEach, describe, expect, it, vi } from "vitest";
import type { App, Plugin } from "@lapis-notes/api";

/**
 * A minimal App and Plugin with the real API's command and view behaviour:
 * command IDs are namespaced by plugin id, and `workspace.registerView`
 * replaces any earlier creator for the type.
 */
vi.mock("@lapis-notes/api", () => {
  class FakePlugin {
    #cleanup: Array<() => void> = [];
    constructor(
      public app: FakeApp,
      public manifest: { id: string; name: string; version: string },
    ) {}
    get id() {
      return this.manifest.id;
    }
    async load() {
      await (this as unknown as { onload(): Promise<void> }).onload();
    }
    async unload() {
      for (const run of this.#cleanup.reverse()) run();
      this.#cleanup = [];
    }
    register(run: () => void) {
      this.#cleanup.push(run);
    }
    addCommand(command: { id: string; name: string }) {
      command.id = `${this.manifest.id}:${command.id}`;
      this.app.commands.set(command.id, command);
      this.register(() => this.app.commands.delete(command.id));
      return command;
    }
    registerView(type: string, creator: unknown, access?: { kind: string; command?: { id: string; name: string } }) {
      this.app.workspace.views.set(type, creator);
      this.register(() => this.app.workspace.views.delete(type));
      if (access?.kind === "command" && access.command) this.addCommand(access.command);
    }
    registerSettingsSection(definition: { section: { id: string; sourcePluginId?: string } }) {
      this.app.sections.push(definition.section);
      this.register(() => this.app.sections.splice(this.app.sections.indexOf(definition.section), 1));
    }
    addRibbonIcon(icon: string) {
      this.app.ribbon.push(icon);
    }
    async loadData() {
      return this.app.data.get(this.manifest.id) ?? null;
    }
    async saveData(value: unknown) {
      this.app.data.set(this.manifest.id, structuredClone(value));
    }
  }
  type FakeApp = ReturnType<typeof fakeApp>;
  function fakeApp() {
    const views = new Map<string, unknown>();
    return {
      commands: new Map<string, unknown>(),
      sections: [] as Array<{ id: string; sourcePluginId?: string }>,
      ribbon: [] as string[],
      notices: [] as string[],
      seeds: 0,
      data: new Map<string, unknown>(),
      notifications: {
        notify(input: { message: string }) {
          app.notices.push(input.message);
        },
      },
      workspace: {
        views,
        viewCreator: (type: string) => views.get(type),
        onLayoutReady() {
          app.seeds += 1;
        },
        requestSaveLayout() {},
        getLeavesOfType: () => [],
        opened: [] as unknown[],
        getLeaf() {
          return { setViewState: async (state: unknown) => app.workspace.opened.push(state) };
        },
        getBottomLeaf() {
          return { setViewState: async (state: unknown) => app.workspace.opened.push(state) };
        },
      },
    };
  }
  const app = fakeApp();
  return {
    Plugin: FakePlugin,
    View: class {},
    FuzzySuggestModal: class {},
    Notice: class {},
    WorkspaceLeaf: class {},
    promptConfirm: async () => true,
    getNativeDesktopBridge: () => null,
    hasNativeDesktopCapability: () => false,
    __app: app,
    __reset() {
      const next = fakeApp();
      Object.assign(app, next, {
        notifications: { notify: (input: { message: string }) => app.notices.push(input.message) },
      });
    },
  };
});
vi.mock("@lapis-notes/api/workspace-host", () => ({
  getWorkspaceHostBinding: () => {
    throw new Error("Workspace host binding is not initialized");
  },
}));
vi.mock("./terminal-panel.svelte", () => ({ default: {} }));
vi.mock("./mux/mux-window.svelte", () => ({ default: {} }));
vi.mock("./renderers/ghostty-engine", () => ({ createGhosttyRenderer: async () => ({}) }));

const api = (await import("@lapis-notes/api")) as unknown as {
  __app: FakeAppShape;
  __reset(): void;
};
type FakeAppShape = {
  commands: Map<string, unknown>;
  sections: Array<{ id: string; sourcePluginId?: string }>;
  ribbon: string[];
  notices: string[];
  seeds: number;
  data: Map<string, unknown>;
  workspace: { viewCreator(type: string): unknown };
};
const { createFakeMuxTerminalClient } = await import("./mux/fake-mux-client");
const { MUX_COMMAND_IDS } = await import("./mux/mux-commands");
const { TERMINAL_MUX_VIEW_TYPE } = await import("./mux/mux-view-type");
const { TerminalMuxPlugin, TERMINAL_MUX_PLUGIN_ID } = await import("./terminal-mux-plugin");
const { TerminalPlugin, TERMINAL_PLUGIN_VERSION } = await import("./terminal-plugin");
const { createFakeTerminalSessionClient } = await import("./terminal-session-fake");
const { TERMINAL_VIEW_TYPE } = await import("./terminal-view-type");
const { REX_HOSTS_SECTION_ID } = await import("./register-rex-hosts-settings");
import type { TerminalSessionClient } from "./terminal-session-fake";
type TerminalMuxPluginType = InstanceType<typeof TerminalMuxPlugin>;

type Booted = { app: FakeAppShape; plugins: Plugin[]; notices: string[] };
let booted: Booted | null = null;

function sessions(): TerminalSessionClient {
  const fake = createFakeMuxTerminalClient();
  fake.control.seedSession({
    sessionId: "s",
    label: "work",
    windows: [{ label: "editor", layout: "shell" }],
  });
  return { ...createFakeTerminalSessionClient(), mux: fake.mux };
}

/** Loads the given plugin classes, in order, on a fresh fake App. */
async function boot(
  classes: Array<new (app: App) => Plugin>,
  data: Record<string, unknown> = {},
): Promise<Booted> {
  api.__reset();
  const app = api.__app;
  for (const [id, value] of Object.entries(data)) app.data.set(id, value);
  const plugins: Plugin[] = [];
  for (const Class of classes) {
    const plugin = new Class(app as unknown as App);
    await plugin.load();
    plugins.push(plugin);
  }
  booted = { app, plugins, notices: app.notices };
  return booted;
}

const appearanceCommands = ["command-palette", "change-session", "rename-session", "rename-tab",
  "previous-tab", "next-tab", "previous-session", "next-session", "close-tab",
  "remote-host", "new-session", "new-tab", "show-activity", "change-cursor", "change-font", "increase-font",
  "decrease-font", "reset-font", "tabs-above", "tabs-below", "tabs-left", "tabs-right",
  "move-tab-left", "move-tab-right", "move-tab-to-session", "move-tab-to-previous-session", "move-tab-to-next-session",
  "group-activity-session", "group-activity-status", "plugin-settings"];
const commandIds = (app: FakeAppShape) => [...app.commands.keys()];

class HostRex extends TerminalMuxPlugin {
  constructor(app: App) {
    super(app, undefined, sessions(), { sessionDefaults: () => ({ cwd: " notes " }) });
  }
}
class HostTerminal extends TerminalPlugin {
  constructor(app: App) {
    super(app, undefined, sessions());
  }
}

afterEach(async () => {
  for (const plugin of [...(booted?.plugins ?? [])].reverse()) await plugin.unload();
  booted = null;
});

describe("TerminalMuxPlugin (LPT-042)", () => {
  it("registers the inline palette and appearance settings for standalone Rex", async () => {
    const { app } = await boot([HostRex]);
    expect(commandIds(app)).toContain("rex:command-palette");
    expect(app.sections.map(section => section.id)).toContain("rex");
  });

  it("registers only the Rex features under its own identity", async () => {
    const { app, plugins } = await boot([HostRex]);
    const plugin = plugins[0] as TerminalMuxPluginType;
    expect(plugin.manifest).toMatchObject({ id: TERMINAL_MUX_PLUGIN_ID, name: "Rex" });
    expect(plugin.manifest.version).toBe(TERMINAL_PLUGIN_VERSION);
    expect(app.workspace.viewCreator(TERMINAL_MUX_VIEW_TYPE)).toBeTruthy();
    expect(app.workspace.viewCreator(TERMINAL_VIEW_TYPE)).toBeUndefined();
    const ids = commandIds(app);
    expect(ids.filter((id) => id.startsWith("rex:")).sort()).toEqual(
      [...MUX_COMMAND_IDS, ...appearanceCommands].map((id) => `rex:${id}`).sort(),
    );
    expect(ids.some((id) => id.startsWith("terminal:"))).toBe(false);
    // No ribbon, no plain terminal seed, and only the Rex hosts section here.
    expect(app.ribbon).toEqual([]);
    expect(app.seeds).toBe(0);
    expect(app.sections).toEqual([
      expect.objectContaining({ id: "rex", sourcePluginId: "rex" }),
      expect.objectContaining({ id: REX_HOSTS_SECTION_ID, sourcePluginId: "rex" }),
    ]);
  });

  it.each([HostTerminal, HostRex])("restores appearance and cleans up the owning registrations", async (PluginClass) => {
    const {app, plugins} = await boot([PluginClass]);
    const first = plugins[0] as HostTerminal | HostRex;
    await Promise.all([first.terminalUI.preferences.set("size", 14), first.updateSettings({rexPlacement:"bottom"})]);
    await first.unload();
    expect(app.sections).toHaveLength(0);
    expect(commandIds(app)).toHaveLength(0);
    const restored = new PluginClass(app as unknown as App);
    plugins.splice(0,1,restored);
    await restored.load();
    expect(restored.getSettings().rexPlacement).toBe("bottom");
    expect(restored.terminalUI.preferences.values.size).toBe(14);
  });

  it("persists only Rex settings and takes shell and cwd from the host", async () => {
    const { plugins } = await boot([HostRex], {
      rex: { rexPlacement: "bottom", shell: "/bin/fish", cwd: "elsewhere" },
    });
    const plugin = plugins[0] as TerminalMuxPluginType;
    expect(plugin.getSettings()).toEqual({
      shell: "",
      cwd: "notes",
      rexPlacement: "bottom",
      rexFollowActiveWindow: false,
      rexClaimMode: "focus",
    });
    await plugin.updateSettings({ rexClaimMode: "manual", shell: "/bin/zsh" });
    expect(await (plugin as unknown as { loadData(): Promise<unknown> }).loadData()).toEqual({
      rexPlacement: "bottom",
      rexFollowActiveWindow: false,
      rexClaimMode: "manual",
    });
  });

  it("creates sessions with the host's session defaults", async () => {
    const { plugins } = await boot([HostRex]);
    const plugin = plugins[0] as TerminalMuxPluginType;
    const created: unknown[] = [];
    const mux = plugin.sessions.mux!;
    const createSession = mux.createSession.bind(mux);
    mux.createSession = (options) => {
      created.push(options);
      return createSession(options);
    };
    await plugin.mux.createSession("ops");
    expect(created).toEqual([{ label: "ops", cwd: "notes" }]);
    // The new session's window opens in the main area by default.
    await vi.waitFor(() =>
      expect((api.__app.workspace as unknown as { opened: unknown[] }).opened).toEqual([
        expect.objectContaining({ type: TERMINAL_MUX_VIEW_TYPE }),
      ]),
    );
  });
});

describe("one terminal-mux owner per App (LPT-043)", () => {
  it("TerminalMuxPlugin adds no Rex features beside TerminalPlugin", async () => {
    const { app, notices } = await boot([HostTerminal, HostRex]);
    const ids = commandIds(app);
    expect(ids).toContain("terminal:rex-attach-session");
    expect(ids).toContain("terminal:new");
    expect(ids.some((id) => id.startsWith("rex:"))).toBe(false);
    expect(app.sections.map((section) => section.sourcePluginId)).toEqual(["terminal", "terminal"]);
    expect(notices.some((text) => text.includes('"rex"'))).toBe(true);
  });

  it("TerminalPlugin keeps only its plain terminal after TerminalMuxPlugin", async () => {
    const { app, notices } = await boot([HostRex, HostTerminal]);
    const ids = commandIds(app);
    expect(ids).toContain("rex:rex-attach-session");
    expect(ids).toContain("terminal:new");
    expect(ids).toContain("terminal:open-terminal");
    expect(ids.some((id) => id.startsWith("terminal:rex-"))).toBe(false);
    expect(app.sections.map((section) => section.sourcePluginId)).toEqual(["rex", "rex", "terminal"]);
    expect(app.ribbon).toEqual(["square-terminal"]);
    expect(app.workspace.viewCreator(TERMINAL_VIEW_TYPE)).toBeTruthy();
    expect(notices.some((text) => text.includes('"terminal"'))).toBe(true);
  });

  it("TerminalPlugin alone keeps its ids and Rex commands", async () => {
    const { app, notices } = await boot([HostTerminal]);
    const ids = commandIds(app);
    for (const id of MUX_COMMAND_IDS) expect(ids).toContain(`terminal:${id}`);
    expect(ids).toContain("terminal:new");
    expect(ids).toContain("terminal:open-terminal");
    expect(app.workspace.viewCreator(TERMINAL_MUX_VIEW_TYPE)).toBeTruthy();
    expect(app.sections.map((section) => section.id)).toEqual(["terminal", REX_HOSTS_SECTION_ID]);
    expect(app.ribbon).toEqual(["square-terminal"]);
    expect(app.seeds).toBe(1);
    expect(notices).toEqual([]);
  });
});
