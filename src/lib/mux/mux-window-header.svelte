<script lang="ts">
  import * as CommandView from "@lapismd/design-core/shadcn/command-view";
  import * as Popover from "@lapismd/design-core/shadcn/popover";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { tick, type Snippet } from "svelte";
  import { windowPaneIds } from "./mux-layout";
  import type { MuxRenderContext } from "./mux-render-context";
  import type { MuxSessionSummary, MuxSessionView, MuxWindow } from "./mux-types";
  import { resolveMuxApp } from "./app-registry";
  import MuxAppIcon from "./mux-app-icon.svelte";
  import MuxActivityIndicator from "./mux-activity.svelte";
  import { describeSummary, summarizeActivity, windowActivity } from "./program-activity";

  let {
    context,
    view,
    windowId,
    actions, tabIcon, fill = false, indicators = true,
  }: {
    context: MuxRenderContext;
    view: MuxSessionView;
    /** The window this leaf shows; its tab is selected. */
    windowId: string;
    actions?: Snippet;
    tabIcon?: Snippet<[MuxWindow]>;
    fill?: boolean;
    indicators?: boolean;
  } = $props();

  let sessionLabel = $derived(
    view.label && view.label !== view.sessionId ? view.label : "Untitled session",
  );
  let sessions = $state<MuxSessionSummary[] | null>(null);
  let stale = $derived(!context.store.client.available);
  /** A window's icon is its focused terminal's application (LPT-041). */
  function windowApp(window: MuxWindow) {
    const paneId = window.focusedPaneId ?? windowPaneIds(window)[0];
    return resolveMuxApp(paneId ? context.store.program(view.sessionId, paneId) : null);
  }
  function windowSummary(window: MuxWindow) {
    return windowActivity(window, (paneId) => context.store.program(view.sessionId, paneId));
  }
  let sessionSummary = $derived(
    summarizeActivity(
      view.windows.flatMap((window) =>
        windowPaneIds(window).map((paneId) => context.store.program(view.sessionId, paneId)),
      ),
    ),
  );
  /** The inline session-name field: a new session, or renaming this one. */
  let naming = $state<"new" | "rename" | null>(null);
  let canRenameSession = $derived(Boolean(context.store.client.renameSession));
  let canRenameWindow = $derived(Boolean(context.store.client.renameWindow));
  /** The window whose tab is being renamed inline. */
  let renamingWindow = $state<string | null>(null);
  let windowName = $state("");
  let windowInput = $state<HTMLInputElement | null>(null);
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

  async function startNaming(mode: "new" | "rename" = "new") {
    pickerOpen = false;
    name = mode === "rename" && view.label !== view.sessionId ? view.label : "";
    naming = mode;
    await tick();
    input?.focus();
    input?.select();
  }

  async function createSession() {
    if (busy) return;
    busy = true;
    try {
      await context.createSession?.(name);
      naming = null;
    } finally {
      busy = false;
    }
  }

  async function renameSession() {
    if (busy) return;
    const sessionId = view.sessionId;
    const label = name.trim();
    if (label === view.label) {
      naming = null;
      return;
    }
    busy = true;
    try {
      await context.store.command(sessionId, (client) =>
        client.renameSession!({ sessionId, label }),
      );
      naming = null;
    } finally {
      busy = false;
    }
  }

  function commitName() {
    if (naming === "rename") void renameSession();
    else void createSession();
  }

  function onNameKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      commitName();
    } else if (event.key === "Escape") {
      event.preventDefault();
      naming = null;
    }
  }

  async function startWindowRename(target: string, label: string) {
    if (!canRenameWindow) return;
    windowName = label;
    renamingWindow = target;
    await tick();
    windowInput?.focus();
    windowInput?.select();
  }

  function finishWindowRename(commit: boolean) {
    const target = renamingWindow;
    renamingWindow = null;
    if (!commit || !target) return;
    const label = windowName.trim();
    const current = view.windows.find((entry) => entry.windowId === target)?.label;
    if (label === current) return;
    const sessionId = view.sessionId;
    void context.store.command(sessionId, (client) =>
      client.renameWindow!({ sessionId, windowId: target, label }),
    );
  }

  function onWindowNameKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      finishWindowRename(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      finishWindowRename(false);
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
    const windows = `${session.windowCount} window${session.windowCount === 1 ? "" : "s"}`;
    const summary = summarizeActivity(Object.values(session.programs ?? {}));
    const status = describeSummary(summary);
    return { label, windows: status ? `${windows} · ${status}` : windows, summary };
  }
</script>

