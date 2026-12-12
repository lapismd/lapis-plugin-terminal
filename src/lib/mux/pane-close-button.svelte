<script lang="ts">
  import { Button } from "@lapismd/design-core/shadcn/button";
  import * as Tooltip from "@lapismd/design-core/shadcn/tooltip";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { onDestroy } from "svelte";

  let { confirm, lastPane, onclose }: { confirm: boolean; lastPane: boolean; onclose: () => void } =
    $props();
  let armed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const label = $derived(lastPane ? "Close window" : "Close pane");
  const instruction = $derived(
    lastPane ? "Click again to close this window" : "Click again to close this pane",
  );
  function cancel() {
    clearTimeout(timer);
    armed = false;
  }
  let button = $state<HTMLButtonElement | null>(null);
  $effect(() => {
    if (!armed || !button) return;
    const doc = button.ownerDocument;
    const outside = (event: PointerEvent) => {
      if (!event.composedPath().includes(button!)) cancel();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Tab") cancel();
    };
    doc.addEventListener("pointerdown", outside, true);
    doc.addEventListener("keydown", keyboard, true);
    return () => {
      doc.removeEventListener("pointerdown", outside, true);
      doc.removeEventListener("keydown", keyboard, true);
    };
  });
  function activate(event: MouseEvent) {
    if (confirm && !armed) {
      (event.currentTarget as HTMLButtonElement).focus();
      armed = true;
      timer = setTimeout(cancel, 4000);
      return;
    }
    cancel();
    onclose();
  }
  onDestroy(() => clearTimeout(timer));
</script>

<Tooltip.Provider>
  <Tooltip.Root open={armed}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          bind:ref={button}
          class="pane-close"
          variant={armed ? "destructive" : "ghost"}
          size="icon-sm"
          aria-label={armed ? instruction : label}
          data-armed={armed}
          onclick={activate}
          onkeydown={(e) => {
            if (e.key === "Escape") cancel();
            if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
          }}
        >
          <WorkspaceIcon name="x" />
        </Button>
      {/snippet}
    </Tooltip.Trigger>
    {#if armed}<Tooltip.Content side="top" sideOffset={4}>{instruction}</Tooltip.Content>{/if}
  </Tooltip.Root>
</Tooltip.Provider>

<style>
  :global(.pane-close) {
    width: 24px;
    height: 24px;
    --ui-workspace-icon-size: 15px;
  }
  :global(.pane-close[data-armed="true"]) {
    background: #ad2323;
    color: white;
  }
</style>
