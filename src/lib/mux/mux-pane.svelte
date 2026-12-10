<script lang="ts">
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { untrack } from "svelte";
  import { attachMuxPaneStream } from "./mux-pane-stream";
  import type { MuxRenderContext } from "./mux-render-context";
  import type { MuxPane } from "./mux-types";

  let {
    context,
    sessionId,
    paneId,
    pane,
    focused = false,
    readOnly = false,
    zoomed = false,
    floating = false,
  }: {
    context: MuxRenderContext;
    sessionId: string;
    paneId: string;
    pane: MuxPane | undefined;
    focused?: boolean;
    readOnly?: boolean;
    /** The pane fills its window through `zoomedPaneId`. */
    zoomed?: boolean;
    /** The pane sits in a floating layer; its header drags the layer. */
    floating?: boolean;
  } = $props();

  let title = $derived(pane?.label || "Terminal pane");
  let canFloat = $derived(!floating && !zoomed && Boolean(context.store.client.floatPane));

  let error = $state<string | null>(null);
  // Renderer mounting moves focus programmatically; only later focus counts.
  let ready = false;
  let foreign = $derived(pane?.ownership === "other");
  let placeholder = $derived.by(() => {
    if (!pane) return { icon: "loader", title: "Pane unavailable", text: "Waiting for the next layout." };
    if (pane.remote) {
      return {
        icon: "globe",
        title: "Remote pane",
        text: `${pane.label} runs on another host and cannot be shown here.`,
      };
    }
    if (pane.kind !== "terminal" || !pane.streamId) {
      return {
        icon: "box",
        title: "Unsupported pane",
        text: `${pane.label} is not a terminal this client can display.`,
      };
    }
    return null;
  });
  // Ownership changes keep the renderer; only a new stream remounts it.
  let streamKey = $derived(`${pane?.streamId ?? ""}:${readOnly}`);
  let resendSize: (() => void) | null = null;

  $effect(() => {
    if (pane?.ownership === "self") untrack(() => resendSize?.());
  });

  function focusPane(event: Event) {
    if (readOnly || !pane) return;
    if (event.type === "focusin" && !ready) return;
    if (!focused) {
      void context.store.command(sessionId, (client) => client.focusPane({ sessionId, paneId }));
    }
    if (pane.ownership !== "self" && context.claimMode() === "focus") takeControl();
  }

  function act(run: Parameters<MuxRenderContext["store"]["command"]>[1]) {
    void context.store.command(sessionId, run);
  }

  function split(direction: "row" | "column") {
    act((client) => client.split({ sessionId, anchorPaneId: paneId, direction, side: "after" }));
  }

  function float() {
    act((client) => client.floatPane!({ sessionId, paneId }));
  }

  function toggleZoom() {
    act((client) => client.zoomPane({ sessionId, paneId, zoomed: !zoomed }));
  }

  function takeControl() {
    void context.store.command(sessionId, (client) =>
      client.claimPane({ sessionId, paneId, mode: "take" }),
    );
  }

  // Remount only through {#key streamKey}; a new revision alone must not
  // rebuild the renderer.
  function attachStream(element: HTMLElement) {
    return untrack(() => bindStream(element));
  }

  function bindStream(element: HTMLElement) {
    const current = pane;
    if (!current?.streamId) return;
    error = null;
    ready = false;
    resendSize = null;
    const client = context.store.client;
    return attachMuxPaneStream(element, {
      sessions: context.sessions,
      createRenderer: context.createRenderer,
      streamId: current.streamId,
      open: client.openStream
        ? () => client.openStream!({ sessionId, paneId })
        : undefined,
      canResize: () => !readOnly && pane?.ownership !== "other",
      focus: focused && !readOnly,
      readOnly,
      onGone: () => {
        void context.store.resync(sessionId);
      },
      onError: (message) => {
        error = message;
      },
      onReady: () => {
        ready = true;
      },
      onResizeControl: (resend) => {
        resendSize = resend;
      },
    });
  }
</script>

<div
  class={["mux-pane", { "mux-pane--focused": focused, "mux-pane--foreign": foreign }]}
  role="group"
  aria-label={pane?.label ?? "Terminal pane"}
  data-testid="mux-pane"
  data-pane-id={paneId}
  data-ownership={pane?.ownership ?? "none"}
  data-focused={focused}
  onpointerdowncapture={focusPane}
  onfocusin={focusPane}
