import {
  App,
  installApplicationCompatibility,
  MemoryAppDatabase,
  MemoryVaultAdapter,
} from "@lapis-notes/api";
import { TERMINAL_VIEW_TYPE, TerminalMuxPlugin, TerminalPlugin } from "../lib";
import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
import type { FakeMuxHostsControl } from "../lib/mux/fake-mux-hosts";
import { REX_HOSTS_SECTION_ID } from "../lib/register-rex-hosts-settings";
import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
import { rexHostsScenario, type RexHostsScenario } from "./rex-hosts-scenarios";
import { MUX_STORY_SESSION } from "./mux-story-scenarios";
import { createStoryTerminalClient } from "./story-terminal-client";

export type TerminalWorkspaceDemoMode =
  | "rex"
  | "terminal"
  | "settings"
  | "parity"
  | "standalone-rex"
  | "explicit";

/**
 * Boot a real Lapis App with the Terminal plugin over the story terminal
 * client: `rex` attaches the "Onboarding" Rex session (main area by default),
 * `terminal` opens the Terminal panel, `settings` opens Settings on the Rex
 * hosts section for the given scenario (LPT-036). `standalone-rex` loads
 * only `TerminalMuxPlugin`, as a host with its own terminal plugin does
 * (LPT-042), and attaches the same session.
 */
export async function bootTerminalWorkspaceDemo(
  mode: TerminalWorkspaceDemoMode,
  scenario: RexHostsScenario = "connected",
): Promise<{
  app: App;
  control: FakeMuxControl;
  hostsControl: FakeMuxHostsControl;
  dispose: () => Promise<void>;
}> {
  const rex = rexHostsScenario(scenario);
  const story = createStoryTerminalClient({
    ...rex.options,
    ...(mode === "explicit" ? { launch: "explicit" as const } : {}),
  });
  if (!rex.available) story.control.setAvailable(false, "Rex is not enabled");
  const app = new App({
    version: "0.0.1-story",
    markdownRenderer: async (text, element) => { element.textContent = text; },
    configPath: ".lapis/app.json",
    adapter: new MemoryVaultAdapter(
      { ...(mode === "parity" ? { ".lapis/hotkeys.json": "{}" } : {}), "Welcome.md": "# Welcome\n\nA Lapis vault with Rex attached.\n" },
      { name: "Terminal Workspace", vaultId: "terminal-workspace", clock: 1_700_000_000_000 },
    ),
    appDatabase: new MemoryAppDatabase("terminal-workspace"),
    workspaceShell: { application: { name: "Lapis Notes" } },
  });
  const disposeApplicationCompatibility = installApplicationCompatibility(app);

  class StoryTerminalPlugin extends TerminalPlugin {
    constructor(owner: App) {
      super(owner, undefined, story.client);
    }
  }
  class StoryRexPlugin extends TerminalMuxPlugin {
    constructor(owner: App) {
      super(owner, undefined, story.client);
    }
  }
  const standalone = mode === "standalone-rex";
  app.plugins.registerCorePlugins([
    {
      plugin: standalone ? StoryRexPlugin : StoryTerminalPlugin,
      required: false,
      enabledByDefault: true,
      distribution: "first-party-external",
    },
  ]);

  await app.vault.load();
  if (mode === "parity") await app.commands.loadHotkeys();
  await app.configuration.load();
  await app.plugins.loadPlugins({
    communityPlugins: "disabled",
    optionalCorePlugins: "configured",
  });
  await app.workspace.loadLayout();
  if (standalone) {
    const rexPlugin = app.plugins.plugins.get("rex");
    if (!(rexPlugin instanceof TerminalMuxPlugin)) throw new Error("Rex plugin did not load");
    app.workspace.leftSplit.collapse();
    await rexPlugin.mux.attachSession(MUX_STORY_SESSION);
    app.workspace.setBottomPanelOpen(false);
    return {
      app,
      control: story.control,
      hostsControl: rex.hostsControl,
      dispose: () => dispose(app, disposeApplicationCompatibility),
    };
  }
  const plugin = app.plugins.plugins.get("terminal");
  if (!(plugin instanceof TerminalPlugin)) throw new Error("Terminal plugin did not load");
  // Focus the review on the terminal: no file sidebar, and the bottom panel
  // only when the story is about the Terminal panel.
  app.workspace.leftSplit.collapse();
  if (mode === "rex") {
    await plugin.mux.attachSession(MUX_STORY_SESSION);
    // The plugin seeds a Terminal panel once the layout is ready; let it
    // settle, then keep the bottom panel closed for the Rex review.
    for (let tries = 0; tries < 100; tries += 1) {
      const seeded = app.workspace.getLeavesOfType(TERMINAL_VIEW_TYPE).length > 0;
      if (seeded && !app.workspace.bottomPanel.collapsed) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    app.workspace.setBottomPanelOpen(false);
  } else if (mode === "terminal") {
    await plugin.createTerminal();
  } else if (mode === "explicit" || mode === "parity") {
    // These stories drive their own views.
  } else {
    getWorkspaceHostBinding(app.workspace).controller.settings.open({
      sectionId: REX_HOSTS_SECTION_ID,
    });
  }

  return {
    app,
    control: story.control,
    hostsControl: rex.hostsControl,
    dispose: () => dispose(app, disposeApplicationCompatibility),
  };
}

async function dispose(app: App, disposeApplicationCompatibility: () => void): Promise<void> {
  for (const loaded of [...app.plugins.corePlugins].reverse()) {
    await loaded.disable().catch(() => undefined);
  }
  await app.workspace.disposeWorkspaceHost();
  await app.appDatabase.close();
  disposeApplicationCompatibility();
}
