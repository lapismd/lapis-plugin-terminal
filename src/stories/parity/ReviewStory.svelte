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
</script>

<CatalogWorkspace title={mode === "terminal" ? "Terminal" : "Rex · Studio"} parity>
  {#snippet children(boot)}<ReviewSurface {boot} {mode} {initial} {offline} {position} />{/snippet}
</CatalogWorkspace>
