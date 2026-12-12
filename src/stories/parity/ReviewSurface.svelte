<script lang="ts" module>
  export type ReviewPanel =
    | "palette"
    | "page"
    | "fonts"
    | "sessions"
    | "activity"
    | "binding"
    | "rename-tab"
    | "rename-session"
    | null;
</script>

<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import type { Hotkey } from "@lapis-notes/api";
  import { Input } from "@lapismd/design-core/shadcn/input";
  import * as Dialog from "@lapismd/design-core/shadcn/dialog";
  import * as Popover from "@lapismd/design-core/shadcn/popover";
  import { REX_HOSTS_SECTION_ID } from "../../lib/register-rex-hosts-settings";
  import TerminalShell from "./TerminalShell.svelte";
  import { windowPaneIds } from "../../lib/mux/mux-layout";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import MuxWindowHeader from "../../lib/mux/mux-window-header.svelte";
  import MuxWindow from "../../lib/mux/mux-window.svelte";
  import TerminalPanel from "../../lib/terminal-panel.svelte";
  import MuxActivity from "../../lib/mux/mux-activity.svelte";
  import { windowActivity } from "../../lib/mux/program-activity";
  import { createReviewFixture, type Fixture } from "./fixture";

  import Picker, { type Choice } from "./Picker.svelte";
  import TabIcons from "./TabIcons.svelte";
  import Activity from "./Activity.svelte";
  import { fonts, placements } from "./review-preferences.svelte";
  import "./review.css";

  let {
    mode = "rex",
    initial = null,
    offline = false,
    boot,
    onSessionTitle,
    position = "Top",
  }: {
    mode?: "rex" | "terminal";
    initial?: ReviewPanel;
    offline?: boolean;
    boot: Parameters<typeof createReviewFixture>[0];
    onSessionTitle: (title: string) => void;
    position?: string;
  } = $props();
  let fixture = $state.raw<Fixture>();
  let error = $state("");
  let surface = $state<HTMLElement>();
  let panel = $state<ReviewPanel>(null);
  let session = $state("review");
  let windowId = $state("");
  let plain = $state(untrack(() => mode === "terminal"));
  let shellCount = $state(untrack(() => (mode === "terminal" ? 1 : 0)));
  $effect(() => {
    if (plain && shellCount === 0) shellCount = 1;
  });
  let activeShell = $state(1);
  let view = $derived(fixture?.context.store.view(session));
  $effect(() => {
    onSessionTitle(plain ? `Shell ${activeShell}` : view?.label || "Rex");
  });
  let prefs = $derived(fixture?.preferences);
  $effect(() => {
    const current = fixture;
    const next = position;
    if (current) untrack(() => void current.preferences.set("placement", next));
  });
  let hostFilter = $state("");
  let placement = $derived(String(prefs?.values.placement ?? position));
  let vertical = $derived(placement === "Left" || placement === "Right");
  let filterOpen = $state(false);
  let sidebarActivity = $derived(vertical && panel === "activity");
  let modal = $derived(!!panel && !sidebarActivity);
  $effect(() => {
    if (view && !view.windows.some((tab) => tab.windowId === windowId))
      windowId = view.windows[0]?.windowId ?? "";
  });
  let activityButton = $state<HTMLButtonElement>();
  let menuSide: "top" | "bottom" | "left" | "right" = $derived(
    placement === "Bottom"
      ? "top"
      : placement === "Left"
        ? "right"
        : placement === "Right"
          ? "left"
          : "bottom",
  );
  let renameValue = $state("");
  let renamePlaceholder = $derived(
    panel === "rename-tab"
      ? view?.windows.find((tab) => tab.windowId === windowId)?.label
      : view?.label,
  );
  let renameLabel = $derived(panel === "rename-tab" ? "Rename Tab" : "Rename Session");
  let initialHeight = $state(0);
  let commandOpen = $derived(modal && panel !== "activity");
  $effect(() => {
    if (!commandOpen || !surface) {
      initialHeight = 0;
      return;
    }
    const owner = surface;
    const frame = requestAnimationFrame(() => {
      if (!initialHeight)
        initialHeight = owner.querySelector<HTMLElement>(".command-dialog")?.offsetHeight ?? 0;
    });
    return () => cancelAnimationFrame(frame);
  });
  let bindingId = $state("");
  let previous: HTMLElement | null = null;
  const mac = /mac/i.test(navigator.platform);
  function hint(id: string) {
    return (
      fixture?.app.commands
        .getEffectiveHotkeys("terminal:" + id)
        .map(
          (key) =>
            key.modifiers
              .map((m) =>
                m === "Mod"
                  ? mac
                    ? "⌘"
                    : "Ctrl+"
                  : m === "Shift"
                    ? mac
                      ? "⇧"
                      : "Shift+"
                    : m + "+",
              )
              .join("") + key.key.toUpperCase(),
        )
        .join(" / ") ?? ""
    );
  }
  function open(next: ReviewPanel) {
    if (commandOpen && !initialHeight) {
      initialHeight = surface?.querySelector<HTMLElement>(".command-dialog")?.offsetHeight ?? 0;
    }
    if (!panel)
      previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (next === "page") {
      panel = null;
      fixture?.registration.open();
      return;
    }
    if (next === "rename-tab" || next === "rename-session") renameValue = "";
    panel = next;
  }
  async function close(focusPane = false) {
    panel = null;
    await tick();
    const input = surface?.querySelector<HTMLElement>(
      plain ? ".plain-shell:not([hidden]) textarea" : "[data-focused=true] textarea",
    );
    (focusPane
      ? input
      : previous?.isConnected && !previous.closest("[hidden]")
        ? previous
        : input
    )?.focus();
  }
  function execute(id: string) {
    void fixture?.app.commands.executeCommand("terminal:" + id);
  }
  async function selectTab(s: string, id: string, pane?: string) {
    plain = s === "plain";
    if (!plain && fixture) {
      session = s;
      windowId = id;
      if (pane) await fixture.context.store.client.focusPane({ sessionId: s, paneId: pane });
    }
    await close(true);
  }
  async function newTab() {
    if (plain) {
      activeShell = ++shellCount;
      await close(true);
      return;
    }
    const result = await fixture!.context.store.client.newWindow({ sessionId: session });
    await selectTab(session, result.windowId);
  }
  async function rename() {
    if (!renameValue.trim()) return;
    const client = fixture?.context.store.client;
    if (panel === "rename-tab")
      await client?.renameWindow?.({ sessionId: session, windowId, label: renameValue });
    else await client?.renameSession?.({ sessionId: session, label: renameValue });
    await close(true);
  }
  async function newSession() {
    if (!fixture) return;
    const created = await fixture.context.store.client.createSession();
    const attached = await fixture.context.store.ensureAttached(created.sessionId);
    if (attached?.windows[0]) await selectTab(created.sessionId, attached.windows[0].windowId);
  }
  function openHosts() {
    panel = null;
    fixture?.shell.settings.open({ sectionId: REX_HOSTS_SECTION_ID });
  }
  const actions: {
    id: string;
    label: string;
    next?: boolean;
    keys?: Hotkey[];
    run: () => void;
    rex?: boolean;
  }[] = [
    {
      id: "command-palette",
      label: "Command Palette",
      keys: [{ modifiers: ["Mod", "Shift"], key: "P" }],
      run: () => open("palette"),
    },
    {
      id: "change-session",
      label: "Change Session…",
      next: true,
      rex: true,
      keys: [{ modifiers: ["Mod"], key: "K" }],
      run: () => open("sessions"),
    },
    {
      id: "rename-session",
      label: "Rename Session",
      next: true,
      rex: true,
      run: () => open("rename-session"),
    },
    { id: "rename-tab", label: "Rename Tab", next: true, rex: true, run: () => open("rename-tab") },
    { id: "remote-host", label: "Add Remote Host…", rex: true, run: openHosts },
    {
      id: "new-session",
      label: "New Session",
      rex: true,
      keys: [{ modifiers: ["Mod"], key: "N" }],
      run: () => void newSession(),
    },
    {
      id: "new-tab",
      label: "New Tab",
      keys: [{ modifiers: ["Mod"], key: "T" }],
      run: () => void newTab(),
    },
    {
      id: "show-activity",
      label: "Show Activity",
      keys: [{ modifiers: ["Mod"], key: "." }],
      run: () => (panel === "activity" ? void close() : open("activity")),
    },
    { id: "change-font", label: "Change Terminal Font", next: true, run: () => open("fonts") },
    {
      id: "increase-font",
      label: "Increase Font Size",
      run: () => {
        void prefs?.set("size", Number(prefs.values.size) + 1);
        void close(true);
      },
    },
    {
      id: "decrease-font",
      label: "Decrease Font Size",
      run: () => {
        void prefs?.set("size", Number(prefs.values.size) - 1);
        void close(true);
      },
    },
    {
      id: "reset-font",
      label: "Reset Font Size",
      run: () => {
        void prefs?.set("size", 12);
        void close(true);
      },
    },
    ...placements.map(({ position, command, label }) => ({
      id: "tabs-" + command,
      label,
      run: () => {
        void prefs?.set("placement", position);
        void close(true);
      },
    })),
    { id: "plugin-settings", label: "Open Plugin Settings…", run: () => open("page") },
    {
      id: "switch-terminal",
      label: "Switch Terminal",
      run: () => {
        plain = !plain;
        void close(true);
      },
    },
  ];
  let choices: Choice[] = $derived.by(() => {
    if (!fixture) return [];
    const views = Object.values(fixture.context.store.views);
    if (panel === "fonts")
      return fonts.map((label) => ({
        id: label,
        label,
        hint: prefs?.values.family === label ? "✓" : "",
        action: () => {
          void prefs?.set("family", label);
          void close(true);
        },
      }));
    const sessions = views.map((v) => ({
      id: v.sessionId,
      label: v.label,
      detail: "Session",
      action: () => void selectTab(v.sessionId, v.windows[0]!.windowId),
    }));
    if (panel === "sessions") return sessions;
    return actions
      .filter((a) => a.id !== "command-palette" && (!a.rex || !plain))
      .map((a) => ({
        id: a.id,
        label:
          a.id === "switch-terminal" ? (plain ? "Switch to Rex" : "Switch to Terminal") : a.label,
        hint: hint(a.id),
        next: a.next,
        action: () => execute(a.id),
      }));
  });
  function startBinding(id: string) {
    if (!actions.some((a) => a.id === id)) return;
    bindingId = id;
    open("binding");
  }
  async function capture(event: KeyboardEvent) {
    if (!fixture || !bindingId || ["Meta", "Control", "Alt", "Shift"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      open("palette");
      return;
    }
    const mods: Hotkey["modifiers"] = [];
    if (mac ? event.metaKey : event.ctrlKey) mods.push("Mod");
    if (event.altKey) mods.push("Alt");
    if (event.shiftKey) mods.push("Shift");
    await fixture.app.commands.setHotkeys("terminal:" + bindingId, [
      { modifiers: mods, key: event.key },
    ]);
    open("palette");
  }
  function handleKey(event: KeyboardEvent) {
    if (!fixture || event.isComposing) return;
    if (panel === "binding") {
      void capture(event);
      return;
    }
    if (
      panel &&
      event.key === "Escape" &&
      event.target instanceof HTMLInputElement &&
      event.target.value &&
      ["palette", "fonts", "sessions"].includes(panel)
    )
      return;
    if (panel && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (
        panel === "fonts" ||
        panel === "sessions" ||
        panel === "rename-tab" ||
        panel === "rename-session"
      )
        open("palette");
      else void close(true);
    } else if (panel !== "page" && (event.metaKey || event.ctrlKey || event.altKey)) {
      if (panel === "palette" && event.key === "Enter") return;
      fixture.app.keymap.handleEvent(event);
    }
  }
  function autofocus(node: HTMLElement) {
    void tick().then(() => node.focus());
  }
  onMount(() => {
    let disposed = false;
    const ready = createReviewFixture(boot);
    void ready
      .then(async (f) => {
        if (disposed) return;

        fixture = f;
        f.context.revealWindow = (id, tab) => selectTab(id, tab);
        f.context.attachSession = async (id) => {
          const current = await f.context.store.ensureAttached(id);
          if (current?.windows[0]) await selectTab(id, current.windows[0].windowId);
        };
        f.context.createSession = async (label) => {
          const created = await f.context.store.client.createSession({ label });
          await f.context.attachSession!(created.sessionId);
        };

        windowId = f.context.store.view("review")!.windows[0]!.windowId;
        for (const a of actions)
          f.plugin.addCommand({
            id: a.id,
            name: a.label,
            hotkeys: a.keys,
            checkCallback: (checking) => {
              if ((a.rex && plain) || (!panel && !surface?.contains(document.activeElement)))
                return false;
              if (!checking) a.run();
              return true;
            },
          });
        if (initial) open(initial);
      })
      .catch((e) => (error = String(e)));
    return () => {
      disposed = true;
    };
  });
</script>

<div
  role="region"
  class="review"
  data-position={placement}
  data-palette-positioned={initialHeight > 0}
  style:--palette-start-height={initialHeight + "px"}
  bind:this={surface}
  onkeydowncapture={handleKey}
  aria-label="Terminal review"
>
  {#if error}<p role="alert">{error}</p>{:else if fixture && prefs && view}
    {#snippet actionsBar()}
      <div class="bar-actions" class:reverse={placement === "Right"}>
        <button
          bind:this={activityButton}
          class="icon"
          aria-pressed={panel === "activity"}
          aria-label="Show Activity"
          title={"Show Activity " + hint("show-activity")}
          onclick={() => execute("show-activity")}><WorkspaceIcon name="eye" /></button
        >
        <button
          class="icon"
          aria-label="Command Palette"
          title={"Command Palette " + hint("command-palette")}
          onclick={() => execute("command-palette")}><WorkspaceIcon name="command" /></button
        >
        <button class="icon" aria-label="New Tab" onclick={() => execute("new-tab")}
          ><WorkspaceIcon name="plus" /></button
        >
      </div>
    {/snippet}
    {#snippet rexStrip()}
      <div inert={modal} class="rex-window-strip">
        <MuxWindowHeader
          context={fixture!.context}
          {view}
          {windowId}
          actions={actionsBar}
          fill={!!prefs!.values.fill}
          indicators={!!prefs!.values.indicators}
        >
          {#snippet tabIcon(tab)}
            <TabIcons
              store={fixture!.context.store}
              {session}
              {tab}
              limit={Number(prefs!.values.icons)}
              colored={prefs!.values.color === "Always" ||
                (prefs!.values.color === "Selected tab" && tab.windowId === windowId)}
            />
          {/snippet}
        </MuxWindowHeader>
      </div>
    {/snippet}
    <TerminalShell
      {actionsBar}
      position={placement}
      inert={modal}
      rexStrip={plain ? undefined : rexStrip}
    >
      {#snippet sessionSelector()}<button
          class="session-button"
          aria-label={plain ? "Terminal · Switch to Rex" : view.label + " · Change session"}
          onclick={() => {
            plain ? execute("switch-terminal") : execute("change-session");
          }}
        >
          <WorkspaceIcon name={plain ? "square-terminal" : "gallery-vertical-end"} /><span
            >{plain ? "Terminal" : view.label}</span
          >
        </button>{/snippet}
      {#snippet tabs()}
        {#if sidebarActivity}<Activity
            fixture={fixture!}
            {plain}
            {offline}
            choose={selectTab}
            sidebar
            bind:filter={hostFilter}
          />{:else}
          <div class="review-tabs" class:fill={!!prefs.values.fill} aria-label="Terminal tabs">
            {#if plain}
              {#each Array.from({ length: shellCount }, (_, i) => i + 1) as n}<button
                  class="review-tab"
                  class:active={n === activeShell}
                  aria-pressed={n === activeShell}
                  onclick={() => (activeShell = n)}
                  ><WorkspaceIcon name="terminal" />Shell {n}</button
                >{/each}
            {:else}
              {#each vertical ? Object.values(fixture!.context.store.views) : [view] as group (group.sessionId)}
                {#if !vertical || (group.sessionId === "build" ? "Build server" : "This Mac")
                    .toLowerCase()
                    .includes(hostFilter.trim().toLowerCase())}
                  {#if vertical}<strong class="group-heading">{group.label}</strong>{/if}
                  {#each group.windows as tab (tab.windowId)}
                    <button
                      class="review-tab"
                      class:active={group.sessionId === session && tab.windowId === windowId}
                      aria-pressed={group.sessionId === session && tab.windowId === windowId}
                      onclick={() => selectTab(group.sessionId, tab.windowId)}
                    >
                      <TabIcons
                        store={fixture!.context.store}
                        session={group.sessionId}
                        {tab}
                        limit={Number(prefs.values.icons)}
                        colored={prefs.values.color === "Always" ||
                          (prefs.values.color === "Selected tab" &&
                            group.sessionId === session &&
                            tab.windowId === windowId)}
                      />
                      <span class="tab-label"
                        >{tab.label}{#if vertical}<small
                            >{windowPaneIds(tab).length}
                            {windowPaneIds(tab).length === 1 ? "pane" : "panes"}</small
                          >{/if}</span
                      >
                      {#if prefs.values.indicators}<MuxActivity
                          activity={windowActivity(tab, (id) =>
                            fixture!.context.store.program(group.sessionId, id),
                          ).activity}
                        />{/if}
                    </button>
                  {/each}
                {/if}
              {/each}
            {/if}
          </div>
        {/if}
      {/snippet}
      {#snippet footer()}
        {#if !plain || sidebarActivity}
          {#if filterOpen}<Input
              type="search"
              aria-label="Filter hosts"
              placeholder="Filter hosts"
              bind:value={hostFilter}
            />
          {/if}
          <div class="host-actions">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Filter hosts"
              aria-pressed={filterOpen}
              onclick={() => {
                filterOpen = !filterOpen;
                if (!filterOpen) hostFilter = "";
              }}><WorkspaceIcon name="list-filter" /></Button
            >
            {#if !plain}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="New Session"
                onclick={() => execute("new-session")}><WorkspaceIcon name="plus" /></Button
              ><Button
                variant="ghost"
                size="icon-sm"
                aria-label="Add Remote Host"
                onclick={openHosts}><WorkspaceIcon name="server" /></Button
              >
            {/if}
          </div>{/if}
      {/snippet}

      <div class="review-body" inert={modal || plain} hidden={plain}>
        <MuxWindow
          context={fixture.context}
          provider={fixture.context.store.provider}
          sessionId={session}
          {windowId}>{#snippet header()}{/snippet}</MuxWindow
        >
      </div>
      {#each Array.from({ length: shellCount }, (_, i) => i + 1) as n (n)}
        <div
          class="review-body plain-shell"
          inert={modal || !plain || n !== activeShell}
          hidden={!plain || n !== activeShell}
        >
          <TerminalPanel app={fixture.app} plugin={fixture.plugin} onSessionId={() => {}}
            >{#snippet toolbar()}{/snippet}</TerminalPanel
          >
        </div>
      {/each}
    </TerminalShell>
    {#if modal && panel === "activity"}
      <Popover.Root
        open
        onOpenChange={(value) => {
          if (!value) void close(true);
        }}
      >
        <Popover.Content
          role="dialog"
          aria-label="Activity"
          class="overlay activity-popover"
          portalProps={{ disabled: true }}
          customAnchor={activityButton}
          side={menuSide}
          align="end"
          sideOffset={6}
          collisionBoundary={surface}
          collisionPadding={5}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          <Activity fixture={fixture!} {plain} {offline} choose={selectTab} />
        </Popover.Content>
      </Popover.Root>
    {:else if modal}
      <Dialog.Root
        open
        onOpenChange={(value) => {
          if (!value) void close(true);
        }}
      >
        <Dialog.Content
          class="overlay command-dialog"
          portalProps={{ disabled: true }}
          showCloseButton={false}
          preventScroll={false}
          aria-label="Terminal command palette"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <Dialog.Title class="sr-only">Terminal command palette</Dialog.Title>
          {#if panel === "rename-tab" || panel === "rename-session"}
            <form
              class="rename-command"
              onsubmit={(event) => {
                event.preventDefault();
                void rename();
              }}
            >
              <label class="rename-field">
                <span class="context-chip">{renameLabel}</span>
                <Input
                  aria-label={renameLabel}
                  placeholder={renamePlaceholder}
                  bind:value={renameValue}
                  {@attach autofocus}
                />
              </label>
              <p>Type a new {panel === "rename-tab" ? "tab" : "session"} name</p>
            </form>
          {:else if panel === "binding"}
            <div class="panel-heading"><h2>Change keybinding</h2></div>
            <div class="record">
              <Button variant="outline" {@attach autofocus}
                >Press a shortcut for {actions.find((a) => a.id === bindingId)?.label}</Button
              >
              <Button
                variant="ghost"
                onclick={async () => {
                  await fixture!.app.commands.setHotkeys("terminal:" + bindingId, []);
                  open("palette");
                }}>Remove binding</Button
              >
            </div>
          {:else}
            {#key panel}<Picker
                title={panel === "fonts"
                  ? "Select Terminal Font…"
                  : panel === "sessions"
                    ? "Select Session…"
                    : "Search commands…"}
                contextLabel={panel === "fonts"
                  ? "Terminal Font"
                  : panel === "sessions"
                    ? "Session"
                    : ""}
                group={panel === "fonts" ? "Monospaced Fonts" : ""}
                {choices}
                back={panel === "palette" ? undefined : () => open("palette")}
                rebind={panel === "palette" ? startBinding : undefined}
              />{/key}
          {/if}
        </Dialog.Content></Dialog.Root
      >
    {/if}
  {:else}<span role="status">Opening terminal…</span>{/if}
</div>
