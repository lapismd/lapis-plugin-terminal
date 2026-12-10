<script lang="ts">
  import * as CommandView from "@lapismd/design-core/shadcn/command-view";
  import * as Popover from "@lapismd/design-core/shadcn/popover";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { tick } from "svelte";
  import { windowPaneIds } from "./mux-layout";
  import type { MuxRenderContext } from "./mux-render-context";
  import type { MuxSessionSummary, MuxSessionView } from "./mux-types";

  let {
    context,
    view,
    windowId,
  }: {
    context: MuxRenderContext;
    view: MuxSessionView;
    /** The window this leaf shows; its tab is selected. */
    windowId: string;
  } = $props();

  let sessionLabel = $derived(
    view.label && view.label !== view.sessionId ? view.label : "Untitled session",
  );
  let sessions = $state<MuxSessionSummary[] | null>(null);
  let naming = $state(false);
  let name = $state("");
  let input = $state<HTMLInputElement | null>(null);
  let busy = $state(false);
  let pickerOpen = $state(false);
  let query = $state("");

  async function loadSessions(open: boolean) {
    if (!open) return;
    query = "";
    sessions = null;
    try {
      sessions = await context.store.client.listSessions();
    } catch {
      sessions = [];
    }
  }

  function attach(sessionId: string) {
    pickerOpen = false;
    if (sessionId === view.sessionId) return;
    void context.attachSession?.(sessionId);
  }

  async function createNamed(label: string) {
    pickerOpen = false;
    name = label.trim();
    await createSession();
  }

  async function startNaming() {
    pickerOpen = false;
    name = "";
    naming = true;
    await tick();
    input?.focus();
  }

  async function createSession() {
    if (busy) return;
    busy = true;
    try {
      await context.createSession?.(name);
      naming = false;
    } finally {
      busy = false;
    }
  }

  function onNameKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      void createSession();
    } else if (event.key === "Escape") {
      event.preventDefault();
      naming = false;
    }
  }

  function selectWindow(target: string) {
    if (target === windowId) return;
    void context.revealWindow?.(view.sessionId, target);
  }

  async function closeWindow(target: string, label: string) {
    const sessionId = view.sessionId;
    const confirmed = context.confirm
      ? await context.confirm({
          document: document,
          title: "Close window?",
          description: `Closing "${label}" ends all of its panes for every client.`,
          confirmLabel: "Close window",
        })
      : true;
    if (!confirmed) return;
    void context.store.command(sessionId, (client) =>
      client.closeWindow({ sessionId, windowId: target }),
    );
  }

  function newWindow() {
    const sessionId = view.sessionId;
    void context.store.command(sessionId, (client) => client.newWindow({ sessionId }));
  }

  /** Mark a label that overflows, so only long labels fade at the end. */
  function trackOverflow(label: HTMLElement) {
    const check = () => {
      label.dataset.overflow = String(label.scrollWidth > label.clientWidth + 1);
    };
    const observer = new ResizeObserver(check);
    observer.observe(label);
    check();
    return () => observer.disconnect();
  }

  function describe(session: MuxSessionSummary) {
    const label = session.label && session.label !== session.sessionId ? session.label : "Untitled session";
    return { label, windows: `${session.windowCount} window${session.windowCount === 1 ? "" : "s"}` };
  }
</script>

