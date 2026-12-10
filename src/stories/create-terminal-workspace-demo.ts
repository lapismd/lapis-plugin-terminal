import {
  App,
  installApplicationCompatibility,
  MemoryAppDatabase,
  MemoryVaultAdapter,
} from "@lapis-notes/api";
import { TERMINAL_VIEW_TYPE, TerminalPlugin } from "../lib";
import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
import { MUX_STORY_SESSION } from "./mux-story-scenarios";
import { createStoryTerminalClient } from "./story-terminal-client";

export type TerminalWorkspaceDemoMode = "rex" | "terminal";

/**
 * Boot a real Lapis App with the Terminal plugin over the story terminal
 * client: `rex` attaches the "Onboarding" Rex session (main area by default),
 * `terminal` opens the Terminal panel.
 */
export async function bootTerminalWorkspaceDemo(mode: TerminalWorkspaceDemoMode): Promise<{
  app: App;
  control: FakeMuxControl;
  dispose: () => Promise<void>;
}> {
  const story = createStoryTerminalClient();
  const app = new App({
    version: "0.0.1-story",
    configPath: ".lapis/app.json",
    adapter: new MemoryVaultAdapter(
      { "Welcome.md": "# Welcome\n\nA Lapis vault with Rex attached.\n" },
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
  app.plugins.registerCorePlugins([
    {
      plugin: StoryTerminalPlugin,
      required: false,
      enabledByDefault: true,
      distribution: "first-party-external",
    },
  ]);

  await app.vault.load();
  await app.configuration.load();
  await app.plugins.loadPlugins({
    communityPlugins: "disabled",
    optionalCorePlugins: "configured",
  });
  await app.workspace.loadLayout();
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
  } else {
    await plugin.createTerminal();
  }

  return {
    app,
    control: story.control,
    dispose: async () => {
      for (const loaded of [...app.plugins.corePlugins].reverse()) {
        await loaded.disable().catch(() => undefined);
      }
      await app.workspace.disposeWorkspaceHost();
      await app.appDatabase.close();
      disposeApplicationCompatibility();
    },
  };
}
