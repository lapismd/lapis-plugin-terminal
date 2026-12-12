<script lang="ts" module>
  export type TerminalPanelName =
    | "palette"
    | "page"
    | "fonts"
    | "cursor"
    | "sessions"
    | "move-session"
    | "activity"
    | "binding"
    | "rename-tab"
    | "close-tab"
    | "rename-session"
    | null;
</script>

<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Hotkey, WorkspaceLeaf } from "@lapis-notes/api";
  import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
  import { createSubscriber } from "svelte/reactivity";
  import type { MuxWindowView } from "../mux/mux-window-view";
  import type { TerminalView } from "../terminal-view";
  import type { App } from "@lapis-notes/api";
  import type { TerminalPlugin } from "../terminal-plugin";
  import type { TerminalMuxPlugin } from "../terminal-mux-plugin";
  import type { MuxRenderContext } from "../mux/mux-render-context";
  import {
    muxTargets,
    muxSessionChoices,
    type MuxSessionChoice,
    type MuxTarget,
  } from "../mux/mux-hosts";
  import { interfaceCommands } from "./terminal-interface";
  import { Input } from "@lapismd/design-core/shadcn/input";
  import * as InputGroup from "@lapismd/design-core/shadcn/input-group";
  import * as Dialog from "@lapismd/design-core/shadcn/dialog";
  import * as Popover from "@lapismd/design-core/shadcn/popover";
  import { REX_HOSTS_SECTION_ID } from "../register-rex-hosts-settings";
  import TerminalTabBar from "./TerminalTabBar.svelte";
  import TerminalTab from "./TerminalTab.svelte";
  import PaneCloseButton from "../mux/pane-close-button.svelte";
  import TerminalShell from "./TerminalShell.svelte";
  import { windowPaneIds } from "../mux/mux-layout";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import MuxWindowHeader from "../mux/mux-window-header.svelte";
  import MuxWindow from "../mux/mux-window.svelte";
  import ShellTabPanel from "./ShellTabPanel.svelte";
  import MuxActivity from "../mux/mux-activity.svelte";
  import { windowActivity } from "../mux/program-activity";

  import Picker, { type Choice } from "./Picker.svelte";
  import TabIcons from "./TabIcons.svelte";
  import ActivityFilter from "./ActivityFilter.svelte";
  import Activity from "./Activity.svelte";
  import { cursorStyles, fonts, placements } from "./terminal-preferences.svelte";
  import "./terminal.css";

  let {
    plugin,
    leaf,
    context = null,
    session = "",
    windowId = "",
    provider = "",
    plainPanel,
    hostId,
  }: {
    plugin: TerminalPlugin | TerminalMuxPlugin;
    leaf: WorkspaceLeaf;
    context?: MuxRenderContext | null;
    provider?: string;
    hostId?: string;
    session?: string;
    windowId?: string;
    plainPanel?: { app: App; plugin: TerminalPlugin; view: TerminalView };
  } = $props();
  let plain = $derived(Boolean(plainPanel));
  let offline = $derived(plain ? !plugin.sessions.available : !context?.store.client.available);
  let view = $derived(context?.store.view(session));
  let prefs = $derived(plugin.terminalUI.preferences);
  const observeLayout = createSubscriber((update) => {
    const ref = plugin.app.workspace.on("layout-change", update);
    return () => plugin.app.workspace.offref(ref);
  });
  let shells = $derived.by(() => {
    observeLayout();
    if (!plainPanel) return [];
    const owner = plainPanel.view;
    const local = owner.tabs.items.map((tab) => ({
      id: leaf.id + "/" + tab.number,
      label: "Terminal " + tab.number,
      selected: owner.tabs.selected === tab.number,
      select: () => owner.selectTab(tab),
      close: () => owner.closeTab(tab),
    }));
    if (!prefs.values.workspaceTabs) return local;
    return [
      ...local,
      ...plugin.app.workspace
        .getLeavesOfType("terminal")
        .filter((item) => item !== leaf)
        .map((item) => ({
          id: item.id,
          label: item.getDisplayText(),
          selected: false,
          select: () => void plugin.app.workspace.revealLeaf(item),
          close: () => item.detach(),
        })),
    ];
  });
  let surface = $state<HTMLElement>();
  let panel = $state<TerminalPanelName>(null);
  let listedSessions = $state.raw<MuxSessionChoice[]>([]);
  let targets = $state.raw<MuxTarget[]>([]);
  let hostLabel = $derived(targets.find((target) => target.hostId === hostId)?.label ?? hostId);
  let activityTargets = $derived(
    plain
      ? []
      : targets.some((target) => target.workspace === plugin.muxFor(hostId))
        ? targets
        : [
            {
              workspace: plugin.muxFor(hostId),
              hostId: hostId ?? null,
              label: hostId || "Server Rex",
            },
            ...targets,
          ],
  );
  $effect(() => {
    if (panel === "move-session") {
      const client = context?.store.client;
      const workspace = plugin.muxFor(hostId);
      let current = true;
      listedSessions = [];
      void client?.listSessions().then((entries) => {
        if (current) listedSessions = entries.filter((item) => item.sessionId !== session).map((item) => ({
          target: { hostId: hostId ?? null, label: "", workspace }, session: item,
        }));
      }).catch(report);
      return () => { current = false; };
    }
    if (plain || !(panel === "activity" || panel === "palette" || panel === "sessions" || vertical))
      return;
    let current = true;
    const listSessions = panel === "palette" || panel === "sessions";
    void muxTargets(plugin)
      .then(async (result) => {
        if (!current) return;
        targets = result;
        if (listSessions) {
          const sessions = await muxSessionChoices(result);
          if (current) listedSessions = sessions;
        }
      })
      .catch(report);
    return () => {
      current = false;
    };
  });
  let placement = $derived(String(prefs.values.placement));
  let hostFilter = $state("");

  let vertical = $derived(placement === "Left" || placement === "Right");
  let activityQuery = $state("");
  let hostMode = $state("all");
  let excludedHosts = $state<(string | null)[]>([]);
  let activityHosts = $derived(
    plain
      ? [{ id: null, label: "Terminal", online: !offline }]
      : activityTargets.map((t) => ({
          id: t.hostId,
          label: t.label,
          online: t.workspace.available,
        })),
  );
  function includesHost(id: string | null) {
    return hostMode === "online"
      ? activityHosts.some((host) => host.id === id && host.online)
      : !excludedHosts.includes(id);
  }
  let filterOpen = $state(false);
  let sidebarActivity = $derived(vertical && panel === "activity");
  let modal = $derived(!!panel && !sidebarActivity);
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
  let draftBinding = $state<Hotkey | null>(null);
  let recorder = $state<HTMLButtonElement | null>(null);
  let savingBinding = $state(false);
  let previous: HTMLElement | null = null;
  const mac = /mac/i.test(navigator.platform);
  function formatBinding(binding: Hotkey) {
    const key = binding.key === " " ? "Space" : binding.key;
    const labels = {
      Mod: mac ? "⌘" : "Ctrl+",
      Ctrl: "Ctrl+",
      Meta: mac ? "⌘" : "Meta+",
      Alt: "Alt+",
      Shift: mac ? "⇧" : "Shift+",
    };
    return binding.modifiers.map((modifier) => labels[modifier]).join("") +
      (key.length === 1 ? key.toUpperCase() : key);
  }
  function hint(id: string) {
    return plugin.app.commands
      .getEffectiveHotkeys(plugin.id + ":" + id)
      .map(formatBinding)
      .join(" / ");
  }
  function open(next: TerminalPanelName) {
    if (commandOpen && !initialHeight) {
      initialHeight = surface?.querySelector<HTMLElement>(".command-dialog")?.offsetHeight ?? 0;
    }
    if (next !== "close-tab") pendingClose = null;
    if (!panel)
      previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (next === "page") {
      panel = null;
      plugin.terminalUI.openSettings();
      return;
    }
    if (next === "rename-tab" || next === "rename-session") renameValue = "";
    panel = next;
  }
  async function close(focusPane = false) {
    panel = null;
    pendingClose = null;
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
    if (enabled(id)) void run(id).catch(report);
  }
  function report(error: unknown) {
    plugin.app.notifications.notify({
      title: plain ? "Terminal" : "Rex",
      severity: "error",
      message: String(error),
      source: plugin.id,
    });
  }
  async function selectTab(s: string, id: string, pane?: string, target?: MuxTarget) {
    await close();
    if (plain) {
      shells.find((tab) => tab.id === id)?.select();
      return;
    }
    if (!context) return;
    const workspace = target?.workspace ?? plugin.muxFor(hostId);
    if (!workspace.available) return;
    if (pane) await workspace.mux?.focusPane({ sessionId: s, paneId: pane });
    await workspace.revealWindow(s, id, leaf.view as MuxWindowView);
  }
  async function rename() {
    if (!renameValue.trim() || !context) return;
    if (panel === "rename-tab")
      await context.store.client.renameWindow?.({
        sessionId: session,
        windowId,
        label: renameValue,
      });
    else await context.store.client.renameSession?.({ sessionId: session, label: renameValue });
    await close(true);
  }
  function openHosts() {
    panel = null;
    getWorkspaceHostBinding(plugin.app.workspace).controller.settings.open({
      sectionId: REX_HOSTS_SECTION_ID,
    });
  }
  let pendingClose = $state<(() => Promise<void> | void) | null>(null);
  function currentTabClose() {
    if (plain) return shells.find((tab) => tab.selected)?.close;
    const store = context?.store;
    const request = { sessionId: session, windowId };
    if (store && view?.windows.some((tab) => tab.windowId === windowId))
      return async () => { await store.command(request.sessionId, (client) => client.closeWindow(request)); };
  }
  async function navigateTab(offset: number) {
    const tabs = plain ? shells : view?.windows.map((tab) => ({
      selected: tab.windowId === windowId,
      select: () => context?.revealWindow?.(session, tab.windowId),
    }));
    if (!tabs?.length) return;
    const index = tabs.findIndex((tab) => tab.selected);
    if (index < 0) return;
    const next = tabs[(index + offset + tabs.length) % tabs.length]!;
    await close();
    await next.select();
  }
  async function transfer(destination: string) {
    const origin = leaf.view as MuxWindowView;
    const workspace = plugin.muxFor(hostId);
    await close();
    await workspace.transferWindow(origin, destination);
  }
  async function navigateSession(offset: number) {
    if (!context) return;
    const sessions = await context.store.client.listSessions();
    const index = sessions.findIndex((entry) => entry.sessionId === session);
    if (index < 0) return;
    const next = sessions[(index + offset + sessions.length) % sessions.length]!;
    await close();
    if (next.sessionId !== session) await context.attachSession?.(next.sessionId);
  }
  function enabled(id: string) {
    const cmd = interfaceCommands.find((item) => item.id === id);
    if (!cmd || (cmd.rex && (plain || offline || !view))) return false;
    if (id.startsWith("move-tab-")) {
      if (!context?.store.client.moveWindow || !view) return false;
      const index = view.windows.findIndex((tab) => tab.windowId === windowId);
      if (id === "move-tab-left") return index > 0;
      if (id === "move-tab-right") return index >= 0 && index < view.windows.length - 1;
      return index >= 0;
    }
    if (id === "close-tab") return (plain || !offline) && !!currentTabClose();
    if (id === "previous-tab" || id === "next-tab")
      return plain ? shells.length > 1 : !offline && (view?.windows.length ?? 0) > 1;
    if (id === "new-tab" && !plain && offline) return false;
    if (id === "rename-tab") return !!context?.store.client.renameWindow;
    if (id === "rename-session") return !!context?.store.client.renameSession;
    if (id === "switch-terminal")
      return (
        "openTerminal" in plugin &&
        Boolean(plugin.app.commands.getCommand(plugin.id + ":switch-terminal")) &&
        !plain
      );
    if (id === "remote-host") return !!plugin.sessions.mux?.hosts;
    return true;
  }
  async function run(id: string) {
    switch (id) {
      case "command-palette":
        open("palette");
        break;
      case "move-tab-left":
      case "move-tab-right": {
        if (!view || !context?.store.client.moveWindow) break;
        const index = view.windows.findIndex((tab) => tab.windowId === windowId);
        const anchor = view.windows[index + (id === "move-tab-left" ? -1 : 2)];
        await context.store.client.moveWindow({ sessionId: session, windowId, toSessionId: session, beforeWindowId: anchor?.windowId });
        await close(true);
        break;
      }
      case "move-tab-to-session":
        open("move-session");
        break;
      case "move-tab-to-previous-session":
      case "move-tab-to-next-session": {
        if (!context) break;
        const entries = await context.store.client.listSessions();
        const index = entries.findIndex((entry) => entry.sessionId === session);
        if (index < 0 || entries.length < 2) break;
        const delta = id === "move-tab-to-next-session" ? 1 : -1;
        await transfer(entries[(index + delta + entries.length) % entries.length]!.sessionId);
        break;
      }
      case "change-session":
        open("sessions");
        break;
      case "rename-session":
      case "rename-tab":
        open(id);
        break;
      case "remote-host":
        openHosts();
        break;
      case "new-session":
        await close();
        await context?.createSession?.();
        break;
      case "previous-tab":
      case "next-tab":
        await navigateTab(id === "next-tab" ? 1 : -1);
        break;
      case "previous-session":
      case "next-session":
        await navigateSession(id === "next-session" ? 1 : -1);
        break;
      case "close-tab": {
        if (panel === "close-tab") break;
        const action = currentTabClose();
        if (!action) break;
        if (prefs.values.confirmTabClose) {
          pendingClose = action;
          open("close-tab");
        } else {
          await close();
          await action();
        }
        break;
      }
      case "new-tab":
        await close();
        if (plainPanel) {
          if (prefs.values.workspaceTabs) await plainPanel.plugin.createTerminal(leaf);
          else plainPanel.view.addTab();
        } else if (context) {
          const result = await context.store.client.newWindow({ sessionId: session });
          await context.revealWindow?.(session, result.windowId);
        }
        break;
      case "show-activity":
        if (panel === "activity") await close();
        else open("activity");
        break;
      case "change-cursor":
        open("cursor");
        break;
      case "change-font":
        open("fonts");
        break;
      case "increase-font":
      case "decrease-font":
      case "reset-font":
        await prefs.set(
          "size",
          id === "reset-font"
            ? prefs.defaultSize
            : Number(prefs.values.size) + (id === "increase-font" ? 1 : -1),
        );
        await close(true);
        break;
      case "plugin-settings":
        open("page");
        break;
      case "switch-terminal":
        if ("openTerminal" in plugin) {
          await close();
          await plugin.openTerminal();
        }
        break;
      case "group-activity-session":
      case "group-activity-status":
        await prefs.set("activityGroup", id.endsWith("session") ? "Session" : "Priority");
        open("activity");
        break;
      default: {
        const target = placements.find((p) => id === "tabs-" + p.command);
        if (target) {
          await prefs.set("placement", target.position);
          await close(true);
        }
      }
    }
  }
  let choices: Choice[] = $derived.by(() => {
    if (panel === "fonts" || panel === "cursor") {
      const field = panel === "cursor" ? "cursorStyle" : "family";
      return (panel === "cursor" ? cursorStyles : fonts).map((label) => ({
        id: label,
        label,
        hint: prefs.values[field] === label ? "✓" : "",
        action: () => {
          void prefs.set(field, label).catch(report);
          void close(true);
        },
      }));
    }
    if (panel === "close-tab") return [{
      id: "confirm-close-tab",
      label: "Confirm Close Tab",
      action: () => {
        const action = pendingClose;
        pendingClose = null;
        void close().then(() => action?.()).catch(report);
      },
    }];
    if (panel === "move-session") return listedSessions.map(({session: item}) => ({
      id: item.sessionId, label: item.label || item.sessionId,
      action: () => void transfer(item.sessionId).catch(report),
    }));
    const sessions = listedSessions.map(({ target, session: item }) => ({
      id: JSON.stringify(["session", target.hostId, item.sessionId]),
      searchOnly: panel !== "sessions",
      label: item.label || item.sessionId,
      detail: target.label,
      action: () => {
        void close();
        void target.workspace
          .attachSession(item.sessionId, leaf.view as MuxWindowView)
          .catch(report);
      },
    }));
    if (panel === "sessions") return sessions;
    const windows = plain
      ? shells.map((tab) => ({
          id: JSON.stringify(["shell", tab.id]),
          label: tab.label,
          searchOnly: true,
          action: () => void selectTab("", tab.id).catch(report),
        }))
      : activityTargets.flatMap((target) =>
          Object.values(target.workspace.store()?.views ?? {}).flatMap((v) =>
            v.windows.map((w) => ({
              id: JSON.stringify([target.hostId, v.sessionId, w.windowId]),
              label: w.label,
              detail: v.label + " · " + target.label,
              searchOnly: true,
              action: () =>
                void selectTab(v.sessionId, w.windowId, undefined, target).catch(report),
            })),
          ),
        );
    const commands = interfaceCommands
      .filter((a) => a.id !== "command-palette" && enabled(a.id))
      .map((a) => ({
        id: a.id,
        label: a.id === "switch-terminal" ? "Switch to Terminal" : a.label,
        hint: hint(a.id),
        next: a.next,
        action: () => execute(a.id),
      }));
    return [...commands, ...sessions, ...windows];
  });
  function startBinding(id: string) {
    if (!interfaceCommands.some((a) => a.id === id)) return;
    bindingId = id;
    draftBinding = null;
    open("binding");
  }
  async function saveBinding(bindings: Hotkey[]) {
    if (savingBinding) return;
    const target = recorder;
    savingBinding = true;
    try {
      await plugin.app.commands.setHotkeys(plugin.id + ":" + bindingId, bindings);
      if (target === recorder) open("palette");
    } catch (error) {
      report(error);
    } finally {
      savingBinding = false;
    }
  }
  function capture(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (!savingBinding) open("palette");
      return;
    }
    if (event.target !== recorder) return;
    if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (savingBinding || event.repeat) return;
    const modifiers: Hotkey["modifiers"] = [];
    if (event.ctrlKey) modifiers.push(mac ? "Ctrl" : "Mod");
    if (event.metaKey) modifiers.push(mac ? "Mod" : "Meta");
    if (event.altKey) modifiers.push("Alt");
    if (event.shiftKey) modifiers.push("Shift");
    if (!modifiers.length && event.key === "Enter" && draftBinding) {
      void saveBinding([draftBinding]);
    } else if (!["Meta", "OS", "Control", "Alt", "Shift"].includes(event.key)) {
      draftBinding = { modifiers, key: event.key };
    }
  }
  function handleKey(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented) return;
    if (panel === "binding") {
      capture(event);
      return;
    }
    if (
      panel &&
      event.key === "Escape" &&
      event.target instanceof HTMLInputElement &&
      event.target.value &&
      ["palette", "fonts", "cursor", "sessions", "move-session"].includes(panel)
    )
      return;
    if (panel && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (
        panel === "fonts" ||
        panel === "cursor" ||
        panel === "sessions" ||
        panel === "move-session" ||
        panel === "close-tab" ||
        panel === "rename-tab" ||
        panel === "rename-session"
      )
        open("palette");
      else void close(true);
    } else if (panel !== "page" && (event.metaKey || event.ctrlKey || event.altKey)) {
      if (panel === "palette" && event.key === "Enter") return;
      plugin.app.keymap.handleEvent(event);
    }
  }
  function autofocus(node: HTMLElement) {
    void tick().then(() => node.focus());
  }
  onMount(() => {
    return plugin.terminalUI.attach({
      element: surface!,
      leaf,
      run(id, checking) {
        if (!enabled(id)) return false;
        if (!checking) void run(id).catch(report);
        return true;
      },
    });
  });