>
  <header
    class="mux-pane-header"
    data-testid="mux-pane-header"
    data-mux-drag-handle={floating && context.store.client.moveLayer ? "" : undefined}
  >
    <WorkspaceIcon name="square-terminal" />
    <span class="mux-pane-title" data-testid="mux-pane-title">{title}</span>
    {#if !readOnly}
      <div class="mux-pane-actions" role="toolbar" aria-label={`${title} actions`}>
        {@render action("Split right", "columns-2", () => split("row"))}
        {@render action("Split down", "rows-2", () => split("column"))}
        {#if canFloat}
          {@render action("Float pane", "picture-in-picture-2", float)}
        {/if}
        {#if !floating}
          {@render action(
            zoomed ? "Restore pane" : "Zoom pane",
            zoomed ? "minimize-2" : "maximize-2",
            toggleZoom,
          )}
        {/if}
      </div>
    {/if}
  </header>
  {#if placeholder}
    <div class="mux-pane-placeholder" data-testid="mux-pane-placeholder">
      <WorkspaceIcon name={placeholder.icon} />
      <p class="mux-pane-placeholder-title">{placeholder.title}</p>
      <p class="mux-pane-placeholder-text">{placeholder.text}</p>
    </div>
  {:else if error}
    <div class="mux-pane-placeholder" data-testid="mux-pane-error">
      <WorkspaceIcon name="circle-alert" />
      <p class="mux-pane-placeholder-title">Unable to show pane</p>
      <p class="mux-pane-placeholder-text">{error}</p>
    </div>
  {:else}
    {#if foreign}
      <div class="mux-pane-claim" data-testid="mux-pane-claim">
        <span>Another client controls this pane's size.</span>
        <button type="button" class="mux-pane-claim-button" onclick={takeControl}>
          Take control
        </button>
      </div>
    {/if}
    <div class="mux-pane-frame">
      {#key streamKey}
        <div
          class="mux-pane-surface terminal-surface"
          data-testid="mux-pane-surface"
          style:--mux-cols={foreign && pane?.size ? pane.size.cols : null}
          style:--mux-rows={foreign && pane?.size ? pane.size.rows : null}
          {@attach attachStream}
        ></div>
      {/key}
    </div>
  {/if}
</div>

{#snippet action(label: string, icon: string, run: () => void)}
  <button
    type="button"
    class="mux-pane-action"
    aria-label={label}
    title={label}
    data-testid="mux-pane-action"
    data-action={label}
    onclick={run}
  >
    <WorkspaceIcon name={icon} />
  </button>
{/snippet}

<style>
  .mux-pane {
    position: relative;
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    overflow: hidden;
    border-radius: var(--mux-pane-radius, 10px);
    background: color-mix(in srgb, var(--ui-workspace-view-background) 60%, transparent);
    color: var(--ui-workspace-view-foreground);
  }

  /* Hairline drawn above the renderer canvas so it follows the radius. */
  .mux-pane::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--ui-workspace-border, var(--border, currentColor)) 55%, transparent);
  }

  .mux-pane--focused {
    background: var(--ui-workspace-view-background);
  }

  .mux-pane--focused::after {
    box-shadow: inset 0 0 0 1px var(--ui-workspace-border-strong, var(--ui-workspace-border, currentColor));
  }

  .mux-pane-header {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    height: 1.75rem;
    padding: 0 0.25rem 0 0.625rem;
    font-size: 0.75rem;
    color: var(--ui-workspace-muted-foreground, currentColor);
    user-select: none;
    --ui-workspace-icon-size: 0.875rem;
  }

  .mux-pane--focused .mux-pane-header {
    color: var(--ui-workspace-view-foreground);
  }

  .mux-pane-header[data-mux-drag-handle] {
    cursor: grab;
  }

  .mux-pane-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 500;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* Controls belong to the active pane; others reveal them on hover or
     keyboard focus so they stay reachable. */
  .mux-pane-actions {
    display: flex;
    gap: 0.125rem;
    opacity: 0;
    transition: opacity 120ms ease;
  }

  .mux-pane--focused .mux-pane-actions,
  .mux-pane-header:hover .mux-pane-actions,
  .mux-pane-actions:focus-within {
    opacity: 1;
  }

  .mux-pane-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.375rem;
    height: 1.375rem;
    padding: 0;
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .mux-pane-action:hover {
    background: var(--ui-workspace-panel-action-hover-background, var(--ui-workspace-muted, transparent));
    color: var(--ui-workspace-panel-action-hover-foreground, inherit);
  }

  .mux-pane-action:focus-visible {
    outline: 2px solid var(--ui-workspace-focus-ring, var(--ring, currentColor));
    outline-offset: -2px;
  }

  .mux-pane-frame {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    align-items: flex-start;
    justify-content: flex-start;
    padding: 0 0.5rem 0.375rem;
  }

  .mux-pane--foreign .mux-pane-frame {
    align-items: center;
    justify-content: center;
    background: var(--ui-workspace-muted, var(--muted, transparent));
  }

  .mux-pane-surface {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    caret-color: transparent;
    font: 13px/1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .mux-pane--foreign .mux-pane-surface {
    width: min(100%, calc(var(--mux-cols, 80) * 1ch));
    height: min(100%, calc(var(--mux-rows, 24) * 1lh));
    background: var(--ui-workspace-view-background);
  }

  .mux-pane-claim {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
    border-bottom: 1px solid var(--ui-workspace-border, var(--border, currentColor));
  }

  .mux-pane-claim-button {
    font: inherit;
    padding: 0.125rem 0.5rem;
    border-radius: 0.25rem;
    border: 1px solid var(--ui-workspace-border, var(--border, currentColor));
    background: var(--ui-workspace-view-background);
    color: inherit;
    cursor: pointer;
  }

  .mux-pane-placeholder {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    padding: 1rem;
    text-align: center;
  }

  .mux-pane-placeholder-title {
    margin: 0;
    font-weight: 600;
  }

  .mux-pane-placeholder-text {
    margin: 0;
    font-size: 0.875rem;
  }

  :global(.mux-pane-surface canvas) {
    height: 100%;
  }

  :global(.mux-pane-surface textarea),
  :global(.mux-pane-surface [contenteditable="true"]) {
    caret-color: transparent;
  }
</style>
