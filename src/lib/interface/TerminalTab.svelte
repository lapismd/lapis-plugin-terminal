<script lang="ts">
  import PaneCloseButton from "../mux/pane-close-button.svelte";
  import type { Snippet } from "svelte";
  let {
    id,
    label,
    selected,
    select,
    close,
    rename,
    icon,
    indicator,
    editor,
    confirmClose,
    stacked = false,
  }: {
    id: string;
    label: string;
    selected: boolean;
    select: () => void;
    close: () => void;
    rename?: () => void;
    icon: Snippet;
    indicator?: Snippet;
    editor?: Snippet;
    stacked?: boolean;
    confirmClose: boolean;
  } = $props();
  const instructionId = $props.id();
  let tabButton = $state<HTMLButtonElement | null>(null);
  let armed = $state(false);
  let confirmation = $state<ReturnType<typeof PaneCloseButton>>();
  function trackOverflow(label: HTMLElement) {
    const check = () => {
      label.dataset.overflow = String(label.scrollWidth > label.clientWidth + 1);
    };
    const observer = new ResizeObserver(check);
    observer.observe(label);
    check();
    return () => observer.disconnect();
  }
</script>

<div class="mux-window-tab-item" class:mux-window-tab-item--active={selected}>
  {#if editor}
    <label class="mux-window-tab mux-window-tab--renaming">{@render icon()}{@render editor()}</label
    >
  {:else}
    <button
      type="button"
      bind:this={tabButton}
      role="tab"
      aria-describedby={armed ? instructionId : undefined}
      class="mux-window-tab"
      aria-selected={selected}
      data-testid="mux-window-tab"
      data-window-id={id}
      data-stacked={stacked}
      aria-keyshortcuts={rename ? "Delete F2" : "Delete"}
      title={rename ? "Double-click to rename" : undefined}
      onclick={select}
      ondblclick={rename}
      onkeydown={(event) => {
        if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          if (!event.repeat) confirmation?.activate();
        } else if (event.key === "F2" && rename) {
          event.preventDefault();
          rename();
        }
      }}
    >
      {@render icon()}<span class="mux-window-tab-label" {@attach trackOverflow}>{label}</span
      >{@render indicator?.()}
    </button>
    {#if armed}<span id={instructionId} hidden>Press Delete again to close this tab</span>{/if}
    <PaneCloseButton
      bind:this={confirmation}
      bind:armed
      {tabButton}
      confirm={confirmClose}
      lastPane
      onclose={close}
    />
  {/if}
</div>
