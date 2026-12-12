<script lang="ts">
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { MUX_BRAND_GLYPHS } from "./app-icons";
  import type { MuxAppIcon } from "./app-registry";

  /** A terminal application's bundled icon (LPT-039); decorative. */
  let { icon }: { icon: MuxAppIcon } = $props();
  let glyph = $derived("glyph" in icon ? MUX_BRAND_GLYPHS[icon.glyph] : null);
</script>

{#if glyph}
  <svg
    class="mux-app-icon"
    viewBox={glyph.viewBox}
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    data-testid="mux-app-icon"
    data-icon={"glyph" in icon ? icon.glyph : undefined}
  >
    {#each glyph.paths as path, index (index)}
      <path d={path.d} fill-rule={path.evenOdd ? "evenodd" : undefined} clip-rule={path.evenOdd ? "evenodd" : undefined} />
    {/each}
  </svg>
{:else if "lucide" in icon}
  <span class="mux-app-icon-lucide" data-testid="mux-app-icon" data-icon={icon.lucide}>
    <WorkspaceIcon name={icon.lucide} />
  </span>
{/if}

<style>
  .mux-app-icon {
    display: inline-block;
    flex: none;
    width: var(--ui-workspace-icon-size, 1rem);
    height: var(--ui-workspace-icon-size, 1rem);
  }

  .mux-app-icon-lucide {
    display: inline-flex;
    flex: none;
  }
</style>
