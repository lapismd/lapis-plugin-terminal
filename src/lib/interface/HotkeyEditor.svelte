<script lang="ts">
  import type { App, Hotkey } from "@lapis-notes/api";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { onMount, tick } from "svelte";
  import { createSubscriber } from "svelte/reactivity";

  let { commands, commandId, label, formatBinding, mac, back, report }: {
    commands: App["commands"];
    commandId: string;
    label: string;
    formatBinding: (binding: Hotkey) => string;
    mac: boolean;
    back: () => void;
    report: (error: unknown) => void;
  } = $props();

  let recording = $state(false);
  let row: HTMLDivElement;
  let addButton = $state<HTMLButtonElement | null>(null);
  let draft = $state<Hotkey | null>(null);
  let recorder = $state<HTMLButtonElement | null>(null);
  let writing = $state(false);
  const observeBindings = createSubscriber((update) => {
    const ref = commands.on("hotkeys-updated", update);
    return () => commands.offref(ref);
  });
  const bindings = $derived.by(() => {
    observeBindings();
    return commands.getEffectiveHotkeys(commandId);
  });

  async function setRecording(active: boolean) {
    draft = null;
    recording = active;
    await tick();
    (active ? recorder : addButton)?.focus();
  }

  async function update(binding: Hotkey, action: "add" | "remove") {
    if (writing) return;
    writing = true;
    try {
      if (action === "add") {
        await commands.addHotkey(commandId, binding);
        draft = null;
        recording = false;
      } else {
        await commands.removeHotkey(commandId, binding);
      }
    } catch (error) {
      report(error);
    } finally {
      writing = false;
      await tick();
      (recording ? recorder : addButton)?.focus();
    }
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented || !row.getClientRects().length) return;
    const dialog = row.closest('[role="dialog"]');
    const target = event.target;
    const doc = row.ownerDocument;
    if (target instanceof Node && target !== doc && target !== doc.body && !dialog?.contains(target)) return;
    const modified = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) return;
    const activate = !modified && (event.key === " " || event.key === "Enter");
    if (activate && target instanceof HTMLButtonElement && target !== recorder) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || writing) return;
    if (event.key === "Escape") {
      if (recording) void setRecording(false);
      else back();
    } else if (target === recorder && !modified && event.key === "Enter" && draft) {
      void update(draft, "add");
    } else if (recording && !["Meta", "OS", "Control", "Alt", "Shift"].includes(event.key)) {
      const modifiers: Hotkey["modifiers"] = [];
      if (event.ctrlKey) modifiers.push(mac ? "Ctrl" : "Mod");
      if (event.metaKey) modifiers.push(mac ? "Mod" : "Meta");
      if (event.altKey) modifiers.push("Alt");
      if (event.shiftKey) modifiers.push("Shift");
      draft = { modifiers, key: event.key };
    }
  }

  onMount(() => {
    const win = row.ownerDocument.defaultView;
    if (!win) return;
    addButton?.focus();
    win.addEventListener("keydown", keydown, true);
    return () => win.removeEventListener("keydown", keydown, true);
  });
</script>

<header class="panel-heading binding-heading">
  <Button variant="secondary" size="icon-sm" aria-label="Back to commands" title="Back to commands"
    disabled={writing} onclick={back}><WorkspaceIcon name="arrow-left" /></Button>
  <h2>Change keybinding</h2>
</header>
<div class="binding-row" class:recording bind:this={row} role="group" aria-label={label}>
  {#if bindings.length}
    <div class="binding-chips" role="group" aria-label="Current bindings">
      {#each bindings as binding}
        {@const shortcut = formatBinding(binding)}
        <span class="binding-chip">{shortcut}
          <Button size="icon-xs" variant="ghost" aria-label={"Remove " + shortcut + " binding"}
            title={"Remove " + shortcut + " binding"} disabled={writing}
            onclick={() => update(binding, "remove")}><WorkspaceIcon name="x" /></Button>
        </span>
      {/each}
    </div>
  {:else}
    <span class="sr-only">No current bindings</span>
  {/if}
  <strong class="binding-command">{label}</strong>
  {#if recording}
    <Button class="binding-recorder" size="sm" bind:ref={recorder}
      aria-label={"Press hotkey for " + label} disabled={writing}>
      <span aria-live="polite">{draft ? formatBinding(draft) : "Press hotkey…"}</span>
    </Button>
    <Button class="binding-save" size="icon-sm" variant="ghost" aria-label="Save binding"
      title="Save binding" disabled={!draft || writing} onclick={() => draft && update(draft, "add")}>
      <WorkspaceIcon name="check" />
    </Button>
    <Button size="icon-sm" variant="ghost" aria-label="Cancel" title="Cancel"
      disabled={writing} onclick={() => setRecording(false)}><WorkspaceIcon name="x" /></Button>
  {:else}
    <Button size="icon-sm" variant="ghost" bind:ref={addButton} aria-label="Add shortcut"
      title="Add shortcut" disabled={writing} onclick={() => setRecording(true)}>
      <WorkspaceIcon name="circle-plus" />
    </Button>
  {/if}
</div>
