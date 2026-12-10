<script lang="ts">
  import * as DropdownMenu from "@lapismd/design-core/shadcn/dropdown-menu";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { tick } from "svelte";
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

  async function loadSessions(open: boolean) {
    if (!open) return;
    sessions = null;
    try {
      sessions = await context.store.client.listSessions();
    } catch {
      sessions = [];
    }
  }

  function attach(sessionId: string) {
    if (sessionId === view.sessionId) return;
    void context.attachSession?.(sessionId);
  }

  async function startNaming() {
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

  function newWindow() {
    const sessionId = view.sessionId;
    void context.store.command(sessionId, (client) => client.newWindow({ sessionId }));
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
    <DropdownMenu.Root onOpenChange={(open) => void loadSessions(open)}>
      <DropdownMenu.Trigger>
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
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="mux-window-session-menu">
        <DropdownMenu.Label>Sessions</DropdownMenu.Label>
        {#if sessions === null}
          <DropdownMenu.Item disabled>Loading…</DropdownMenu.Item>
        {:else}
          {#each sessions as session (session.sessionId)}
            {@const text = describe(session)}
            <DropdownMenu.Item
              data-testid="mux-session-option"
              data-session-id={session.sessionId}
              onSelect={() => attach(session.sessionId)}
            >
              <WorkspaceIcon name={session.sessionId === view.sessionId ? "check" : "square-terminal"} />
              <span class="mux-window-session-option">{text.label}</span>
              <DropdownMenu.Shortcut>{text.windows}</DropdownMenu.Shortcut>
            </DropdownMenu.Item>
          {/each}
        {/if}
        {#if context.createSession}
          <DropdownMenu.Separator />
          <DropdownMenu.Item data-testid="mux-session-new" onSelect={() => void startNaming()}>
            <WorkspaceIcon name="plus" />
            New session…
          </DropdownMenu.Item>
        {/if}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/if}

  <div class="mux-window-tabs" role="tablist" aria-label={`${sessionLabel} windows`}>
    {#each view.windows as window (window.windowId)}
      <button
        type="button"
        role="tab"
        class={["mux-window-tab", { "mux-window-tab--active": window.windowId === windowId }]}
        aria-selected={window.windowId === windowId}
        data-testid="mux-window-tab"
        data-window-id={window.windowId}
        onclick={() => selectWindow(window.windowId)}
      >
        <WorkspaceIcon name="terminal" />
        <span class="mux-window-tab-label">{window.label}</span>
      </button>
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

  .mux-window-session-label,
  .mux-window-tab-label,
  .mux-window-session-option {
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

  .mux-window-tab {
    display: inline-flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    max-width: 12rem;
    height: 1.75rem;
    padding: 0 0.75rem;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--ui-workspace-muted-foreground, currentColor);
    font: inherit;
    cursor: pointer;
  }

  .mux-window-tab:hover {
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 7%, transparent);
  }

  .mux-window-tab--active,
  .mux-window-tab--active:hover {
    background: var(--ui-workspace-view-background);
    color: var(--ui-workspace-view-foreground);
    box-shadow:
      0 0 0 1px var(--mux-window-border, var(--ui-workspace-border, transparent)),
      0 1px 2px rgb(0 0 0 / 0.06);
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
