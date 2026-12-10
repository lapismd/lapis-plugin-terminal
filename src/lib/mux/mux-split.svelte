<script lang="ts">
  import MuxPaneView from "./mux-pane.svelte";
  import MuxSplit from "./mux-split.svelte";
  import { clampRatio, ratioFromPointer, splitFlex } from "./mux-layout";
  import type { MuxRenderContext } from "./mux-render-context";
  import type { MuxNode, MuxSessionView, MuxSplitNode, MuxWindow } from "./mux-types";

  const KEYBOARD_STEP = 0.05;

  let {
    context,
    view,
    window,
    node,
    readOnly = false,
    floating = false,
  }: {
    context: MuxRenderContext;
    view: MuxSessionView;
    window: MuxWindow;
    node: MuxNode;
    readOnly?: boolean;
    floating?: boolean;
  } = $props();

  let container = $state<HTMLElement | null>(null);
  let dragging = $state(false);
  let ratio = $derived(
    node.type === "split" ? context.store.ratioFor(view.sessionId, node) : 0.5,
  );
  let flex = $derived(splitFlex(ratio));

  function startDrag(event: PointerEvent, split: MuxSplitNode) {
    if (readOnly || !container) return;
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture?.(event.pointerId);
    dragging = true;
    let latest = ratio;
    const box = container.getBoundingClientRect();
    const move = (moveEvent: PointerEvent) => {
      latest = ratioFromPointer(split.direction, box, {
        x: moveEvent.clientX,
        y: moveEvent.clientY,
      });
      context.store.previewRatio(view.sessionId, split, latest);
    };
    const end = () => {
      dragging = false;
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      void context.store.commitRatio(view.sessionId, split, latest);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  }

  function onKey(event: KeyboardEvent, split: MuxSplitNode) {
    if (readOnly) return;
    const back = split.direction === "row" ? "ArrowLeft" : "ArrowUp";
    const forward = split.direction === "row" ? "ArrowRight" : "ArrowDown";
    let next: number | null = null;
    if (event.key === back) next = ratio - KEYBOARD_STEP;
    if (event.key === forward) next = ratio + KEYBOARD_STEP;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = 1;
    if (next === null) return;
    event.preventDefault();
    void context.store.commitRatio(view.sessionId, split, clampRatio(next));
  }
</script>

{#if node.type === "pane"}
  <MuxPaneView
    {context}
    sessionId={view.sessionId}
    paneId={node.paneId}
    pane={view.panes[node.paneId]}
    focused={window.focusedPaneId === node.paneId}
    {readOnly}
    {floating}
  />
{:else}
  <div
    bind:this={container}
    class={[
      "mux-split",
      `mux-split--${node.direction}`,
      { "mux-split--dragging": dragging, "mux-split--flat": floating },
    ]}
    data-testid="mux-split"
    data-split-id={node.splitId}
    data-direction={node.direction}
  >
    <div class="mux-split-child" style:flex-basis={flex.before}>
      <MuxSplit {context} {view} {window} node={node.before} {readOnly} {floating} />
    </div>
    <!-- A focusable separator with aria-valuenow is the WAI-ARIA window
         splitter pattern; Svelte classes every separator as static. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="mux-split-divider"
      role="separator"
      tabindex={readOnly ? -1 : 0}
      aria-label="Resize split"
      aria-orientation={node.direction === "row" ? "vertical" : "horizontal"}
      aria-valuemin={5}
      aria-valuemax={95}
      aria-valuenow={Math.round(ratio * 100)}
      data-testid="mux-split-divider"
      data-resize-handle-active={dragging ? "" : undefined}
      onpointerdown={(event) => startDrag(event, node as MuxSplitNode)}
      onkeydown={(event) => onKey(event, node as MuxSplitNode)}
    ></div>
    <div class="mux-split-child" style:flex-basis={flex.after}>
      <MuxSplit {context} {view} {window} node={node.after} {readOnly} {floating} />
    </div>
  </div>
{/if}

<style>
  .mux-split {
    display: flex;
    flex: 1;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }

  .mux-split--row {
    flex-direction: row;
  }

  .mux-split--column {
    flex-direction: column;
  }

  .mux-split-child {
    display: flex;
    flex-grow: 0;
    flex-shrink: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  /* Mirrors the Lapis workspace split handle (design-core WorkspaceSplit):
     a 1px handle whose ::before draws the line from the workspace resize
     tokens and whose ::after widens the pointer target. */
  .mux-split-divider {
    position: relative;
    z-index: 3;
    flex: 0 0 auto;
    background: transparent;
    outline: none;
    touch-action: none;
  }

  /* Docked splits leave a gap between rounded pane cards; the line only
     appears while the divider is hovered or dragged. */
  .mux-split--row > .mux-split-divider {
    width: var(--mux-window-gap, 7px);
    cursor: col-resize;
  }

  .mux-split--column > .mux-split-divider {
    height: var(--mux-window-gap, 7px);
    cursor: row-resize;
  }

  .mux-split:not(.mux-split--flat) > .mux-split-divider::before {
    background: transparent;
  }

  /* Floating layers keep flat panes joined by a 1px line. */
  .mux-split--flat.mux-split--row > .mux-split-divider {
    width: 1px;
  }

  .mux-split--flat.mux-split--column > .mux-split-divider {
    height: 1px;
  }

  .mux-split-divider::after {
    position: absolute;
    content: "";
  }

  .mux-split-divider::before {
    position: absolute;
    z-index: 1;
    background: var(--ui-workspace-border, var(--border, currentColor));
    content: "";
    transition:
      width 150ms ease,
      height 150ms ease,
      background-color 150ms ease;
  }

  /* Lapis uses ±0.125rem; panes here are full terminals, so grab wider. */
  .mux-split--row > .mux-split-divider::after {
    inset: 0 -0.25rem;
  }

  .mux-split--row > .mux-split-divider::before {
    top: 0;
    bottom: 0;
    left: 50%;
    width: var(--ui-workspace-resize-handle-size, 1px);
    transform: translateX(-50%);
  }

  .mux-split--column > .mux-split-divider::after {
    inset: -0.25rem 0;
  }

  .mux-split--column > .mux-split-divider::before {
    top: 50%;
    right: 0;
    left: 0;
    height: var(--ui-workspace-resize-handle-size, 1px);
    transform: translateY(-50%);
  }

  .mux-split--row > .mux-split-divider:hover::before,
  .mux-split--row > .mux-split-divider:focus-visible::before,
  .mux-split--row > .mux-split-divider[data-resize-handle-active]::before {
    width: var(--ui-workspace-resize-handle-active-size, 2px);
    background: var(--ui-workspace-accent, var(--primary, currentColor));
  }

  .mux-split--column > .mux-split-divider:hover::before,
  .mux-split--column > .mux-split-divider:focus-visible::before,
  .mux-split--column > .mux-split-divider[data-resize-handle-active]::before {
    height: var(--ui-workspace-resize-handle-active-size, 2px);
    background: var(--ui-workspace-accent, var(--primary, currentColor));
  }

  /* Keep the resize cursor while dragging across the panes. */
  .mux-split--row.mux-split--dragging {
    cursor: col-resize;
  }

  .mux-split--column.mux-split--dragging {
    cursor: row-resize;
  }

  .mux-split--dragging {
    user-select: none;
  }
</style>
