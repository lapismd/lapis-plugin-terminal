<script lang="ts">
  import MuxAppIcon from "../mux/mux-app-icon.svelte";
  import { resolveMuxApp } from "../mux/app-registry";
  import { windowPaneIds } from "../mux/mux-layout";
  import type { MuxWindow } from "../mux/mux-types";
  import type { MuxSessionStore } from "../mux/mux-session-store.svelte";
  let {
    store,
    session,
    tab,
    limit,
    colored,
  }: { store: MuxSessionStore; session: string; tab: MuxWindow; limit: number; colored: boolean } =
    $props();
  let ids = $derived(windowPaneIds(tab));
  let visible = $derived(
    [
      ...(tab.focusedPaneId ? [tab.focusedPaneId] : []),
      ...ids.filter((id) => id !== tab.focusedPaneId),
    ].slice(0, limit),
  );
</script>

{#if visible.length}
  <span class="tiles" class:mono={!colored} aria-hidden="true" data-testid="pane-icons">
    {#each visible as id, index (id)}
      {@const app = resolveMuxApp(store.program(session, id))}
      <span
        class="tile"
        data-program={app.name}
        style:z-index={visible.length - index}
        data-app={app.appId}
      >
        <MuxAppIcon icon={app.icon} />
      </span>
    {/each}
  </span>
{/if}
