<script lang="ts">
  import * as Tooltip from "@lapismd/design-core/shadcn/tooltip";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { canFloatPane, containsPane, findWindowOfPane, windowPaneIds } from "./mux-layout";
  import PaneCloseButton from "./pane-close-button.svelte";
  import { untrack } from "svelte";
  import { attachMuxPaneStream } from "./mux-pane-stream";
  import { resolveMuxApp } from "./app-registry";
  import MuxAppIcon from "./mux-app-icon.svelte";
  import MuxActivityIndicator from "./mux-activity.svelte";
  import { terminalActivity } from "./program-activity";
  import type { MuxRenderContext } from "./mux-render-context";
  import type { MuxPane } from "./mux-types";
  import { isUserFocus, trackUserFocus } from "./user-focus";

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
  // Identity and activity come from provider metadata only; changes here
  // re-render the header, never the renderer (LPT-041).
  let program = $derived(context.store.program(sessionId, paneId));
  let app = $derived(resolveMuxApp(program));
  let activity = $derived(terminalActivity(program));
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
  let canFloat = $derived.by(() => {
    const window = paneWindow();
    return window ? canFloatPane(window, paneId) : false;
  });

  let error = $state<string | null>(null);
  // Renderer mounting moves focus programmatically; only later focus counts.
  let ready = false;
  let foreign = $derived(pane?.ownership === "other");
  let placeholder = $derived.by(() => {
    if (!pane) return { icon: "loader", title: "Pane unavailable", text: "Waiting for the next layout." };
    // A remote terminal with a stream renders like a local one (LPT-029).
    if (pane.kind === "terminal" && !pane.streamId && pane.remote) {
      return {
        icon: "globe",
        title: "Remote pane",
        text: `${pane.label} runs on another host that does not stream its output here.`,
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
  let setActive = $state<((active: boolean) => void) | null>(null);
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

  // A dimmed pane keeps an idle cursor even if it still holds keyboard
  // focus after the provider focused another pane (LPT-033).
  $effect(() => {
    const focusedNow = focused;
    setActive?.(focusedNow);
  });

  $effect(() => {
    if (root) trackUserFocus(root);
  });

  function focusPane(event: Event) {
    if (readOnly || !pane) return;
    if (event.type === "focusin") {
      // Only focus the user moved changes the provider's focused pane; a
      // renderer mounting in the background must not (LPT-027).
      const target = event.currentTarget as Element | null;
      if (!ready || !isUserFocus(target?.ownerDocument)) return;
    }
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
    // The only tiled pane cannot float; the tiled layer must not empty (LPT-031).
    if (!canFloat) return;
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
    if (confirmed) closeConfirmed();
  }

  function closeConfirmed() {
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
    setActive = null;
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
      onActiveControl: (set) => {
        setActive = set;
      },
    });
  }
</script>

<div
  bind:this={root}
  class={[
    "mux-pane",
    {
      "mux-pane--focused": focused,
      "mux-pane--foreign": foreign,
      "mux-pane--imposed": Boolean(imposed),
      "mux-pane--docked": !floating,
    },
  ]}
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
      <span class="mux-pane-grip-icon mux-pane-grip-icon--idle" title={app.name} data-app-id={app.appId}>
        <MuxAppIcon icon={app.icon} />
      </span>
      {#if canMove}
        <span class="mux-pane-grip-icon mux-pane-grip-icon--move"><WorkspaceIcon name="move" /></span>
      {/if}
      <span class="mux-pane-title" data-testid="mux-pane-title">{title}</span>
      <MuxActivityIndicator {activity} appName={app.name} stale={!context.store.client.available} />
      {#if pane?.remote && !placeholder}
        <span
          class="mux-pane-remote"
          role="img"
          aria-label="Runs on another host"
          title="Runs on another host"
          data-testid="mux-pane-remote"
        >
          <WorkspaceIcon name="globe" />
        </span>
      {/if}
    </span>
    {#if !readOnly}
      <div class="mux-pane-actions" role="toolbar" aria-label={`${title} actions`}>
        {#if !zoomed}
          {@render action("Split right", "columns-2", () => split("row"))}
          {@render action("Split down", "rows-2", () => split("column"))}
          {@render action(
            floating ? "Dock pane" : "Float pane",
            "copy",
            toggleFloat,
            floating,
            canFloat ? undefined : "The window's only tiled pane cannot float",
          )}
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
        {#if context.confirmPaneClose}
          {#key sessionId + "/" + paneId + "/" + lastPane}
            <PaneCloseButton confirm={context.confirmPaneClose()} {lastPane} onclose={closeConfirmed} />
          {/key}
        {:else}
          {@render action(lastPane ? "Close window" : "Close pane", "x", () => void close())}
        {/if}
      </div>
    {/if}
    {#if foreign && !placeholder && !error}
      <Tooltip.Provider delayDuration={200}>
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <button
                {...props}
                type="button"
                class="mux-pane-action mux-pane-claim"
                aria-label="Take control"
                data-testid="mux-pane-claim"
                onclick={takeControl}
              >
                <WorkspaceIcon name="mouse-pointer-click" />
              </button>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom">
            Take control — another client sets this pane's size
          </Tooltip.Content>
        </Tooltip.Root>
      </Tooltip.Provider>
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
    <div class="mux-pane-frame">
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

{#snippet action(
  label: string,
  icon: string,
  run: () => void,
  pressed?: boolean,
  disabledReason?: string,
)}
  <!-- aria-disabled keeps the button focusable so its reason stays reachable. -->
  <button
    type="button"
    class={[
      "mux-pane-action",
      { "mux-pane-action--pressed": pressed, "mux-pane-action--disabled": disabledReason },
    ]}
    aria-label={label}
    aria-pressed={pressed}
    aria-disabled={disabledReason ? "true" : undefined}
    title={disabledReason ?? label}
    data-testid="mux-pane-action"
    data-action={label}
    data-icon={icon}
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

  .mux-pane--docked {
    border: 1px solid var(--mux-window-border, var(--ui-workspace-border, transparent));
    border-radius: var(--mux-window-radius, 12px);
  }

  /* Like Rex, inactive panes (header included) recede behind one grey veil. */
  .mux-pane:not(.mux-pane--focused)::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 4;
    pointer-events: none;
    border-radius: inherit;
    background: color-mix(in srgb, var(--ui-workspace-muted, #f4f4f5) 28%, transparent);
    backdrop-filter: grayscale(0.35) blur(0.3px);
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
    padding-block: 0;
    padding-inline: calc(0.875rem + var(--mux-header-start-space, 0px)) calc(0.375rem + var(--mux-header-end-space, 0px));
    font-size: 0.8125rem;
    color: var(--ui-workspace-muted-foreground, currentColor);
    user-select: none;
    --ui-workspace-icon-size: 1rem;
  }

  .mux-pane--focused .mux-pane-header {
    color: var(--ui-workspace-view-foreground);
  }

  .mux-pane-remote {
    display: inline-flex;
    flex: 0 0 auto;
    --ui-workspace-icon-size: 0.875rem;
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
    font-weight: 400;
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
  .mux-pane:hover .mux-pane-actions,
  .mux-pane-actions:focus-within {
    opacity: 1;
  }

  :where(.mux-pane-header) :global(.mux-pane-action) {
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

  /* Lucide's x covers only the middle half of its grid, while the other
     header glyphs span three quarters; enlarge it to the same optical size
     and keep the stroke at the shared weight. */
  :where(.mux-pane-header) :global(.mux-pane-action[data-icon="x"]) {
    --ui-workspace-icon-size: 1.375rem;
  }

  :where(.mux-pane-header) :global(.mux-pane-action[data-icon="x"] svg) {
    /* Stroke is in viewBox units: 2 × 16/22 keeps the 16px icons' weight. */
    stroke-width: 1.4545;
  }

  :where(.mux-pane-header) :global(.mux-pane-action:hover) {
    background: var(--ui-workspace-panel-action-hover-background, var(--ui-workspace-muted, transparent));
    color: var(--ui-workspace-panel-action-hover-foreground, inherit);
  }

  /* Active zoom or float state: accented, like the Rex app. */
  .mux-pane-action--pressed,
  .mux-pane-action--pressed:hover {
    background: color-mix(in srgb, var(--ui-workspace-accent, var(--primary, #2563eb)) 12%, transparent);
    color: var(--ui-workspace-accent, var(--primary, #2563eb));
  }

  /* An unavailable action stays focusable for its reason, but reads inert. */
  .mux-pane-action--disabled,
  .mux-pane-action--disabled:hover {
    background: transparent;
    color: inherit;
    opacity: 0.4;
    cursor: not-allowed;
  }

  :where(.mux-pane-header) :global(.mux-pane-action:focus-visible) {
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
    /* Grayscale smoothing keeps canvas glyphs at native stroke weight. */
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    caret-color: transparent;
  }

  /* An imposed grid keeps its own size at the shared terminal font; the pane
     clips what does not fit, like the Rex app. Until the provider reports
     that grid, the surface fills the pane. */
  .mux-pane--imposed .mux-pane-surface {
    flex: none;
    width: max-content;
    height: max-content;
    background: var(--ui-workspace-view-background);
  }

  .mux-pane--imposed :global(.mux-pane-surface canvas) {
    display: block;
    height: auto;
  }

  /* Always visible on a pane another client sizes (LPT-027). */
  .mux-pane-claim {
    flex: none;
    color: var(--ui-workspace-accent, var(--primary, #2563eb));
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
