<script lang="ts">
  import type { Snippet } from "svelte";
  import type { bootTerminalWorkspaceDemo } from "./create-terminal-workspace-demo";
  type Boot = Awaited<ReturnType<typeof bootTerminalWorkspaceDemo>>;
  let { content, owner }: { content: Snippet<[Boot]>; owner: Boot } = $props();
</script>

{@render content(owner)}
