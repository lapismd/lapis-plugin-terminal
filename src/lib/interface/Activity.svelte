<script lang="ts">
  import { Input } from "@lapismd/design-core/shadcn/input";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { onMount, tick } from "svelte";
  import { windowPaneIds } from "../mux/mux-layout";
  import { resolveMuxApp } from "../mux/app-registry";
  import { describeActivity, terminalActivity, compareActivity } from "../mux/program-activity";
  import MuxAppIcon from "../mux/mux-app-icon.svelte";
  import type { MuxTarget } from "../mux/mux-hosts";
  import type { TerminalPreferences } from "./terminal-preferences.svelte";
  let {
    targets,
    prefs,
    plain,
    offline,
    choose,
    sidebar = false,
    filter = $bindable(""),
  }: {
    sidebar?: boolean;
    filter?: string;
    targets: MuxTarget[];
    prefs: TerminalPreferences;
    plain: boolean;
    offline: boolean;
    choose: (session: string, windowId: string, pane: string, target?: MuxTarget) => void;
  } = $props();
  let list: HTMLDivElement;
  onMount(() => {
    if (!sidebar) void tick().then(() => list?.querySelector("button")?.focus());
  });
  function navigate(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...list.querySelectorAll<HTMLButtonElement>("button:enabled")];
    if (!buttons.length) return;
    event.preventDefault();
    const index = buttons.findIndex((button) => button === document.activeElement);
    buttons[
      (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length
    ]?.focus();
  }
  function age(updated: string | undefined) {
    if (!updated) return "";
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(updated)) / 60000));
    if (minutes < 1) return "now";
    if (minutes < 60) return minutes + "m";
    if (minutes < 1440) return Math.floor(minutes / 60) + "h";
    return Math.floor(minutes / 1440) + "d";
  }
  let rows = $derived.by(() => {
    if (plain)
      return [
        {
          session: "plain",
          windowId: "",
          pane: "",
          name: "Shell",
          host: "Terminal",
          target: undefined,
          available: !offline,
          tab: "Terminal",
          sessionLabel: "Terminal",
          updated: undefined,
          activity: terminalActivity(null),
          icon: resolveMuxApp({ version: 1, title: "zsh" }).icon,
        },
      ];
    return targets
      .flatMap((target) => {
        const store = target.workspace.store();
        if (!store) return [];
        return Object.values(store.views).flatMap((view) =>
          view.windows.flatMap((tab) =>
            windowPaneIds(tab).map((pane) => {
              const program = store.program(view.sessionId, pane);
              const app = resolveMuxApp(program);
              const activity = terminalActivity(program);
              return {
                session: view.sessionId,
                windowId: tab.windowId,
                pane,
                name: app.name,
                host: target.label,
                target,
                available: store.client.available,
                tab: tab.label,
                sessionLabel: view.label,
                updated: program?.statuses
                  ?.filter((record) => record.state === activity.state)
                  .map((record) => record.updatedAt)
                  .sort()
                  .at(-1),
                activity,
                icon: app.icon,
              };
            }),
          ),
        );
      })
      .sort((a, b) => compareActivity(b.activity.state, a.activity.state));
  });
  let bySession = $derived(prefs.values.activityGroup === "Session");
  let visible = $derived(
    rows
      .filter(
        (row) =>
          (plain || row.activity.state !== "unknown") &&
          (prefs.values.idle || row.activity.state !== "idle") &&
          [row.host, row.tab, row.name, row.sessionLabel].some((name) =>
            name.toLowerCase().includes(filter.trim().toLowerCase()),
          ),
      )
      .sort((a, b) =>
        bySession
          ? a.host.localeCompare(b.host) ||
            a.sessionLabel.localeCompare(b.sessionLabel) ||
            a.session.localeCompare(b.session)
          : 0,
      ),
  );
</script>

<div class="activity-list" role="region" aria-label="Program activity" bind:this={list}>
  {#if offline}<p class="offline" role="status">Disconnected · Last known activity</p>{/if}
  {#each visible as row, i (JSON.stringify([row.target?.hostId, row.session, row.pane]))}
    {#if !i || (bySession ? row.session !== visible[i - 1]?.session || row.target !== visible[i - 1]?.target : row.activity.state !== visible[i - 1]?.activity.state)}<h3
      >
        {bySession
          ? row.sessionLabel
          : {
              blocked: "Needs attention",
              error: "Error",
              working: "Working",
              done: "Done",
              idle: "Idle",
              unknown: "No reported status",
            }[row.activity.state]}
      </h3>{/if}
    <button
      onkeydown={navigate}
      class="activity-row"
      disabled={!row.available}
      title={row.tab + " · " + row.host + " · " + describeActivity(row.activity)}
      onclick={() => row.available && choose(row.session, row.windowId, row.pane, row.target)}
    >
      <span class="activity-icon"><MuxAppIcon icon={row.icon} /></span>
      <span
        >{row.name}<small
          >{row.sessionLabel}{#if targets.length > 1}
            · {row.host}{/if}</small
        ></span
      >
      <small class="activity-time">{age(row.updated)}</small>
    </button>
  {:else}<p class="nothing">No activity for this host</p>{/each}
</div>
{#if !sidebar}
  <label class="activity-filter">
    <WorkspaceIcon name="list-filter" />
    <Input type="search" aria-label="Filter hosts" placeholder="Filter" bind:value={filter} />
  </label>
{/if}