</script>

<div
  role="region"
  class="terminal-workspace"
  data-smoothing={prefs.values.smoothing}
  data-position={placement}
  data-palette-positioned={initialHeight > 0}
  style:--palette-start-height={initialHeight + "px"}
  bind:this={surface}
  onkeydowncapture={handleKey}
  aria-label="Terminal workspace"
>
  {#if plain || (context && view && context.store.provider === provider)}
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
        <button
          class="icon"
          aria-label={plain ? "New Terminal" : "New Tab"}
          disabled={!enabled("new-tab")}
          onclick={() => execute("new-tab")}><WorkspaceIcon name="plus" /></button
        >
      </div>
    {/snippet}
    {#snippet activityFilter()}
      <ActivityFilter
        {prefs}
        hosts={activityHosts}
        bind:filter={activityQuery}
        bind:mode={hostMode}
        bind:excluded={excludedHosts}
        {report}
      />
    {/snippet}
    {#snippet horizontalStrip()}
      {#if plainPanel}
        <div class="rex-window-strip" inert={modal}>
          <TerminalTabBar label="Terminal windows" fill={!!prefs.values.fill} trailing={actionsBar}>
            {#snippet tabs()}
              {#each shells as item (item.id)}
                <TerminalTab
                  id={item.id}
                  label={item.label}
                  selected={item.selected}
                  select={item.select}
                  confirmClose={!!prefs.values.confirmTabClose}
                  close={item.close}
                >
                  {#snippet icon()}{#if Number(prefs.values.icons) > 0}<span
                        class="tiles"
                        class:mono={prefs.values.color === "Never" ||
                          (prefs.values.color === "Selected tab" && !item.selected)}
                        aria-hidden="true"
                        ><span class="tile"><WorkspaceIcon name="terminal" /></span></span
                      >{/if}{/snippet}
                </TerminalTab>
              {/each}
            {/snippet}
          </TerminalTabBar>
        </div>
      {:else if view && context}
        <div inert={modal} class="rex-window-strip">
          <MuxWindowHeader
            {context}
            {view}
            {windowId}
            confirmTabClose={!!prefs.values.confirmTabClose}
            actions={actionsBar}
            fill={!!prefs!.values.fill}
            indicators={!!prefs!.values.indicators}
          >
            {#snippet tabIcon(tab)}
              <TabIcons
                store={context!.store}
                {session}
                {tab}
                limit={Number(prefs!.values.icons)}
                colored={prefs!.values.color === "Always" ||
                  (prefs!.values.color === "Selected tab" && tab.windowId === windowId)}
              />
            {/snippet}
          </MuxWindowHeader>
        </div>
      {/if}
    {/snippet}
    <TerminalShell {actionsBar} position={placement} inert={modal} {horizontalStrip}>
      {#snippet tabs()}
        {#if sidebarActivity}<Activity
            targets={activityTargets}
            {prefs}
            shells={plain ? shells : undefined}
            {offline}
            choose={(...args) => void selectTab(...args).catch(report)}
            sidebar
            filter={activityQuery}
            {includesHost}
          />{:else}
          <div class="terminal-tabs" class:fill={!!prefs.values.fill} aria-label="Terminal tabs">
            {#if plain}
              {#each shells as item (item.id)}
                <button
                  class="terminal-tab"
                  class:active={item.selected}
                  aria-pressed={item.selected}
                  onclick={item.select}
                >
                  <WorkspaceIcon name="terminal" />{item.label}
                </button>
              {/each}
            {:else}
              {#each vertical ? Object.values(context!.store.views) : view ? [view] : [] as group (group.sessionId)}
                {#if !vertical || (group.label + " " + (hostLabel || hostId || "Server Rex"))
                    .toLowerCase()
                    .includes(hostFilter.trim().toLowerCase())}
                  {#if vertical}<strong class="group-heading">{group.label}</strong>{/if}
                  {#each group.windows as tab (tab.windowId)}
                    <button
                      class="terminal-tab"
                      class:active={group.sessionId === session && tab.windowId === windowId}
                      aria-pressed={group.sessionId === session && tab.windowId === windowId}
                      onclick={() => selectTab(group.sessionId, tab.windowId)}
                    >
                      <TabIcons
                        store={context!.store}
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
                            context!.store.program(group.sessionId, id),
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
          {#if sidebarActivity}{@render activityFilter()}{:else if filterOpen}<Input
              type="search"
              aria-label="Filter hosts"
              placeholder="Filter hosts"
              bind:value={hostFilter}
            />
          {/if}
          <div class="host-actions">
            {#if !sidebarActivity}<Button
                variant="ghost"
                size="icon-sm"
                aria-label="Filter hosts"
                aria-pressed={filterOpen}
                onclick={() => {
                  filterOpen = !filterOpen;
                  if (!filterOpen) hostFilter = "";
                }}><WorkspaceIcon name="list-filter" /></Button
              >{/if}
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

      {#if plainPanel}
        {#each plainPanel.view.tabs.items as tab (tab.owner)}
          <div
            class="terminal-body plain-shell terminal-pane-card"
            hidden={tab.number !== plainPanel.view.tabs.selected}
            inert={modal || tab.number !== plainPanel.view.tabs.selected}
            role="group"
            aria-label={"Terminal " + tab.number}
          >
            <div class="terminal-pane-heading mux-pane-header">
              <WorkspaceIcon name="terminal" /><span class="plain-pane-title"
                >Terminal {tab.number}</span
              >
              <PaneCloseButton
                confirm={!!prefs.values.confirmClose}
                lastPane
                onclose={() => plainPanel!.view.closeTab(tab)}
              />
            </div>
            <ShellTabPanel
              app={plainPanel.app}
              plugin={plainPanel.plugin}
              {tab}
              changed={plainPanel.view.saveTabs}
              exit={() => plainPanel!.view.closeTab(tab)}
            />
          </div>
        {/each}
      {:else}
        <div class="terminal-body" inert={modal}>
          <MuxWindow {context} {provider} sessionId={session} {windowId}
            >{#snippet header()}{/snippet}</MuxWindow
          >
        </div>
      {/if}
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
          <Activity
            targets={activityTargets}
            {prefs}
            shells={plain ? shells : undefined}
            {offline}
            choose={(...args) => void selectTab(...args).catch(report)}
            filter={activityQuery}
            {includesHost}
          />
          {@render activityFilter()}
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
                void rename().catch(report);
              }}
            >
              <div class="rename-field">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="context-chip"
                  aria-label={"Back from " + renameLabel}
                  onclick={() => open("palette")}>{renameLabel}</Button
                >
                <Input
                  aria-label={renameLabel}
                  placeholder={renamePlaceholder}
                  bind:value={renameValue}
                  {@attach autofocus}
                />
              </div>
              <p>Type a new {panel === "rename-tab" ? "tab" : "session"} name</p>
            </form>
          {:else if panel === "binding"}
            {@const label = interfaceCommands.find((command) => command.id === bindingId)?.label}
            {@const current = hint(bindingId)}
            <div class="panel-heading"><h2>Change keybinding</h2></div>
            <div class="binding-editor">
              <InputGroup.Root class="binding-field" aria-label={label}>
                <WorkspaceIcon name="keyboard" />
                <span>{label}</span>
                <Button
                  size="sm"
                  bind:ref={recorder}
                  {@attach autofocus}
                  aria-label={draftBinding ? "Shortcut: " + formatBinding(draftBinding) : "Press hotkey for " + label}
                >{draftBinding ? formatBinding(draftBinding) : "Press hotkey"}</Button>
              </InputGroup.Root>
              <div>Current bindings <span>{current || "None"}</span></div>
              <div class="binding-actions">
                <Button size="sm" variant="secondary"
                  disabled={!draftBinding || savingBinding}
                  onclick={() => draftBinding && saveBinding([draftBinding])}>Save binding</Button>
                <Button variant="ghost" size="sm" disabled={savingBinding}
                  onclick={() => open("palette")}>Cancel</Button>
                <Button variant="ghost" size="icon-sm" aria-label="Remove binding" title="Remove binding"
                  disabled={!current || savingBinding} onclick={() => saveBinding([])}>
                  <WorkspaceIcon name="trash-2" />
                </Button>
              </div>
            </div>
          {:else}
            {#key panel}<Picker
                title={panel === "cursor"
                  ? "Select Cursor Style…"
                  : panel === "fonts"
                    ? "Select Terminal Font…"
                    : panel === "sessions" || panel === "move-session"
                      ? "Select Session…"
                      : "Search commands…"}
                contextLabel={panel === "move-session" ? "Move Tab to Session" : panel === "close-tab" ? "Close Tab" : panel === "cursor"
                  ? "Cursor Style"
                  : panel === "fonts"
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
  {:else}<MuxWindow {context} {provider} sessionId={session} {windowId} />{/if}
</div>