<header class="mux-window-header" data-testid="mux-window-header">
  {#if naming}
    <label class="mux-window-session mux-window-session--naming">
      <WorkspaceIcon name="square-terminal" />
      <span class="sr-only">New session name</span>
      <input
        bind:this={input}
        bind:value={name}
        class="mux-window-session-input"
        data-testid="mux-session-name"
        placeholder="Session name"
        aria-label="New session name"
        disabled={busy}
        onkeydown={onNameKey}
        onblur={() => {
          if (!busy) naming = false;
        }}
      />
    </label>
  {:else}
    <Popover.Root bind:open={pickerOpen} onOpenChange={(open) => void loadSessions(open)}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            class="mux-window-session"
            data-testid="mux-session-menu"
            aria-label={`Session ${sessionLabel}`}
          >
            <WorkspaceIcon name="square-terminal" />
            <span class="mux-window-session-label" data-testid="mux-session-label">{sessionLabel}</span>
            <WorkspaceIcon name="chevron-down" />
          </button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content align="start" class="mux-window-session-picker" data-testid="mux-session-picker">
        <CommandView.Root>
          <CommandView.Input
            bind:value={query}
            placeholder="Search sessions…"
            aria-label="Search sessions"
            data-testid="mux-session-search"
          />
          <CommandView.List>
            <CommandView.Empty>{sessions === null ? "Loading…" : "No sessions found."}</CommandView.Empty>
            {#if sessions}
              <CommandView.Group heading="Sessions">
                {#each sessions as session (session.sessionId)}
                  {@const text = describe(session)}
                  <CommandView.Item
                    value={`${text.label} ${session.sessionId}`}
                    data-testid="mux-session-option"
                    data-session-id={session.sessionId}
                    onSelect={() => attach(session.sessionId)}
                  >
                    <CommandView.ItemIcon>
                      <WorkspaceIcon name={session.sessionId === view.sessionId ? "check" : "square-terminal"} />
                    </CommandView.ItemIcon>
                    <CommandView.ItemLabel>{text.label}</CommandView.ItemLabel>
                    <CommandView.ItemDescription>{text.windows}</CommandView.ItemDescription>
                  </CommandView.Item>
                {/each}
              </CommandView.Group>
            {/if}
            {#if context.createSession}
              <CommandView.Group heading="Actions" forceMount>
                {#if query.trim()}
                  <CommandView.Item
                    value={`create ${query}`}
                    forceMount
                    data-testid="mux-session-create"
                    onSelect={() => void createNamed(query)}
                  >
                    <CommandView.ItemIcon><WorkspaceIcon name="plus" /></CommandView.ItemIcon>
                    <CommandView.ItemLabel>Create session “{query.trim()}”</CommandView.ItemLabel>
                  </CommandView.Item>
                {:else}
                  <CommandView.Item
                    value="new session"
                    forceMount
                    data-testid="mux-session-new"
                    onSelect={() => void startNaming()}
                  >
                    <CommandView.ItemIcon><WorkspaceIcon name="plus" /></CommandView.ItemIcon>
                    <CommandView.ItemLabel>New session…</CommandView.ItemLabel>
                  </CommandView.Item>
                {/if}
              </CommandView.Group>
            {/if}
          </CommandView.List>
        </CommandView.Root>
      </Popover.Content>
    </Popover.Root>
  {/if}

  <div class="mux-window-tabs" role="tablist" aria-label={`${sessionLabel} windows`}>
    {#each view.windows as window (window.windowId)}
      {@const stacked = windowPaneIds(window).length > 1}
      <div
        class={["mux-window-tab-item", { "mux-window-tab-item--active": window.windowId === windowId }]}
      >
        <button
          type="button"
          role="tab"
          class="mux-window-tab"
          aria-selected={window.windowId === windowId}
          data-testid="mux-window-tab"
          data-window-id={window.windowId}
          data-stacked={stacked}
          aria-keyshortcuts="Delete"
          onclick={() => selectWindow(window.windowId)}
          onkeydown={(event) => {
            if (event.key === "Delete" || event.key === "Backspace") {
              event.preventDefault();
              void closeWindow(window.windowId, window.label);
            }
          }}
        >
          <span class={["mux-window-tab-glyph", { "mux-window-tab-glyph--stacked": stacked }]} aria-hidden="true">
            <WorkspaceIcon name="terminal" />
          </span>
          <span class="mux-window-tab-label" {@attach trackOverflow}>{window.label}</span>
        </button>
        <!-- A tablist may only own tabs, so the pointer-only close control is
             hidden from assistive tech; the tab itself closes with Delete. -->
        <span
          class="mux-window-tab-close"
          aria-hidden="true"
          title={`Close ${window.label}`}
          data-testid="mux-window-tab-close"
          onclick={() => void closeWindow(window.windowId, window.label)}
        >
          <WorkspaceIcon name="x" />
        </span>
      </div>
    {/each}
  </div>

  <button
    type="button"
    class="mux-window-header-action"
    aria-label="New window"
    title="New window"
    data-testid="mux-new-window"
    onclick={newWindow}
  >
    <WorkspaceIcon name="plus" />
  </button>
</header>

<style>
  .mux-window-header {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    height: 2.5rem;
    padding: 0 var(--mux-window-gap, 7px);
    background: var(--ui-workspace-muted, var(--muted, transparent));
    font-size: 0.8125rem;
    user-select: none;
    --ui-workspace-icon-size: 0.9375rem;
  }

  .mux-window-session {
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    max-width: 16rem;
    height: 1.75rem;
    padding: 0 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--ui-workspace-view-foreground);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .mux-window-session:hover,
  .mux-window-session[data-state="open"] {
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 7%, transparent);
  }

  .mux-window-session--naming {
    cursor: text;
    background: var(--ui-workspace-view-background);
    box-shadow: inset 0 0 0 1px var(--ui-workspace-border, var(--border, currentColor));
  }

  :global(.mux-window-session-picker) {
    width: 18rem;
    padding: 0;
  }

  .mux-window-session-label,
  .mux-window-tab-label {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .mux-window-session-input {
    min-width: 0;
    width: 12rem;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-weight: 500;
  }

  .mux-window-tabs {
    display: flex;
    flex: 1 1 auto;
    gap: 0.25rem;
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  /* Rex-style window pill: terminal tile, fading label, close on hover. */
  .mux-window-tab-item {
    position: relative;
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    min-width: 0;
    max-width: 13rem;
    height: 1.875rem;
    border-radius: 999px;
    color: var(--ui-workspace-muted-foreground, currentColor);
  }

  .mux-window-tab-item:hover {
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 7%, transparent);
  }

  .mux-window-tab-item--active,
  .mux-window-tab-item--active:hover {
    background: var(--ui-workspace-view-background);
    color: var(--ui-workspace-view-foreground);
    box-shadow:
      0 0 0 1px var(--mux-window-border, var(--ui-workspace-border, transparent)),
      0 1px 2px rgb(0 0 0 / 0.06);
  }

  .mux-window-tab {
    display: inline-flex;
    flex: 1 1 auto;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    height: 100%;
    /* Room for the close button, so hovering never hides a short label. */
    padding: 0 1.875rem 0 0.3125rem;
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    /* Stacked cards sit behind the tile but above the pill. */
    isolation: isolate;
  }

  .mux-window-tab-label {
    text-overflow: clip;
  }

  /* The end of a long label fades instead of clipping hard. */
  .mux-window-tab-label[data-overflow="true"] {
    mask-image: linear-gradient(to right, #000 calc(100% - 1.25rem), transparent);
  }


  .mux-window-tab-glyph {
    position: relative;
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.375rem;
    height: 1.125rem;
    border-radius: 0.3125rem;
    background: #1f2328;
    color: #e6edf3;
    --ui-workspace-icon-size: 0.75rem;
  }

  /* Several panes: two cards peek out behind the tile. */
  .mux-window-tab-glyph--stacked {
    margin-right: 0.3125rem;
  }

  .mux-window-tab-glyph--stacked::before,
  .mux-window-tab-glyph--stacked::after {
    content: "";
    position: absolute;
    top: 0.125rem;
    bottom: 0.125rem;
    width: 100%;
    border-radius: inherit;
    background: #1f2328;
    box-shadow: 0 0 0 1px var(--ui-workspace-view-background, #fff);
  }

  .mux-window-tab-glyph--stacked::before {
    left: 0.25rem;
    z-index: -1;
    opacity: 0.75;
  }

  .mux-window-tab-glyph--stacked::after {
    left: 0.5rem;
    top: 0.25rem;
    bottom: 0.25rem;
    z-index: -2;
    opacity: 0.5;
  }

  .mux-window-tab-glyph :global(svg) {
    position: relative;
    z-index: 1;
  }

  .mux-window-tab-close {
    position: absolute;
    right: 0.25rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.375rem;
    height: 1.375rem;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 8%, var(--ui-workspace-view-background, #fff));
    color: var(--ui-workspace-view-foreground);
    cursor: pointer;
    opacity: 0;
    transition: opacity 120ms ease;
    --ui-workspace-icon-size: 0.8125rem;
  }

  .mux-window-tab-item:hover .mux-window-tab-close {
    opacity: 1;
  }

  .mux-window-header-action {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--ui-workspace-muted-foreground, currentColor);
    cursor: pointer;
  }

  .mux-window-header-action:hover {
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 7%, transparent);
    color: var(--ui-workspace-view-foreground);
  }

  .mux-window-session:focus-visible,
  .mux-window-tab:focus-visible,
  .mux-window-header-action:focus-visible {
    outline: 2px solid var(--ui-workspace-focus-ring, var(--ring, currentColor));
    outline-offset: -2px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
