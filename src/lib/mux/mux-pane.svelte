<script lang="ts">
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { containsPane, findWindowOfPane, windowPaneIds } from "./mux-layout";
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
  function paneWindow() {
    const view = context.store.view(sessionId);
    return view ? findWindowOfPane(view, paneId) : null;
  }
  let lastPane = $derived.by(() => {
    const window = paneWindow();
    return window ? windowPaneIds(window).length <= 1 : false;
  });
  let root = $state<HTMLElement | null>(null);
  let floatingLayerId = $derived.by(() => {
    if (!floating) return null;
    const layer = paneWindow()?.layers.find(
      (entry) => entry.floating && containsPane(entry.root, paneId),
    );
    return layer?.layerId ?? null;
  });
  let canMove = $derived.by(() => {
    if (readOnly || zoomed) return false;
    const window = paneWindow();
    return window ? windowPaneIds(window).length > 1 : false;
  });
  let canMinimize = $derived(Boolean(floatingLayerId));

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
  /** The grid another client imposes; the renderer holds it (LPT-027). */
  let imposed = $derived(
    foreign && pane?.size ? { cols: pane.size.cols, rows: pane.size.rows } : null,
  );

  $effect(() => {
    void imposed?.cols;
    void imposed?.rows;
    void pane?.ownership;
    untrack(() => resendSize?.());
  });

  /** Scale an imposed grid down until it fits the pane, like the Rex app. */
  function fitImposed(frame: HTMLElement) {
    const surface = () => frame.querySelector<HTMLElement>(".mux-pane-surface");
    const apply = () => {
      const target = surface();
      if (!target) return;
      if (!foreign) {
        if (target.style.getPropertyValue("--mux-scale")) target.style.removeProperty("--mux-scale");
        return;
      }
      const width = target.scrollWidth;
      const height = target.scrollHeight;
      if (!width || !height) return;
      const scale = String(Math.min(1, frame.clientWidth / width, frame.clientHeight / height));
      if (target.style.getPropertyValue("--mux-scale") !== scale) {
        target.style.setProperty("--mux-scale", scale);
      }
    };
    const observer = new ResizeObserver(apply);
    observer.observe(frame);
    const watch = new MutationObserver(() => {
      const target = surface();
      if (target) observer.observe(target);
      apply();
    });
    watch.observe(frame, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "width", "height"] });
    const target = surface();
    if (target) observer.observe(target);
    apply();
    return () => {
      observer.disconnect();
      watch.disconnect();
    };
  }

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

  function toggleFloat() {
    act((client) => client.floatPane({ sessionId, paneId, floating: !floating }));
  }

  function minimize() {
    const layerId = floatingLayerId;
    if (!layerId) return;
    act((client) => client.minimizeLayer({ sessionId, layerId, minimized: true }));
  }

  async function close() {
    const label = lastPane ? "Close window" : "Close pane";
    const confirmed = context.confirm
      ? await context.confirm({
          document: root?.ownerDocument ?? document,
          title: `${label}?`,
          description: lastPane
            ? `${title} is the last pane, so its window and process end.`
            : `The process in ${title} ends.`,
          confirmLabel: label,
        })
      : true;
    if (!confirmed) return;
    const window = paneWindow();
    act((client) =>
      lastPane && window
        ? client.closeWindow({ sessionId, windowId: window.windowId })
        : client.closePane({ sessionId, paneId }),
    );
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
      fixedSize: () => (readOnly ? null : imposed),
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
      onResizeControl: (sync) => {
        resendSize = sync;
      },
    });
  }
</script>

