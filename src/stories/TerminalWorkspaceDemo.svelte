<script lang="ts">
  import type { App } from "@lapis-notes/api";
  import { onMount } from "svelte";
  import StoryWorkspaceShell from "./StoryWorkspaceShell.svelte";
  import type { FakeMuxControl } from "../lib/mux/fake-mux-client";
  import type { FakeMuxHostsControl } from "../lib/mux/fake-mux-hosts";
  import type { RexHostsScenario } from "./rex-hosts-scenarios";
  import {
    bootTerminalWorkspaceDemo,
    type TerminalWorkspaceDemoMode,
  } from "./create-terminal-workspace-demo";

  let {
    mode = "rex",
    scenario = "connected",
  }: { mode?: TerminalWorkspaceDemoMode; scenario?: RexHostsScenario } = $props();
  let hostsControl = $state<FakeMuxHostsControl | null>(null);

  let app = $state<App | null>(null);
  let control = $state<FakeMuxControl | null>(null);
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

  onMount(() => {
    let cancelled = false;
    const runtime = bootTerminalWorkspaceDemo(mode, scenario);
    void runtime
      .then((booted) => {
        if (cancelled) return;
        app = booted.app;
        control = booted.control;
        hostsControl = booted.hostsControl;
        status = "ready";
      })
      .catch((error: unknown) => {
        status = "error";
        errorMessage = error instanceof Error ? error.message : String(error);
      });
    return () => {
      cancelled = true;
      void runtime.then((booted) => booted.dispose());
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
  :global(body.sb-main-fullscreen:has(.terminal-workspace-demo)) {
    height: 100dvh;
    overflow: hidden;
  }

  :global(body.sb-main-fullscreen #storybook-root:has(.terminal-workspace-demo) > *),
  :global(body.sb-main-fullscreen:has(#storybook-root .terminal-workspace-demo) #storybook-root) {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    padding: 0 !important;
  }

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
