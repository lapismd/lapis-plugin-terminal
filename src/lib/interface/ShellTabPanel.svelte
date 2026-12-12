<script lang="ts">
  import { setContext, untrack } from "svelte";
  import type { App } from "@lapis-notes/api";
  import type { TerminalPlugin } from "../terminal-plugin";
  import { TERMINAL_SESSION_OWNER } from "../terminal-session-owner";
  import type { ShellTab } from "../terminal-tabs.svelte";
  import TerminalPanel from "../terminal-panel.svelte";
  let {
    app,
    plugin,
    tab,
    changed,
    exit,
  }: {
    app: App;
    plugin: TerminalPlugin;
    tab: ShellTab;
    changed: () => void;
    exit: () => void;
  } = $props();
  setContext(
    TERMINAL_SESSION_OWNER,
    untrack(() => tab.owner),
  );
</script>

<TerminalPanel
  {app}
  {plugin}
  sessionId={tab.owner.sessionId}
  onSessionId={changed}
  onSessionExit={exit}
>
  {#snippet toolbar()}{/snippet}
</TerminalPanel>
