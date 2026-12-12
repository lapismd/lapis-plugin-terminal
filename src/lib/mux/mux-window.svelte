<script lang="ts">
  import * as Empty from "@lapismd/design-core/shadcn/empty";
  import { resolveWorkspaceDropOverlay } from "@lapismd/design-core/workspace/drop-overlay";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import MuxPaneView from "./mux-pane.svelte";
  import MuxSplit from "./mux-split.svelte";
  import MuxWindowHeader from "./mux-window-header.svelte";
  import {
    baseLayer,
    findWindow,
    floatingLayers,
    FULL_WINDOW_RECT,
    fractionStyle,
    minimizedLayers,
    moveBounds,
  } from "./mux-layout";
  import { MUX_UNAVAILABLE_REASON, type MuxRenderContext } from "./mux-render-context";
  import type { MuxDirection, MuxLayer, MuxRect, MuxSplitSide } from "./mux-types";

  type PaneDrop = {
    paneId: string;
    direction: MuxDirection;
    side: MuxSplitSide;
    frame: { left: number; top: number; width: number; height: number };
    style: string;
  };

  const DROP_EDGES: Record<string, { direction: MuxDirection; side: MuxSplitSide }> = {
    left: { direction: "row", side: "before" },
    right: { direction: "row", side: "after" },
    top: { direction: "column", side: "before" },
    bottom: { direction: "column", side: "after" },
  };

  let {
    context,
    provider,
    sessionId,
    windowId,
    available = true,
    header,
  }: {
    context: MuxRenderContext | null;
    provider: string;
    sessionId: string;
    windowId: string;
    /** The host reports a mux client for this provider. */
    available?: boolean;
    header?: import("svelte").Snippet;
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
  let body = $state<HTMLElement | null>(null);
  /** Bounds shown while a floating layer is dragged, before the provider confirms. */
  let dragBounds = $state<Record<string, MuxRect>>({});

  // Provider bounds are fractions of the window (LPT-028).
  function layerStyle(layer: MuxLayer) {
    return fractionStyle(dragBounds[layer.layerId] ?? layer.bounds ?? FULL_WINDOW_RECT);
  }

  /** The pane being moved by its title chip, and where it would land. */
  let moving = $state<string | null>(null);
  let drop = $state<PaneDrop | null>(null);

  function dropAt(x: number, y: number, sourceId: string): PaneDrop | null {
    if (!body) return null;
    const doc = body.ownerDocument;
    for (const element of doc.elementsFromPoint(x, y)) {
      const target = element.closest<HTMLElement>("[data-pane-id]");
      if (!target || !body.contains(target)) continue;
      const paneId = target.dataset.paneId!;
      if (paneId === sourceId) continue;
      const rect = target.getBoundingClientRect();
      // Same edge zones and overlay as Lapis workspace tab drops.
      const geometry = resolveWorkspaceDropOverlay(x, y, rect);
      const edge = DROP_EDGES[geometry.position];
      if (!edge) return null;
      const box = body.getBoundingClientRect();
      return {
        paneId,
        ...edge,
        frame: {
          left: rect.left - box.left,
          top: rect.top - box.top,
          width: rect.width,
          height: rect.height,
        },
        style: geometry.style,
      };
    }
    return null;
  }

  function startPaneMove(event: PointerEvent) {
    const target = event.target as Element | null;
    const handle = target?.closest<HTMLElement>("[data-mux-move-handle]");
    const source = handle?.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId;
    const client = context?.store.client;
    if (!handle || !source || !client || !view || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers have no capture target; listeners still apply.
    }
    const sessionId = view.sessionId;
    moving = source;
    const move = (moveEvent: PointerEvent) => {
      drop = dropAt(moveEvent.clientX, moveEvent.clientY, source);
    };
    const end = (endEvent: PointerEvent) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      const landing = endEvent.type === "pointerup" ? drop : null;
      moving = null;
      drop = null;
      if (!landing) return;
      void context!.store.command(sessionId, (mux) =>
        mux.movePane({
          sessionId,
          paneId: source,
          targetPaneId: landing.paneId,
          direction: landing.direction,
          side: landing.side,
        }),
      );
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function startLayerDrag(event: PointerEvent, layer: MuxLayer) {
    const target = event.target as Element | null;
    const client = context?.store.client;
    if (!client || !body || !view || event.button !== 0) return;
    if (!target?.closest("[data-mux-drag-handle]") || target.closest("button")) return;
    if (target.closest("[data-mux-move-handle]")) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers have no capture target; listeners still apply.
    }
    const box = body.getBoundingClientRect();
    const origin = layer.bounds ?? FULL_WINDOW_RECT;
    const start = { x: event.clientX, y: event.clientY };
    const sessionId = view.sessionId;
    let latest = origin;
    const move = (moveEvent: PointerEvent) => {
      latest = moveBounds(
        origin,
        (moveEvent.clientX - start.x) / box.width,
        (moveEvent.clientY - start.y) / box.height,
      );
      dragBounds = { ...dragBounds, [layer.layerId]: latest };
    };
    const end = async () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      if (latest !== origin) {
        await context!.store.command(sessionId, (mux) =>
          mux.moveLayer({ sessionId, layerId: layer.layerId, bounds: latest }),
        );
      }
      const { [layer.layerId]: _done, ...rest } = dragBounds;
      dragBounds = rest;
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function restoreLayer(layer: MuxLayer) {
    if (!view) return;
    const sessionId = view.sessionId;
    void context!.store.command(sessionId, (mux) =>
      mux.minimizeLayer({ sessionId, layerId: layer.layerId, minimized: false }),
    );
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
    {#if header}
      {@render header()}
    {:else}
      <MuxWindowHeader context={context!} {view} {windowId} />
    {/if}
    <!-- Pane moves start only from a pane's title chip. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class={["mux-window-body", { "mux-window-body--moving": moving }]}
      data-testid="mux-window-body"
      bind:this={body}
      onpointerdowncapture={startPaneMove}
    >
      {#if zoomedPaneId}
        <div class="mux-window-zoom" data-testid="mux-window-zoom">
          <MuxPaneView
            context={context!}
            sessionId={view.sessionId}
            paneId={zoomedPaneId}
            pane={view.panes[zoomedPaneId]}
            focused={muxWindow.focusedPaneId === zoomedPaneId}
            zoomed={true}
          />
        </div>
      {:else}
        <div class="mux-window-base">
          <MuxSplit context={context!} {view} window={muxWindow} node={base.root} />
        </div>
        {#each floating as layer (layer.layerId)}
          <!-- Dragging starts only from a pane header marked as a drag handle. -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="mux-window-floating"
            data-testid="mux-floating-layer"
            data-layer-id={layer.layerId}
            style:left={layerStyle(layer).left}
            style:top={layerStyle(layer).top}
            style:width={layerStyle(layer).width}
            style:height={layerStyle(layer).height}
            onpointerdown={(event) => startLayerDrag(event, layer)}
          >
            <MuxSplit context={context!} {view} window={muxWindow} node={layer.root} floating={true} />
          </div>
        {/each}
      {/if}
      {#if drop}
        <div
          class="mux-window-drop"
          data-testid="mux-drop-target"
          data-target-pane={drop.paneId}
          data-direction={drop.direction}
          data-side={drop.side}
          style:left={`${drop.frame.left}px`}
          style:top={`${drop.frame.top}px`}
          style:width={`${drop.frame.width}px`}
          style:height={`${drop.frame.height}px`}
        >
          <div class="workspace-drop-overlay ui-workspace-drop-overlay" style={drop.style}></div>
        </div>
      {/if}
    </div>
    {#if minimized.length > 0}
      <ul class="mux-window-minimized" aria-label="Minimized layers" data-testid="mux-minimized">
        {#each minimized as layer (layer.layerId)}
          <li class="mux-window-chip" data-testid="mux-minimized-chip" data-layer-id={layer.layerId}>
            <button
              type="button"
              class="mux-window-chip-button"
              aria-label={`Restore ${layerLabel(layer)}`}
              onclick={() => restoreLayer(layer)}
            >
              <WorkspaceIcon name="terminal" />
              {layerLabel(layer)}
            </button>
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
    --mux-window-gap: 7px;
    --mux-window-radius: 12px;
    --mux-window-border: color-mix(in srgb, var(--ui-workspace-border, currentColor) 80%, transparent);
    color: var(--ui-workspace-view-foreground);
    background: var(--ui-workspace-view-background);
  }

  /* Rex-style chrome: the window is one rounded card on the muted surface. */
  .mux-window-body {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: var(--mux-window-body-padding, 0 var(--mux-window-gap) var(--mux-window-gap));
    background: var(--ui-workspace-muted, var(--muted, transparent));
  }

  .mux-window-base,
  .mux-window-zoom {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    /* Docked panes are separate rounded cards separated by the window gap
       (LPT-033); only floating layers keep a flat, single-frame structure. */
    overflow: visible;
    /* Contain divider and pane stacking so floating layers stay on top. */
    isolation: isolate;
  }

  .mux-window-floating {
    position: absolute;
    z-index: 1;
    display: flex;
    box-sizing: border-box;
    overflow: hidden;
    border: 1px solid var(--mux-window-border);
    border-radius: var(--mux-window-radius);
    box-shadow:
      0 18px 40px rgb(0 0 0 / 0.16),
      0 4px 10px rgb(0 0 0 / 0.08);
    background: var(--ui-workspace-view-background);
  }

  .mux-window-drop {
    position: absolute;
    z-index: 2;
    display: flex;
    pointer-events: none;
  }

  .mux-window-body--moving {
    cursor: grabbing;
    user-select: none;
  }

  .mux-window-minimized {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0;
    padding: 0 var(--mux-window-gap) var(--mux-window-gap);
    list-style: none;
    background: var(--ui-workspace-muted, var(--muted, transparent));
  }

  .mux-window-chip {
    display: flex;
    padding: 0;
    border-radius: 999px;
    font-size: 0.75rem;
    border: 1px solid var(--mux-window-border);
    background: var(--ui-workspace-view-background);
  }

  .mux-window-chip-button {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.25rem 0.625rem;
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    --ui-workspace-icon-size: 0.875rem;
  }

  .mux-window-chip-button:hover {
    background: var(--ui-workspace-muted, transparent);
  }

  .mux-window-chip-button:focus-visible {
    outline: 2px solid var(--ui-workspace-focus-ring, var(--ring, currentColor));
    outline-offset: -2px;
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
