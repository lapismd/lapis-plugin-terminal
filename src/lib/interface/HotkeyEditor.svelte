<script lang="ts">
  import type { App, Hotkey } from "@lapis-notes/api";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { onMount, tick } from "svelte";

  let { commands, commandId, label, formatBinding, mac, back, report }: {
    commands: App["commands"];
    commandId: string;
    label: string;
    formatBinding: (binding: Hotkey) => string;
    mac: boolean;
    back: () => void;
    report: (error: unknown) => void;
  } = $props();

  let recording = $state(true);
  let draft = $state<Hotkey | null>(null);
  let recorder = $state<HTMLButtonElement | null>(null);
  let writing = $state(false);
  const bindings = $derived(commands.getEffectiveHotkeys(commandId));

  async function update(binding: Hotkey, action: "add" | "remove") {
    if (writing) return;
    writing = true;
    try {
      if (action === "add") {
        await commands.addHotkey(commandId, binding);
        if (recorder?.isConnected) back();
      } else {
        await commands.removeHotkey(commandId, binding);
      }
    } catch (error) {
      report(error);
    } finally {
      writing = false;
      if (action === "remove") {
        await tick();
        recorder?.focus();
      }
    }
  }

  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented || !recorder?.getClientRects().length) return;
    const dialog = recorder.closest('[role="dialog"]');
    const target = event.target;
    const doc = recorder.ownerDocument;
    if (target instanceof Node && target !== doc && target !== doc.body && !dialog?.contains(target)) return;
    const modified = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) return;
    const activate = !modified && (event.key === " " || event.key === "Enter");
    const confirm = target === recorder && recording && event.key === "Enter" && !modified && draft;
    if (activate && target instanceof HTMLButtonElement && !confirm) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || writing) return;
    if (event.key === "Escape") {
      back();
    } else if (confirm) {
      void update(confirm, "add");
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
    const win = recorder?.ownerDocument.defaultView;
    if (!win) return;
    recorder?.focus();
    win.addEventListener("keydown", keydown, true);
    return () => win.removeEventListener("keydown", keydown, true);
  });
</script>

<header class="panel-heading binding-heading">
  <Button variant="secondary" size="icon-sm" aria-label="Back to commands" title="Back to commands"
    disabled={writing} onclick={back}><WorkspaceIcon name="arrow-left" /></Button>
  <h2>Change keybinding</h2>
</header>
<div class="binding-row" role="group" aria-label={label}>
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
  <Button class="binding-recorder" size="sm" variant={recording ? "default" : "outline"}
    bind:ref={recorder} aria-pressed={recording} aria-label={"Press hotkey for " + label}
    disabled={writing} onclick={() => (recording = !recording)}>
    <span aria-live="polite">{draft ? formatBinding(draft) : "Press hotkey…"}</span>
  </Button>
  <Button class="binding-save" size="icon-sm" variant="ghost" aria-label="Save binding"
    title="Save binding" disabled={!draft || writing} onclick={() => draft && update(draft, "add")}>
    <WorkspaceIcon name="check" />
  </Button>
  <Button size="icon-sm" variant="ghost" aria-label="Cancel" title="Cancel"
    disabled={writing} onclick={back}><WorkspaceIcon name="x" /></Button>
</div>
