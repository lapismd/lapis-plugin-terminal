<script lang="ts">
  import * as Tooltip from "@lapismd/design-core/shadcn/tooltip";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { onDestroy } from "svelte";

  let {
    confirm, lastPane, onclose, tabButton, armed = $bindable(false),
  }: {
    confirm: boolean;
    lastPane: boolean;
    onclose: () => void;
    tabButton?: HTMLButtonElement | null;
    armed?: boolean;
  } = $props();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const target = $derived(tabButton ? "tab" : lastPane ? "window" : "pane");
  const label = $derived(`Close ${target}`);
  const instruction = $derived(`Click again to close this ${target}`);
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
  export function activate() {
    if (confirm && !armed) {
      (tabButton ?? button)?.focus();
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
        <button
          {...props}
          bind:this={button}
          type="button"
          class={tabButton ? "mux-window-tab-close" : "mux-pane-action"}
          tabindex={tabButton ? -1 : undefined}
          aria-hidden={tabButton ? true : undefined}
          data-testid={tabButton ? "mux-window-tab-close" : undefined}
          data-icon="x"
          aria-label={armed ? instruction : label}
          data-armed={armed}
          style:color={armed ? "var(--destructive-foreground, white)" : undefined}
          onclick={activate}
          onkeydown={(e) => {
            if (e.key === "Escape") cancel();
            if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault();
          }}
        >
          <WorkspaceIcon name="x" />
        </button>
      {/snippet}
    </Tooltip.Trigger>
    {#if armed}<Tooltip.Content side="top" sideOffset={4}>{instruction}</Tooltip.Content>{/if}
  </Tooltip.Root>
</Tooltip.Provider>

<style>
  button[data-armed="true"] {
    background: var(--destructive, #ad2323);
  }
</style>
