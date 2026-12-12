<script lang="ts">
  import { AppShell, AppShellController } from "@lapismd/design-core/shell";
  import { type Snippet } from "svelte";
  let {
    position,
    inert,
    actionsBar,
    rexStrip,
    tabs,
    sessionSelector,
    footer,
    children,
  }: {
    position: string;
    inert: boolean;
    actionsBar: Snippet;
    rexStrip?: Snippet;
    tabs: Snippet;
    sessionSelector: Snippet;
    footer: Snippet;
    children: Snippet;
  } = $props();
  const controller = new AppShellController({
    leftWidth: 240,
    rightWidth: 240,
    sidebarMinWidth: 148,
    sidebarMaxWidth: 310,
  });
  let side = $derived<"left" | "right">(position === "Right" ? "right" : "left");
  let vertical = $derived(position === "Left" || position === "Right");
</script>

{#snippet sidebar()}
  <AppShell.Sidebar
    {side}
    label="Terminal toolbar"
    closeable
    variant="rail"
    class="vertical"
    {inert}
  >
    <AppShell.Sidebar.Header>
      {#if !controller[side].collapsed}{@render actionsBar()}{/if}
    </AppShell.Sidebar.Header>
    {#if !controller[side].collapsed}
      <AppShell.Sidebar.Body scrollable={false}>{@render tabs()}</AppShell.Sidebar.Body>
      <AppShell.Sidebar.Footer>{@render footer()}</AppShell.Sidebar.Footer>
    {/if}
  </AppShell.Sidebar>
{/snippet}
{#snippet toolbar()}
  <AppShell.Toolbar label="Terminal toolbar" {inert}>
    {#if rexStrip}{@render rexStrip()}{:else}<div class="review-bar">
        {@render sessionSelector()}{@render tabs()}{@render actionsBar()}
      </div>{/if}
  </AppShell.Toolbar>
{/snippet}
{#if position === "Top" && rexStrip}
  {@render rexStrip()}
{:else if position === "Top"}
  <AppShell.Topbar
    aria-label="Terminal toolbar"
    {inert}
    leading={sessionSelector}
    center={tabs}
    trailing={actionsBar}
  />
{:else if vertical}
  {#key side}
    <div class="corner-toggle" data-side={side} data-closed={controller[side].closed} {inert}>
      <AppShell.Sidebar.Toggle
        {side}
        shellController={controller}
        label={controller[side].closed ? "Show terminal sidebar" : "Hide terminal sidebar"}
        onclick={() => {
          if (controller[side].collapsed) controller[side].close();
        }}
      />
    </div>
  {/key}
{/if}
<AppShell.Root {controller} displayMode="desktop" desktopMinMainWidth={100} class="review-shell">
  {#if position === "Left"}{@render sidebar()}{/if}
  <AppShell.Main>
    <AppShell.Body element="div" layout="regions" class="shell-panes"
      >{@render children()}</AppShell.Body
    >
    {#if position === "Bottom"}{@render toolbar()}{/if}
  </AppShell.Main>
  {#if position === "Right"}{@render sidebar()}{/if}
</AppShell.Root>
