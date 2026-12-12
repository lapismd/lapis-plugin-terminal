<script lang="ts" module>
  import { View, type WorkspaceLeaf } from "@lapis-notes/api";
  import { mount, unmount, type Snippet } from "svelte";
  import CatalogContent from "./CatalogContent.svelte";
  import { bootTerminalWorkspaceDemo } from "./create-terminal-workspace-demo";
  type Boot = Awaited<ReturnType<typeof bootTerminalWorkspaceDemo>>;
  const viewType = "terminal-catalog-review";
  class CatalogView extends View {
    private component?: ReturnType<typeof mount>;
    private title: string;
    private content: Snippet<[Boot]>;
    private owner: Boot;
    constructor(leaf: WorkspaceLeaf, title: string, content: Snippet<[Boot]>, owner: Boot) {
      super(leaf);
      this.title = title;
      this.content = content;
      this.owner = owner;
    }
    getViewType() {
      return viewType;
    }
    getDisplayText() {
      return this.title;
    }
    getIcon() {
      return "square-terminal";
    }
    protected async onOpen() {}
    protected async onClose() {}
    onload() {
      this.component = mount(CatalogContent, {
        target: this.containerEl,
        props: { content: this.content, owner: this.owner },
      });
    }
    onunload() {
      if (this.component) void unmount(this.component);
    }
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import StoryWorkspaceShell from "./StoryWorkspaceShell.svelte";
  let {
    title,
    children,
    parity = false,
  }: { title: string; children: Snippet<[Boot]>; parity?: boolean } = $props();
  let boot = $state.raw<Boot>();
  let failure = $state("");
  onMount(() => {
    let cancelled = false;
    const start = async () => {
      const owner = await bootTerminalWorkspaceDemo(parity ? "parity" : "explicit");
      if (cancelled) {
        await owner.dispose();
        return;
      }
      const plugin = owner.app.plugins.plugins.get("terminal")!;

      plugin.registerView(viewType, (leaf) => new CatalogView(leaf, title, children, owner));
      const leaf = owner.app.workspace.getLeaf(false);
      await leaf.setViewState({ type: viewType, active: true });
      await owner.app.workspace.revealLeaf(leaf);
      owner.app.workspace.setBottomPanelOpen(false);
      if (cancelled) {
        leaf.detach();
        await owner.dispose();
        return;
      }
      boot = owner;
      return async () => {
        leaf.detach();
        await owner.dispose();
      };
    };
    const started = start().catch((e) => {
      failure = String(e);
    });
    return () => {
      cancelled = true;
      void started.then((cleanup) => cleanup?.());
    };
  });
</script>

<div class="catalog-workspace" data-testid="catalog-workspace">
  {#if boot}<StoryWorkspaceShell app={boot.app} />{:else if failure}<p
      role="alert"
    >
      {failure}
    </p>{/if}
</div>

<style>
  .catalog-workspace {
    height: 100dvh;
    width: 100%;
    min-height: 0;
    overflow: hidden;
  }
</style>
