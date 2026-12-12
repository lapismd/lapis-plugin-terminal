<script lang="ts">
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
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
    confirmClose?: boolean;
  } = $props();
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
      role="tab"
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
          if (confirmation) confirmation.activate();
          else close();
        } else if (event.key === "F2" && rename) {
          event.preventDefault();
          rename();
        }
      }}
    >
      {@render icon()}<span class="mux-window-tab-label" {@attach trackOverflow}>{label}</span
      >{@render indicator?.()}
    </button>
    {#if confirmClose !== undefined}<PaneCloseButton
        bind:this={confirmation}
        confirm={confirmClose}
        lastPane
        tab
        onclose={close}
      />{:else}<span
        class="mux-window-tab-close"
        aria-hidden="true"
        title={"Close " + label}
        data-testid="mux-window-tab-close"
        onclick={close}
      >
        <WorkspaceIcon name="x" />
      </span>{/if}
  {/if}
</div>
