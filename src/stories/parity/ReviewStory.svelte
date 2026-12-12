<script lang="ts">
  import CatalogWorkspace from "../CatalogWorkspace.svelte";
  import ReviewSurface, { type ReviewPanel } from "./ReviewSurface.svelte";
  let {
    mode = "rex",
    initial = null,
    offline = false,
    position = "Top",
  }: {
    mode?: "rex" | "terminal";
    initial?: ReviewPanel;
    offline?: boolean;
    position?: "Top" | "Left" | "Right" | "Bottom";
  } = $props();
  let sessionTitle = $state("");
</script>

<CatalogWorkspace title={sessionTitle || (mode === "terminal" ? "Terminal" : "Rex")} parity>
  {#snippet children(boot)}
    <ReviewSurface
      {boot}
      {mode}
      {initial}
      {offline}
      {position}
      onSessionTitle={(title) => (sessionTitle = title)}
    />
  {/snippet}
</CatalogWorkspace>
