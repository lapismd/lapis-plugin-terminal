<script lang="ts">
  import TerminalTab from "../interface/TerminalTab.svelte";
  import TerminalTabBar from "../interface/TerminalTabBar.svelte";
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

  function describe(session: MuxSessionSummary) {
    const label = session.label && session.label !== session.sessionId ? session.label : "Untitled session";
    const windows = `${session.windowCount} window${session.windowCount === 1 ? "" : "s"}`;
    const summary = summarizeActivity(Object.values(session.programs ?? {}));
    const status = describeSummary(summary);
    return { label, windows: status ? `${windows} · ${status}` : windows, summary };
  }
</script>

<TerminalTabBar label={sessionLabel + " windows"} {fill} editing={!!renamingWindow}>
{#snippet leading()}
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

{/snippet}
{#snippet tabs()}
    {#each view.windows as window (window.windowId)}
      {@const stacked = windowPaneIds(window).length > 1}
      {@const app = windowApp(window)}
      {@const summary = windowSummary(window)}
      {#snippet icon()}
        {#if tabIcon}{@render tabIcon(window)}{:else}<span class="mux-window-tab-glyph" class:mux-window-tab-glyph--stacked={stacked} aria-hidden="true" data-app-id={app.appId}><MuxAppIcon icon={app.icon}/></span>{/if}
      {/snippet}
      {#snippet editor()}
        <input bind:this={windowInput} bind:value={windowName} class="mux-window-tab-input" data-testid="mux-window-name"
          aria-label="Window name" maxlength={128} onkeydown={onWindowNameKey} onblur={() => finishWindowRename(true)} />
      {/snippet}
      <TerminalTab id={window.windowId} label={window.label} selected={window.windowId === windowId} {stacked} {icon}
        editor={renamingWindow === window.windowId ? editor : undefined} select={() => selectWindow(window.windowId)}
        close={() => void closeWindow(window.windowId,window.label)}
        rename={canRenameWindow ? () => void startWindowRename(window.windowId,window.label) : undefined}>
        {#snippet indicator()}{#if indicators}<MuxActivityIndicator activity={summary.activity} appName={app.name} {stale} />{/if}{/snippet}
      </TerminalTab>
    {/each}
{/snippet}
{#snippet trailing()}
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
{/snippet}
</TerminalTabBar>

<style>
  :global(.mux-window-session-picker) { width:18rem; padding:0; }
  .sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; }
</style>