<header class="mux-window-header" data-testid="mux-window-header">
  {#if naming}
    <label class="mux-window-session mux-window-session--naming">
      <WorkspaceIcon name="gallery-vertical-end" />
      <span class="sr-only">{naming === "rename" ? "Session name" : "New session name"}</span>
      <input
        bind:this={input}
        bind:value={name}
        class="mux-window-session-input"
        data-testid="mux-session-name"
        placeholder="Session name"
        aria-label={naming === "rename" ? "Session name" : "New session name"}
        maxlength={128}
        disabled={busy}
        onkeydown={onNameKey}
        onblur={() => {
          // Renaming commits on blur, like Rex; a new session needs Enter.
          if (busy) return;
          if (naming === "rename") void renameSession();
          else naming = null;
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
            <WorkspaceIcon name="gallery-vertical-end" />
            <span class="mux-window-session-label" data-testid="mux-session-label">{sessionLabel}</span>
            <MuxActivityIndicator activity={sessionSummary.activity} appName={sessionLabel} {stale} />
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
                      <WorkspaceIcon name={session.sessionId === view.sessionId ? "check" : "gallery-vertical-end"} />
                    </CommandView.ItemIcon>
                    <CommandView.ItemLabel>{text.label}</CommandView.ItemLabel>
                    <CommandView.ItemDescription>{text.windows}</CommandView.ItemDescription>
                    <MuxActivityIndicator activity={text.summary.activity} appName={text.label} />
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
                  {#if canRenameSession}
                    <CommandView.Item
                      value="rename session"
                      forceMount
                      data-testid="mux-session-rename"
                      onSelect={() => void startNaming("rename")}
                    >
                      <CommandView.ItemIcon><WorkspaceIcon name="pencil" /></CommandView.ItemIcon>
                      <CommandView.ItemLabel>Rename session…</CommandView.ItemLabel>
                    </CommandView.Item>
                  {/if}
                  <CommandView.Item
                    value="new session"
                    forceMount
                    data-testid="mux-session-new"
                    onSelect={() => void startNaming("new")}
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

  <!-- While a tab is renamed its field replaces the tab; a tablist may only
       own tabs, so the strip is a plain group until the rename ends. -->
  <div
    class="mux-window-tabs" class:fill
    role={renamingWindow ? "group" : "tablist"}
    aria-label={`${sessionLabel} windows`}
  >
    {#each view.windows as window (window.windowId)}
      {@const stacked = windowPaneIds(window).length > 1}
      {@const app = windowApp(window)}
      {@const summary = windowSummary(window)}
      <div
        class={["mux-window-tab-item", { "mux-window-tab-item--active": window.windowId === windowId }]}
      >
        {#if renamingWindow === window.windowId}
          <label class="mux-window-tab mux-window-tab--renaming">
            <span class={["mux-window-tab-glyph", { "mux-window-tab-glyph--stacked": stacked }]} aria-hidden="true">
              <MuxAppIcon icon={app.icon} />
            </span>
            <input
              bind:this={windowInput}
              bind:value={windowName}
              class="mux-window-tab-input"
              data-testid="mux-window-name"
              aria-label="Window name"
              maxlength={128}
              onkeydown={onWindowNameKey}
              onblur={() => finishWindowRename(true)}
            />
          </label>
        {:else}
        <button
          type="button"
          role="tab"
          class="mux-window-tab"
          aria-selected={window.windowId === windowId}
          data-testid="mux-window-tab"
          data-window-id={window.windowId}
          data-stacked={stacked}
          aria-keyshortcuts={canRenameWindow ? "Delete F2" : "Delete"}
          title={canRenameWindow ? "Double-click to rename" : undefined}
          onclick={() => selectWindow(window.windowId)}
          ondblclick={() => void startWindowRename(window.windowId, window.label)}
          onkeydown={(event) => {
            if (event.key === "Delete" || event.key === "Backspace") {
              event.preventDefault();
              void closeWindow(window.windowId, window.label);
            } else if (event.key === "F2") {
              event.preventDefault();
              void startWindowRename(window.windowId, window.label);
            }
          }}
        >
          {#if tabIcon}{@render tabIcon(window)}{:else}
          <span
            class={["mux-window-tab-glyph", { "mux-window-tab-glyph--stacked": stacked }]}
            aria-hidden="true"
            data-app-id={app.appId}
          >
            <MuxAppIcon icon={app.icon} />
          </span>
          {/if}
          <span class="mux-window-tab-label" {@attach trackOverflow}>{window.label}</span>
          {#if indicators}<MuxActivityIndicator activity={summary.activity} appName={app.name} {stale} />{/if}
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
        {/if}
      </div>
    {/each}
  </div>

  {#if actions}{@render actions()}{:else}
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
  {/if}
</header>

<style>
  .mux-window-header {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    padding: 0.375rem var(--mux-window-gap, 7px) var(--mux-header-padding-end, 0.5rem);
    background: var(--ui-workspace-muted, var(--muted, transparent));
    font-size: 0.8125rem;
    user-select: none;
    --ui-workspace-icon-size: 0.9375rem;
  }

  .mux-window-session {
    display: inline-flex;
    /* Tabs shrink first; the session name keeps its room. */
    flex: 0 0 auto;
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

  /* Rex-style tab track: a grey rounded strip holding equal-width tabs that
     shrink together as windows are added. */
  .mux-window-tabs {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    gap: 0.625rem;
    min-width: 0;
    /* Breathing room before the new-window action. */
    margin-right: 0.5rem;
    padding: 0.1875rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 6%, transparent);
    overflow-x: auto;
    scrollbar-width: none;
  }

  /* Rex-style window pill: terminal tile, fading label, close on hover. */
  .mux-window-tab-item {
    position: relative;
    display: inline-flex;
    /* A fixed preferred width sizes the track; tabs shrink evenly from it. */
    flex: 0 1 auto;
    align-items: center;
    width: 15rem;
    min-width: 4.5rem;
    height: 1.875rem;
    border-radius: 999px;
    color: var(--ui-workspace-muted-foreground, currentColor);
  }

  /* Hairline dividers between inactive tabs, hidden beside the active pill. */
  .mux-window-tab-item + .mux-window-tab-item::before {
    content: "";
    position: absolute;
    top: 0.4375rem;
    bottom: 0.4375rem;
    /* Centred in the gap between tabs. */
    left: calc(-0.3125rem - 0.5px);
    width: 1px;
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 18%, transparent);
  }

  .mux-window-tab-item--active::before,
  .mux-window-tab-item--active + .mux-window-tab-item::before {
    display: none;
  }

  .mux-window-tab-item:not(.mux-window-tab-item--active):hover {
    background: color-mix(in srgb, var(--ui-workspace-view-foreground, currentColor) 5%, transparent);
  }

  .mux-window-tab-item--active,
  .mux-window-tab-item--active:hover {
    background: var(--ui-workspace-view-background);
    color: var(--ui-workspace-view-foreground);
    box-shadow:
      0 0 0 1px var(--mux-window-border, var(--ui-workspace-border, transparent)),
      0 1px 2px rgb(0 0 0 / 0.06);
  }

  .mux-window-tabs.fill, .mux-window-tabs.fill .mux-window-tab-item { flex:1; }

  .mux-window-tab {
    display: inline-flex;
    flex: 1 1 auto;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    height: 100%;
    padding: 0 0.4375rem;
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

  .mux-window-tab--renaming {
    cursor: text;
    padding-right: 0.5rem;
  }

  .mux-window-tab-input {
    min-width: 0;
    width: 8rem;
    padding: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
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
    box-sizing: border-box;
    border-radius: 0.3125rem;
    background: #1f2328;
    /* A terminal prompt reads green, as in the Rex app. */
    color: #3fb950;
    --ui-workspace-icon-size: 0.75rem;
  }

  /* Several panes: two shorter cards peek out to the right of the tile,
     each edged in white like the Rex app. */
  .mux-window-tab-glyph--stacked {
    margin-right: 0.375rem;
    box-shadow: 0 0 0 1px #fff;
  }

  .mux-window-tab-glyph--stacked::before,
  .mux-window-tab-glyph--stacked::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: #1f2328;
    box-shadow: 0 0 0 1px #fff;
  }

  .mux-window-tab-glyph--stacked::before {
    z-index: -1;
    transform: translateX(0.1875rem) scaleY(0.84);
  }

  .mux-window-tab-glyph--stacked::after {
    z-index: -2;
    transform: translateX(0.375rem) scaleY(0.68);
  }

  .mux-window-tab-glyph :global(svg) {
    position: relative;
    z-index: 1;
  }

  .mux-window-tab-close {
    position: absolute;
    inset-inline-end: 0.25rem;
    z-index: 1;
    pointer-events: none;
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

  .mux-window-tab-item:has(.mux-window-tab-close):is(:hover, :focus-within)::after {
    content: "";
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    width: 2.25rem;
    border-radius: inherit;
    pointer-events: none;
    backdrop-filter: blur(3px);
    mask-image: linear-gradient(to right, transparent, black 55%);
  }

  .mux-window-tab-item:is(:hover, :focus-within) .mux-window-tab-close {
    opacity: 1;
    pointer-events: auto;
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
