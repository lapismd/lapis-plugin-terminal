<script lang="ts">
  import { provideApplicationState, type App } from "@lapis-notes/api";
  import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
  import { AppShell } from "@lapismd/design-core/workspace/app-shell";
  import { onMount, untrack } from "svelte";

  /**
   * The Lapis desktop workspace chrome for app-backed stories: the same
   * design-core AppShell that `@lapis-notes/workspace` mounts, driven by the
   * App's workspace host, without taking that package as a dependency.
   */
  let { app }: { app: App } = $props();

  provideApplicationState(untrack(() => app));
  const { controller } = untrack(() => getWorkspaceHostBinding(app.workspace));

  onMount(() => {
    void controller.start();
  });
</script>

<div class="story-workspace-shell" data-ui-component="lapis-workspace-shell">
  <AppShell.Root {controller} autoStart={false} disposeOnDestroy={false} theme="inherit">
    <AppShell.Surface displayMode="desktop" workspaceLabel="Lapis Notes" />
  </AppShell.Root>
</div>

<style>
  .story-workspace-shell {
    box-sizing: border-box;
    display: grid;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    color: var(--ui-workspace-foreground, var(--foreground));
    background: var(--ui-workspace-background, var(--background));
  }

  .story-workspace-shell :global([data-ui-component="app-shell"]) {
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }
</style>