<div
  bind:this={root}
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
    data-mux-drag-handle={floating ? "" : undefined}
  >
    <span
      class={["mux-pane-grip", { "mux-pane-grip--movable": canMove }]}
      data-testid="mux-pane-grip"
      data-mux-move-handle={canMove ? "" : undefined}
      title={canMove ? "Drag to move pane" : undefined}
    >
      <span class="mux-pane-grip-icon mux-pane-grip-icon--idle"><WorkspaceIcon name="terminal" /></span>
      {#if canMove}
        <span class="mux-pane-grip-icon mux-pane-grip-icon--move"><WorkspaceIcon name="move" /></span>
      {/if}
      <span class="mux-pane-title" data-testid="mux-pane-title">{title}</span>
    </span>
    {#if !readOnly}
      <div class="mux-pane-actions" role="toolbar" aria-label={`${title} actions`}>
        {#if !zoomed}
          {@render action("Split right", "columns-2", () => split("row"))}
          {@render action("Split down", "rows-2", () => split("column"))}
          {@render action(floating ? "Dock pane" : "Float pane", "copy", toggleFloat, floating)}
        {/if}
        {@render action(
          zoomed ? "Restore pane" : "Zoom pane",
          zoomed ? "minimize-2" : "maximize-2",
          toggleZoom,
          zoomed,
        )}
        {#if canMinimize && !zoomed}
          {@render action("Minimize pane", "minus", minimize)}
        {/if}
        {@render action(lastPane ? "Close window" : "Close pane", "x", () => void close())}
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
    <div class="mux-pane-frame" {@attach fitImposed}>
      {#key streamKey}
        <div
          class="mux-pane-surface terminal-surface"
          data-testid="mux-pane-surface"
          data-cols={imposed?.cols}
          data-rows={imposed?.rows}
          {@attach attachStream}
        ></div>
      {/key}
    </div>
  {/if}
</div>

{#snippet action(label: string, icon: string, run: () => void, pressed?: boolean)}
  <button
    type="button"
    class={["mux-pane-action", { "mux-pane-action--pressed": pressed }]}
    aria-label={label}
    aria-pressed={pressed}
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
    background: var(--ui-workspace-view-background);
    color: var(--ui-workspace-view-foreground);
  }

  /* Like Rex, inactive panes recede behind one grey veil, edge to edge. */
  .mux-pane:not(.mux-pane--focused) .mux-pane-frame::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background: color-mix(in srgb, var(--ui-workspace-muted, #f4f4f5) 55%, transparent);
    backdrop-filter: grayscale(0.6) blur(0.5px);
  }

  /* Placeholder text stays readable (WCAG AA) while it recedes. */
  .mux-pane:not(.mux-pane--focused) .mux-pane-placeholder {
    opacity: 0.72;
  }

  .mux-pane-header {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    height: 2.25rem;
    padding: 0 0.375rem 0 0.875rem;
    font-size: 0.8125rem;
    color: var(--ui-workspace-muted-foreground, currentColor);
    user-select: none;
    --ui-workspace-icon-size: 1rem;
  }

  .mux-pane--focused .mux-pane-header {
    color: var(--ui-workspace-view-foreground);
  }

  .mux-pane-header[data-mux-drag-handle] {
    cursor: grab;
  }

  /* Title chip; on a movable pane it is the drag handle (LPT-031). */
  .mux-pane-grip {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    max-width: 100%;
    margin-left: -0.375rem;
    margin-right: auto;
    padding: 0.1875rem 0.5rem 0.1875rem 0.375rem;
    border-radius: 999px;
    transition: background-color 120ms ease;
  }

  .mux-pane-grip-icon {
    display: inline-flex;
  }

  .mux-pane-grip-icon--move {
    display: none;
  }

  .mux-pane-grip--movable {
    cursor: grab;
  }

  .mux-pane-grip--movable:hover {
    background: var(--ui-workspace-muted, rgb(0 0 0 / 0.05));
  }

  .mux-pane-grip--movable:hover .mux-pane-grip-icon--idle {
    display: none;
  }

  .mux-pane-grip--movable:hover .mux-pane-grip-icon--move {
    display: inline-flex;
  }

  :global(.mux-window-body--moving) .mux-pane-grip--movable {
    cursor: grabbing;
  }

  .mux-pane-title {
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

  .mux-pane-actions:has(.mux-pane-action--pressed),
  .mux-pane--focused .mux-pane-actions,
  .mux-pane-header:hover .mux-pane-actions,
  .mux-pane-actions:focus-within {
    opacity: 1;
  }

  .mux-pane-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .mux-pane-action:hover {
    background: var(--ui-workspace-panel-action-hover-background, var(--ui-workspace-muted, transparent));
    color: var(--ui-workspace-panel-action-hover-foreground, inherit);
  }

  /* Active zoom or float state: accented, like the Rex app. */
  .mux-pane-action--pressed,
  .mux-pane-action--pressed:hover {
    background: color-mix(in srgb, var(--ui-workspace-accent, var(--primary, #2563eb)) 12%, transparent);
    color: var(--ui-workspace-accent, var(--primary, #2563eb));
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
    position: relative;
    align-items: flex-start;
    justify-content: flex-start;
    overflow: hidden;
    /* The terminal background fills the whole pane, including fit remainders
       and the area around an imposed grid. */
    background: var(--ui-workspace-view-background);
    /* A small inset keeps text off the card edge, like the Terminal panel. */
    padding-left: var(--terminal-surface-inset, 0.5rem);
  }

  .mux-pane-surface {
    position: relative;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    caret-color: transparent;
  }

  /* An imposed grid keeps its own size and scales down to fit the pane. */
  .mux-pane--foreign .mux-pane-surface {
    flex: none;
    width: max-content;
    height: max-content;
    transform: scale(var(--mux-scale, 1));
    transform-origin: top left;
    background: var(--ui-workspace-view-background);
  }

  .mux-pane--foreign :global(.mux-pane-surface canvas) {
    display: block;
    height: auto;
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
