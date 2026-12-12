<script lang="ts" module>
  export type Choice = {
    id: string;
    label: string;
    detail?: string;
    searchOnly?: boolean;
    hint?: string;
    next?: boolean;
    action: () => void;
  };
</script>

<script lang="ts">
  import * as CommandView from "@lapismd/design-core/shadcn/command-view";
  import { untrack } from "svelte";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  let {
    title,
    choices,
    back,
    rebind,
    contextLabel,
    group,
  }: {
    title: string;
    contextLabel: string;
    group: string;
    choices: Choice[];
    back?: () => void;
    rebind?: (id: string) => void;
  } = $props();
  let selected = $state(
    untrack(() => choices.find((item) => item.hint === "✓")?.id ?? choices[0]?.id ?? ""),
  );
  let query = $state("");
  const modLabel = /mac/i.test(navigator.platform) ? "⌘" : "Ctrl";
  let input = $state<HTMLInputElement | null>(null);
  $effect(() => {
    input?.focus();
  });
  function key(event: KeyboardEvent) {
    if (
      event.key === "ArrowRight" &&
      !query &&
      choices.find((item) => item.id === selected)?.next
    ) {
      event.preventDefault();
      choices.find((item) => item.id === selected)?.action();
      return;
    }
    if (event.key === "ArrowLeft" && !query && back) {
      event.preventDefault();
      back();
      return;
    }
    if (event.key === "Escape" && query) {
      event.preventDefault();
      event.stopPropagation();
      query = "";
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && selected && rebind) {
      event.preventDefault();
      event.stopPropagation();
      rebind(selected);
    }
  }
</script>

<CommandView.Root bind:value={selected} label={title} onkeydowncapture={key} class="rex-command">
  <CommandView.Input bind:ref={input} bind:value={query} placeholder={title} aria-label={title}>
    {#snippet start()}
      {#if back}<Button
          variant="ghost"
          size="sm"
          class="context-chip"
          aria-label={"Back from " + contextLabel}
          onclick={back}>{contextLabel}</Button
        >
      {:else}<WorkspaceIcon name="search" />{/if}
    {/snippet}
  </CommandView.Input>
  <CommandView.List aria-label="Results">
    <CommandView.Empty>No matching results</CommandView.Empty>
    {#if group || query}<div class="command-group-label">{group || "Commands"}</div>{/if}
    {#each choices.filter((item) => !item.searchOnly || query.trim()) as item (item.id)}
      <CommandView.Item
        class="rex-command-row"
        value={item.id}
        keywords={[item.label, item.detail ?? ""]}
        onSelect={item.action}
      >
        <CommandView.ItemLabel>{item.label}</CommandView.ItemLabel>
        {#if item.detail}<CommandView.ItemDescription>{item.detail}</CommandView.ItemDescription
          >{/if}
        <span class="command-trailing">
          {#if item.hint === "✓"}<WorkspaceIcon
              name="check"
            />{:else if item.hint}<CommandView.Shortcut>{item.hint}</CommandView.Shortcut>{/if}
          {#if item.next}<WorkspaceIcon name="chevron-right" />{/if}
        </span>
      </CommandView.Item>
    {/each}
  </CommandView.List>
  {#if rebind}<CommandView.Footer>
      <span>Change Keybinding <kbd>{modLabel}↩</kbd></span>
      <span>Action <kbd>↩</kbd></span>
    </CommandView.Footer>{/if}
</CommandView.Root>
