<script lang="ts">
  import * as Empty from "@lapismd/design-core/shadcn/empty";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import MuxPaneView from "./mux-pane.svelte";
  import MuxSplit from "./mux-split.svelte";
  import {
    baseLayer,
    findWindow,
    floatingLayers,
    FULL_WINDOW_RECT,
    fractionStyle,
    minimizedLayers,
  } from "./mux-layout";
  import { MUX_UNAVAILABLE_REASON, type MuxRenderContext } from "./mux-render-context";
  import type { MuxLayer } from "./mux-types";

  let {
    context,
    provider,
    sessionId,
    windowId,
    available = true,
  }: {
    context: MuxRenderContext | null;
    provider: string;
    sessionId: string;
    windowId: string;
    /** The host reports a mux client for this provider. */
    available?: boolean;
  } = $props();

  let usable = $derived(
    Boolean(context) && available && context!.store.client.available &&
      context!.store.provider === provider,
  );
  let view = $derived(usable ? context!.store.view(sessionId) : null);
  let error = $derived(usable ? (context!.store.errors[sessionId] ?? null) : null);
  let muxWindow = $derived(findWindow(view, windowId));
  let base = $derived(muxWindow ? baseLayer(muxWindow) : null);
  let floating = $derived(muxWindow ? floatingLayers(muxWindow) : []);
  let minimized = $derived(muxWindow ? minimizedLayers(muxWindow) : []);
  let zoomedPaneId = $derived(
    muxWindow?.zoomedPaneId && view?.panes[muxWindow.zoomedPaneId]
      ? muxWindow.zoomedPaneId
      : null,
  );
  // Provider bounds are fractions of the window (LPT-028).
  function layerStyle(layer: MuxLayer) {
    return fractionStyle(layer.bounds ?? FULL_WINDOW_RECT);
  }

  function layerLabel(layer: MuxLayer): string {
    const root = layer.root;
    const paneId = root.type === "pane" ? root.paneId : null;
    return (paneId && view?.panes[paneId]?.label) || "Floating layer";
  }
</script>

<section
  class="mux-window"
  data-ui-component="terminal-mux-window"
  data-testid="mux-window"
  data-window-id={windowId}
  data-revision={view?.revision ?? 0}
  aria-label={muxWindow ? `${view?.label ?? ""} ${muxWindow.label}`.trim() : "Terminal window"}
>
  {#if !usable}
    {@render empty(
      "terminal-unavailable",
      "square-terminal",
      "Terminal multiplexer unavailable",
      (context?.store.client.reason ?? null) || MUX_UNAVAILABLE_REASON,
    )}
  {:else if error && !view}
    {@render empty("terminal-error", "circle-alert", "Unable to attach", error)}
  {:else if !view}
    <div class="mux-window-loading" data-testid="mux-window-loading" role="status">
      Attaching…
    </div>
  {:else if !muxWindow || !base}
    {@render empty(
      "mux-window-gone",
      "square-terminal",
      "Window closed",
      "This window no longer exists in the multiplexer session.",
    )}
  {:else}
    <div class="mux-window-body" data-testid="mux-window-body">
      {#if zoomedPaneId}
        <div class="mux-window-zoom" data-testid="mux-window-zoom">
          <MuxPaneView
            context={context!}
            sessionId={view.sessionId}
            paneId={zoomedPaneId}
            pane={view.panes[zoomedPaneId]}
            focused={muxWindow.focusedPaneId === zoomedPaneId}
          />
        </div>
      {:else}
        <div class="mux-window-base">
          <MuxSplit context={context!} {view} window={muxWindow} node={base.root} />
        </div>
        {#each floating as layer (layer.layerId)}
          <div
            class="mux-window-floating"
            data-testid="mux-floating-layer"
            data-layer-id={layer.layerId}
            style:left={layerStyle(layer).left}
            style:top={layerStyle(layer).top}
            style:width={layerStyle(layer).width}
            style:height={layerStyle(layer).height}
          >
            <MuxSplit context={context!} {view} window={muxWindow} node={layer.root} readOnly />
          </div>
        {/each}
      {/if}
    </div>
    {#if minimized.length > 0}
      <ul class="mux-window-minimized" aria-label="Minimized layers" data-testid="mux-minimized">
        {#each minimized as layer (layer.layerId)}
          <li class="mux-window-chip" data-testid="mux-minimized-chip" data-layer-id={layer.layerId}>
            {layerLabel(layer)}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

{#snippet empty(testId: string, icon: string, title: string, description: string)}
  <div class="mux-window-empty">
    <Empty.Root data-testid={testId}>
      <Empty.Header>
        <Empty.Media variant="icon">
          <WorkspaceIcon name={icon} />
        </Empty.Media>
        <Empty.Title role="heading" aria-level={2}>{title}</Empty.Title>
        <Empty.Description>{description}</Empty.Description>
      </Empty.Header>
    </Empty.Root>
  </div>
{/snippet}

<style>
  .mux-window {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    --mux-pane-gap: 7px;
    --mux-pane-radius: 10px;
    color: var(--ui-workspace-view-foreground);
    background: var(--ui-workspace-view-background);
  }

  /* Rex-style chrome: pane cards sit on the muted window surface. */
  .mux-window-body {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: var(--mux-pane-gap, 7px);
    background: var(--ui-workspace-muted, var(--muted, transparent));
  }

  .mux-window-base,
  .mux-window-zoom {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .mux-window-floating {
    position: absolute;
    display: flex;
    box-sizing: border-box;
    border-radius: var(--mux-pane-radius);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
    background: var(--ui-workspace-view-background);
  }

  .mux-window-minimized {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0;
    padding: 0 var(--mux-pane-gap) var(--mux-pane-gap);
    list-style: none;
    background: var(--ui-workspace-muted, var(--muted, transparent));
  }

  .mux-window-chip {
    padding: 0.125rem 0.5rem;
    border-radius: 999px;
    font-size: 0.75rem;
    border: 1px solid var(--ui-workspace-border, var(--border, currentColor));
  }

  .mux-window-empty,
  .mux-window-loading {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .mux-window-loading {
    align-items: center;
    justify-content: center;
  }
</style>
