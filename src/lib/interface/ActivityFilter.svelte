<script lang="ts">
  import * as Menu from "@lapismd/design-core/shadcn/dropdown-menu";
  import { Input } from "@lapismd/design-core/shadcn/input";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import type { TerminalPreferences } from "./terminal-preferences.svelte";

  let {
    prefs,
    hosts,
    filter = $bindable(""),
    mode = $bindable("all"),
    excluded = $bindable([]),
    report,
  }: {
    prefs: TerminalPreferences;
    hosts: { id: string | null; label: string; online: boolean }[];
    filter?: string;
    mode?: string;
    excluded?: (string | null)[];
    report: (error: unknown) => void;
  } = $props();

  function selectHost(id: string | null, checked: boolean) {
    const hidden =
      mode === "online" ? hosts.filter((host) => !host.online).map((host) => host.id) : excluded;
    excluded = checked ? hidden.filter((item) => item !== id) : [...hidden, id];
    mode = excluded.length ? "custom" : "all";
  }
</script>

<div class="activity-filter">
  <Menu.Root>
    <Menu.Trigger
      class="icon activity-filter-trigger"
      aria-label="Filter Hosts"
      title="Filter Hosts"
    >
      <WorkspaceIcon name="list-filter" />
    </Menu.Trigger>
    <Menu.Content
      aria-label="Activity filter options"
      side="top"
      align="start"
      class="activity-filter-options"
    >
      <Menu.RadioGroup
        value={mode}
        onValueChange={(value) => {
          mode = value;
          excluded = [];
        }}
      >
        <Menu.RadioItem value="all"><WorkspaceIcon name="layers" />All Hosts</Menu.RadioItem>
        <Menu.RadioItem value="online"><WorkspaceIcon name="activity" />Online Hosts</Menu.RadioItem
        >
      </Menu.RadioGroup>
      <Menu.Separator />
      {#each hosts as host (host.id)}
        <Menu.CheckboxItem
          checked={mode === "online" ? host.online : !excluded.includes(host.id)}
          onCheckedChange={(checked) => selectHost(host.id, checked)}
          ><WorkspaceIcon name="laptop" /><span class="host-name" title={host.label}
            >{host.label}</span
          ></Menu.CheckboxItem
        >
      {/each}
      <Menu.Separator />
      <Menu.CheckboxItem
        checked={!!prefs.values.idle}
        onCheckedChange={(value) => void prefs.set("idle", value).catch(report)}
      >
        <WorkspaceIcon name="moon" />Show Idle Processes
      </Menu.CheckboxItem>
      <Menu.Separator />
      <Menu.RadioGroup
        value={String(prefs.values.activityGroup)}
        onValueChange={(value) => void prefs.set("activityGroup", value).catch(report)}
      >
        <Menu.RadioItem value="Session"
          ><WorkspaceIcon name="layers" />Group by Session</Menu.RadioItem
        >
        <Menu.RadioItem value="Priority"
          ><WorkspaceIcon name="flag" />Group by Priority</Menu.RadioItem
        >
      </Menu.RadioGroup>
    </Menu.Content>
  </Menu.Root>
  <Input type="search" aria-label="Filter hosts" placeholder="Filter" bind:value={filter} />
</div>

<style>
  :global(.activity-filter-options) {
    width: max-content;
    min-width: min(270px, calc(100vw - 16px));
    max-width: calc(100vw - 16px);
    white-space: nowrap;
  }
  .host-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
