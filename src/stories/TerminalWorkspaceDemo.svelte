<script lang="ts">
  import type { App } from "@lapis-notes/api";
  import { tick, untrack } from "svelte";
  import StoryWorkspaceShell from "./StoryWorkspaceShell.svelte";
  import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
  import type { FakeMuxHostsControl } from "../lib/mux/fake-mux-hosts";
  import type { RexHostsScenario } from "./rex-hosts-scenarios";
  import {
    bootTerminalWorkspaceDemo,
    type TerminalWorkspaceDemoMode,
  } from "./create-terminal-workspace-demo";

  import { TerminalView } from "../lib/terminal-view";
  import { TerminalPlugin } from "../lib/terminal-plugin";
  import { FAKE_MUX_PROVIDER } from "../lib/mux/fake-mux-client";
  import { MUX_STORY_SESSION, type MuxStoryScenario } from "./mux-story-scenarios";
  import { seedTerminalWorkspace } from "./terminal-workspace-fixture";
  let {
    surface,
    position = "Top",
    initial,
    offline = false,
    muxScenario,
    claimMode = "manual",
    mode = "rex",
    scenario = "connected",
  }: {
    mode?: TerminalWorkspaceDemoMode;
    scenario?: RexHostsScenario;
    surface?: "rex" | "terminal";
    position?: string;
    initial?: "palette" | "fonts" | "activity" | "page";
    offline?: boolean;
    muxScenario?: MuxStoryScenario;
    claimMode?: "manual" | "focus";
  } = $props();
  let hostsControl = $state.raw<FakeMuxHostsControl | null>(null);

  let app = $state<App | null>(null);
  let control = $state.raw<FakeMuxControl | null>(null);
  let status = $state<"booting" | "ready" | "error">("booting");
  let errorMessage = $state("");
  let root = $state<HTMLDivElement>();

  $effect(() => {
    if (!root || !app || !control) return;
    const owned = root as HTMLDivElement & {
      __lapisApp?: App;
      __muxControl?: FakeMuxControl;
      __hostsControl?: FakeMuxHostsControl | null;
    };
    owned.__lapisApp = app;
    owned.__muxControl = control;
    owned.__hostsControl = hostsControl;
    return () => {
      delete owned.__lapisApp;
      delete owned.__muxControl;
      delete owned.__hostsControl;
    };
  });

  let terminal = $state.raw<TerminalPlugin>();
  $effect(() => {
    const owner = terminal;
    const placement = position;
    if (owner) untrack(() => void owner.terminalUI.preferences.set("placement", placement));
  });
  $effect(() => {
    const options = { mode, scenario, surface, muxScenario, claimMode, initial, offline };
    let cancelled = false;
    status = "booting";
    app = null;
    terminal = undefined;
    const runtime = bootTerminalWorkspaceDemo(
      options.surface || options.muxScenario ? "explicit" : options.mode,
      options.scenario,
      options.muxScenario,
    );
    const setup = runtime
      .then(async (boot) => {
        if (cancelled) return;
        const owner = boot.app.plugins.plugins.get("terminal");
        if (owner instanceof TerminalPlugin) {
          if (options.muxScenario) {
            await owner.updateSettings({ rexClaimMode: options.claimMode });
            if (options.muxScenario === "unavailable") {
              const first = boot.control.snapshot(MUX_STORY_SESSION).windows[0]!;
              boot.control.setAvailable(false);
              const leaf = await owner.openMuxLeaf(
                {
                  provider: FAKE_MUX_PROVIDER,
                  sessionId: MUX_STORY_SESSION,
                  windowId: first.windowId,
                },
                "main",
              );
              await boot.app.workspace.revealLeaf(leaf);
            } else {
              await owner.mux.attachSession(MUX_STORY_SESSION);
            }
          } else if (options.surface) {
            if (options.surface === "rex") {
              await seedTerminalWorkspace(boot);
              const first = owner.mux.store()!.view("review")!.windows[0]!;
              await owner.mux.revealWindow("review", first.windowId);
            } else {
              const leaf = boot.app.workspace.getLeaf("tab");
              await leaf.setViewState({ type: "terminal", state: {}, active: true });
              if (leaf.view instanceof TerminalView) leaf.view.requestStart();
              await boot.app.workspace.revealLeaf(leaf);
            }
            if (options.offline) boot.control.setAvailable(false);
            boot.app.workspace.setBottomPanelOpen(false);
          }
        }
        if (cancelled) return;
        terminal = owner instanceof TerminalPlugin ? owner : undefined;
        app = boot.app;
        control = boot.control;
        hostsControl = boot.hostsControl;
        status = "ready";
        await tick();
        const commands = {
          palette: "command-palette",
          fonts: "change-font",
          page: "plugin-settings",
          activity: "show-activity",
        };
        if (!cancelled && options.initial && owner)
          await boot.app.commands.executeCommand(owner.id + ":" + commands[options.initial]);
      })
      .catch((error) => {
        if (!cancelled) {
          status = "error";
          errorMessage = String(error);
        }
      });
    return () => {
      cancelled = true;
      void setup.then(() =>
        runtime.then(
          (boot) => boot.dispose(),
          () => {},
        ),
      );
    };
  });
</script>

<div
  bind:this={root}
  class="terminal-workspace-demo"
  data-testid="terminal-workspace-demo"
  data-status={status}
>
  {#if status === "error"}
    <div class="terminal-workspace-demo__error" role="alert">
      Unable to start the workspace: {errorMessage}
    </div>
  {:else if app}
    <StoryWorkspaceShell {app} />
  {/if}
</div>

<style>
  .terminal-workspace-demo {
    box-sizing: border-box;
    width: 100%;
    height: 100dvh;
    min-height: 0;
    overflow: hidden;
  }

  .terminal-workspace-demo__error {
    padding: 1rem;
  }
</style>
