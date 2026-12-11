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
  import { storyPrompt, storyShell } from "./mux-story-shell";
  import {
    MUX_PLAYGROUND_WINDOWS,
    MUX_STORY_SESSION,
    MUX_STORY_WINDOWS,
    type MuxStoryScenario,
  } from "./mux-story-scenarios";
  import { muxStoryScreen } from "./mux-story-screens";

  let {
    scenario,
    claimMode = "manual",
  }: { scenario: MuxStoryScenario; claimMode?: "manual" | "focus" } = $props();

  const selected = untrack(() => scenario);
  const playground = selected === "playground";
  // The playground behaves like a shell: typing echoes, Enter runs a command.
  const fake = createFakeMuxTerminalClient(
    playground
      ? {
          screen: (pane) =>
            pane.label === "zsh"
              ? `Last login: Thu Dec 10 16:58:02 on ttys004\r\n${storyPrompt()}`
              : `${muxStoryScreen(pane)}\r\n${storyPrompt()}`,
          respond: storyShell,
        }
      : { screen: muxStoryScreen },
  );
  fake.control.seedSession({
    sessionId: MUX_STORY_SESSION,
    label: playground ? "Onboarding" : "work",
    windows: playground
      ? [MUX_STORY_WINDOWS[selected], ...MUX_PLAYGROUND_WINDOWS]
      : [MUX_STORY_WINDOWS[selected]],
  });
  if (playground) {
    fake.control.seedSession({
      sessionId: "story-release",
      label: "Release 2.4",
      windows: [{ label: "deploy", layout: "server" }],
    });
  }
  let sessionId = $state(MUX_STORY_SESSION);
  let windowId = $state(fake.control.snapshot(MUX_STORY_SESSION).windows[0]!.windowId);
  if (selected === "unavailable") fake.control.setAvailable(false);
  const confirms: string[] = [];
  const reveals: string[] = [];
  const store = new MuxSessionStore(fake.mux);
  const context: MuxRenderContext = {
    store,
    sessions: fake.client,
    createRenderer: createGhosttyRenderer,
    claimMode: () => claimMode,
    // Stories accept every close; the play function checks what was asked.
    confirm: async (request) => {
      confirms.push(request.confirmLabel);
      return true;
    },
    attachSession: async (target) => {
      const view = await store.ensureAttached(target);
      if (playground && view?.windows[0]) {
        sessionId = target;
        windowId = view.windows[0].windowId;
      }
    },
    createSession: async (label) => {
      const created = await fake.mux.createSession(label ? { label } : {});
      await context.attachSession!(created.sessionId);
    },
    revealWindow: async (_sessionId, target) => {
      reveals.push(target);
      if (playground) windowId = target;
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

<main class={["mux-story", { "mux-story--playground": playground }]} data-testid="mux-story" {@attach expose}>
  <TerminalMuxWindow
    {context}
    provider={FAKE_MUX_PROVIDER}
    {sessionId}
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

  .mux-story--playground {
    height: 100vh;
    border: 0;
  }
</style>
