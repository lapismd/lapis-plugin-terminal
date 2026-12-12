<script lang="ts">
  import CatalogWorkspace from "./CatalogWorkspace.svelte";
  import MuxAppIcon from "../lib/mux/mux-app-icon.svelte";
  import {
    MUX_APPS,
    MUX_EXECUTABLE_ICON,
    MUX_TERMINAL_ICON,
    type MuxAppIcon as MuxAppIconValue,
    type MuxAppKind,
  } from "../lib/mux/app-registry";

  /** Every registered terminal application's icon, grouped by kind (LPT-039). */
  const KINDS: readonly { kind: MuxAppKind; label: string }[] = [
    { kind: "agent", label: "Coding agents" },
    { kind: "shell", label: "Shells" },
    { kind: "runtime", label: "Runtimes" },
    { kind: "editor", label: "Editors" },
    { kind: "vcs", label: "Version control" },
    { kind: "tool", label: "Tools" },
    { kind: "build", label: "Build tools" },
  ];

  const groups = KINDS.map((group) => ({
    ...group,
    apps: MUX_APPS.filter((app) => app.kind === group.kind),
  })).filter((group) => group.apps.length > 0);

  const fallbacks: readonly { id: string; name: string; detail: string; icon: MuxAppIconValue }[] = [
    { id: "executable", name: "Unknown program", detail: "A known process with no registry entry", icon: MUX_EXECUTABLE_ICON },
    { id: "terminal", name: "Terminal", detail: "No process or title known", icon: MUX_TERMINAL_ICON },
  ];

  function source(icon: MuxAppIconValue): string {
    return "glyph" in icon ? `glyph: ${icon.glyph}` : `lucide: ${icon.lucide}`;
  }
</script>
<CatalogWorkspace title="Application icons">


<div class="gallery" data-testid="mux-app-icon-gallery">
  {#each groups as group (group.kind)}
    <section aria-labelledby={`kind-${group.kind}`}>
      <h2 id={`kind-${group.kind}`}>{group.label}</h2>
      <ul>
        {#each group.apps as app (app.id)}
          <li data-testid="mux-app-icon-entry" data-app-id={app.id}>
            <span class="sizes">
              <span class="size" style="--ui-workspace-icon-size: 0.75rem"><MuxAppIcon icon={app.icon} /></span>
              <span class="size"><MuxAppIcon icon={app.icon} /></span>
              <span class="size" style="--ui-workspace-icon-size: 2rem"><MuxAppIcon icon={app.icon} /></span>
            </span>
            <span class="text">
              <strong>{app.name}</strong>
              <code>{app.id}</code>
              <small>{source(app.icon)}</small>
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  <section aria-labelledby="kind-fallback">
    <h2 id="kind-fallback">Fallbacks</h2>
    <ul>
      {#each fallbacks as entry (entry.id)}
        <li data-testid="mux-app-icon-entry" data-app-id={entry.id}>
          <span class="sizes">
            <span class="size" style="--ui-workspace-icon-size: 0.75rem"><MuxAppIcon icon={entry.icon} /></span>
            <span class="size"><MuxAppIcon icon={entry.icon} /></span>
            <span class="size" style="--ui-workspace-icon-size: 2rem"><MuxAppIcon icon={entry.icon} /></span>
          </span>
          <span class="text">
            <strong>{entry.name}</strong>
            <code>{entry.id}</code>
            <small>{entry.detail}</small>
          </span>
        </li>
      {/each}
    </ul>
  </section>
</div>


</CatalogWorkspace>
<style>
  .gallery {
    display: grid;
    gap: 1.5rem;
    padding: 1.5rem;
    color: var(--ui-workspace-view-foreground);
    background: var(--ui-workspace-view-background);
    font-size: 0.875rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--ui-workspace-muted-foreground);
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--ui-workspace-border);
    border-radius: 0.5rem;
  }

  .sizes {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    width: 4.5rem;
  }

  .size {
    display: inline-flex;
  }

  .text {
    display: grid;
    min-width: 0;
  }

  code,
  small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ui-workspace-muted-foreground);
  }

  code {
    font-size: 0.75rem;
  }

  small {
    font-size: 0.6875rem;
  }
</style>
