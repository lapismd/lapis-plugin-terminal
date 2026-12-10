<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import {
    createFakeMuxTerminalClient,
    FAKE_MUX_PROVIDER,
    type FakeMuxControl,
  } from "../lib/mux/fake-mux-client";
  import type { MuxRenderContext } from "../lib/mux/mux-render-context";
  import { MuxSessionStore } from "../lib/mux/mux-session-store.svelte";
  import TerminalMuxWindow from "../lib/mux/mux-window.svelte";
  import { createGhosttyRenderer } from "../lib/renderers/ghostty-engine";
  import {
    MUX_STORY_SESSION,
    MUX_STORY_WINDOWS,
    type MuxStoryScenario,
  } from "./mux-story-scenarios";
  import { muxStoryScreen } from "./mux-story-screens";

  let { scenario }: { scenario: MuxStoryScenario } = $props();

  const selected = untrack(() => scenario);
  const fake = createFakeMuxTerminalClient({ screen: muxStoryScreen });
  fake.control.seedSession({
    sessionId: MUX_STORY_SESSION,
    label: "work",
    windows: [MUX_STORY_WINDOWS[selected]],
  });
  const windowId = fake.control.snapshot(MUX_STORY_SESSION).windows[0]!.windowId;
  if (selected === "unavailable") fake.control.setAvailable(false);
  const confirms: string[] = [];
  const reveals: string[] = [];
  const store = new MuxSessionStore(fake.mux);
  const context: MuxRenderContext = {
    store,
    sessions: fake.client,
    createRenderer: createGhosttyRenderer,
    claimMode: () => "manual",
    // Stories accept every close; the play function checks what was asked.
    confirm: async (request) => {
      confirms.push(request.confirmLabel);
      return true;
    },
    attachSession: async (sessionId) => {
      await store.ensureAttached(sessionId);
    },
    createSession: async (label) => {
      const created = await fake.mux.createSession(label ? { label } : {});
      await store.ensureAttached(created.sessionId);
    },
    revealWindow: async (_sessionId, target) => {
      reveals.push(target);
    },
  };
  if (selected !== "unavailable") void store.ensureAttached(MUX_STORY_SESSION);
  onDestroy(() => store.dispose());

  function expose(
    element: HTMLElement & {
      __muxControl?: FakeMuxControl;
      __muxConfirms?: string[];
      __muxReveals?: string[];
    },
  ) {
    element.__muxControl = fake.control;
    element.__muxConfirms = confirms;
    element.__muxReveals = reveals;
    return () => {
      delete element.__muxControl;
      delete element.__muxConfirms;
      delete element.__muxReveals;
    };
  }
</script>

<main class="mux-story" data-testid="mux-story" {@attach expose}>
  <TerminalMuxWindow
    {context}
    provider={FAKE_MUX_PROVIDER}
    sessionId={MUX_STORY_SESSION}
    {windowId}
  />
</main>

<style>
  .mux-story {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 560px;
    border: 1px solid var(--ui-workspace-border, #ccc);
  }
</style>
