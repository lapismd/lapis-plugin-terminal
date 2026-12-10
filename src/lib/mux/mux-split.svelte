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
    class={["mux-split", `mux-split--${node.direction}`, { "mux-split--dragging": dragging }]}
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

  /* A 7px grab strip that overlaps its neighbours by 3px each side, so the
     layout gap is a 1px hairline drawn in its centre. */
  .mux-split-divider {
    --mux-divider-line: var(--ui-workspace-border, var(--border, currentColor));
    position: relative;
    z-index: 1;
    flex: 0 0 7px;
    touch-action: none;
  }

  .mux-split--row > .mux-split-divider {
    margin: 0 -3px;
    cursor: col-resize;
    background: linear-gradient(to right, transparent 3px, var(--mux-divider-line) 3px 4px, transparent 4px);
  }

  .mux-split--column > .mux-split-divider {
    margin: -3px 0;
    cursor: row-resize;
    background: linear-gradient(to bottom, transparent 3px, var(--mux-divider-line) 3px 4px, transparent 4px);
  }

  .mux-split-divider:hover,
  .mux-split--dragging > .mux-split-divider {
    --mux-divider-line: var(--ui-workspace-focus-ring, var(--ring, currentColor));
  }

  /* Keep the resize cursor while dragging across the panes. */
  .mux-split--row.mux-split--dragging {
    cursor: col-resize;
  }

  .mux-split--column.mux-split--dragging {
    cursor: row-resize;
  }

  .mux-split-divider:focus-visible {
    outline: 2px solid var(--ui-workspace-focus-ring, var(--ring, currentColor));
    outline-offset: 0;
  }

  .mux-split--dragging {
    user-select: none;
  }
</style>
