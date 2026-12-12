<script lang="ts">
  import type { Snippet } from "svelte";
  import "./terminal-tab-bar.css";
  let {
    label,
    fill = false,
    editing = false,
    leading,
    tabs,
    trailing,
  }: {
    label: string;
    fill?: boolean;
    editing?: boolean;
    leading?: Snippet;
    tabs: Snippet;
    trailing: Snippet;
  } = $props();
</script>

<header class="mux-window-header" data-testid="mux-window-header">
  {@render leading?.()}
  <div class="mux-window-tabs" class:fill role={editing ? "group" : "tablist"} aria-label={label}>
    {@render tabs()}
  </div>
  {@render trailing()}
</header>
