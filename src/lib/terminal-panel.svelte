<script lang="ts">
  import type { App } from "@lapis-notes/api";
  import { useApplicationState } from "@lapis-notes/api";
  import * as Empty from "@lapismd/design-core/shadcn/empty";
  import { Button } from "@lapismd/design-core/shadcn/button";
  import { WorkspaceIcon } from "@lapismd/design-core/workspace/icon";
  import { getContext, untrack } from "svelte";
  import {
    TERMINAL_SESSION_OWNER,
    type TerminalSessionOwner,
  } from "./terminal-session-owner";
  import { createSubscriber } from "svelte/reactivity";
  import type { TerminalRenderer } from "./renderers/terminal-renderer";
  import type { TerminalPlugin } from "./terminal-plugin";
  import { resolveTerminalCreateOptions } from "./terminal-session-options";
  import { reconnectSession, waitsForStart } from "./terminal-session-bind";

  let {
    app,
    plugin,
    sessionId = null,
    onSessionId,
    onSessionExit,
    toolbar,
  }: {
    app?: App;
    plugin: TerminalPlugin;
    sessionId?: string | null;
    onSessionId: (sessionId: string | null) => void;
    onSessionExit?: () => void;
    toolbar?: import('svelte').Snippet;
  } = $props();

  const sessionOwner = getContext<TerminalSessionOwner | undefined>(
    TERMINAL_SESSION_OWNER,
  );
  const application = useApplicationState(untrack(() => app));
  let error = $state<string | null>(null);
  let ready = $state(false);
  /** A view with no live session waiting for Start (LPT-045). */
  let waiting = $state(false);
  let startNow: (() => void) | null = null;
  let activeSessionId = $state<string | null>(untrack(() => sessionId));
  const subscribeHost = createSubscriber((update) =>
    plugin.onHostChange(update),
  );
  let hostAvailable = $derived.by(() => {
    subscribeHost();
    return plugin.sessions.available;
  });
  let showEmpty = $derived(!hostAvailable || Boolean(error));
  let rendererKey = $derived.by(() => {
    subscribeHost();
    return plugin.hostGeneration;
  });

  function attachRenderer(element: HTMLElement) {
    ready = false;
    waiting = false;
    startNow = null;
    let cancelled = false;
    let renderer: TerminalRenderer | null = null;
    const detach: Array<() => void> = [];

    void (async () => {
      try {
        const selected = await plugin.createRenderer();
        if (cancelled) {
          selected.dispose();
          return;
        }
        renderer = selected;
        await renderer.mount(element);
        // A restored ID is bound only once it reconnects (LPT-046), so fit
        // resizes and input never reach a session that may be gone.
        const restoredId = activeSessionId;
        let boundSessionId: string | null = null;
        let fitted = { cols: 80, rows: 24 };
        let lastSent = { cols: 0, rows: 0 };
        let pendingInput = "";
        const pendingOutput: Array<{ id: string; bytes: Uint8Array }> = [];
        const closeBoundSession = (id?: string | null) => {
          if (cancelled || !boundSessionId) return;
          if (id && id !== boundSessionId) return;
          onSessionExit?.();
        };
        const keepAlive = (task: Promise<void>) => {
          void task.catch((error: unknown) => {
            if (isUnavailableSession(error)) closeBoundSession();
          });
        };
        const sendResize = (cols: number, rows: number) => {
          if (!boundSessionId || cols < 2 || rows < 1) return;
          if (cols === lastSent.cols && rows === lastSent.rows) return;
          lastSent = { cols, rows };
          keepAlive(plugin.sessions.resize(boundSessionId, cols, rows));
        };
        const writeBound = (id: string, bytes: Uint8Array) => {
          if (boundSessionId) {
            if (id === boundSessionId) renderer?.write(bytes);
            return;
          }
          pendingOutput.push({ id, bytes });
        };
        detach.push(
          renderer.onData((data) => {
            if (boundSessionId)
              keepAlive(plugin.sessions.write(boundSessionId, data));
            else if (
              new TextEncoder().encode(pendingInput + data).byteLength <= 65536
            )
              pendingInput += data;
            else error = "Terminal input buffer exceeds its limit";
          }),
          renderer.onResize(({ cols, rows }) => {
            fitted = { cols, rows };
            sendResize(cols, rows);
          }),
          plugin.sessions.onOutput(writeBound),
          plugin.sessions.onExit((id) => {
            closeBoundSession(id);
          }),
        );
        const createSession = async () => {
          const options = resolveTerminalCreateOptions(
            plugin.getSettings(),
            app ?? application,
            fitted,
          );
          const created = await (sessionOwner?.acquire(options) ??
            plugin.sessions.create(options));
          if (cancelled) return;
          boundSessionId = created.sessionId;
          activeSessionId = created.sessionId;
          onSessionId(created.sessionId);
          sendResize(fitted.cols, fitted.rows);
        };
        const finish = async () => {
          for (const chunk of pendingOutput.splice(0)) {
            if (chunk.id === boundSessionId) renderer?.write(chunk.bytes);
          }
          if (!cancelled && boundSessionId) {
            if (pendingInput)
              await plugin.sessions.write(boundSessionId, pendingInput);
            pendingInput = "";
            if (!cancelled) ready = true;
          }
        };
        const startOrWait = async () => {
          if (!waitsForStart(plugin.sessions, sessionOwner)) {
            await createSession();
            await finish();
            return;
          }
          pendingOutput.length = 0;
          pendingInput = "";
          waiting = true;
          startNow = () => {
            startNow = null;
            waiting = false;
            void createSession()
              .then(finish)
              .catch((caught: unknown) => {
                if (!cancelled) error = startError(caught);
              });
          };
          // A start request that arrives after this view began waiting (LPT-045).
          if (sessionOwner) detach.push(sessionOwner.onStart(() => startNow?.()));
        };
        if (!restoredId) {
          await startOrWait();
        } else if (await reconnectSession(plugin.sessions, restoredId, fitted)) {
          if (cancelled) return;
          boundSessionId = restoredId;
          if (!plugin.sessions.attach) lastSent = fitted;
          else sendResize(fitted.cols, fitted.rows);
          await finish();
        } else {
          sessionOwner?.forget(restoredId);
          activeSessionId = null;
          if (!cancelled) await startOrWait();
        }
      } catch (caught: unknown) {
        if (!cancelled) error = startError(caught);
      }
    })();

    return () => {
      cancelled = true;
      for (const dispose of detach) dispose();
      renderer?.dispose();
    };
  }

  function startError(caught: unknown): string {
    return caught instanceof Error
      ? caught.message
      : "Unable to start a terminal session";
  }

  function requestStart() {
    sessionOwner?.requestStart();
    startNow?.();
  }

  function isUnavailableSession(error: unknown): boolean {
    return error instanceof Error && /unavailable|closed/i.test(error.message);
  }
</script>

<section
  class={["terminal-panel", { "terminal-panel--empty": showEmpty }]}
  data-ui-component="terminal-panel"
  data-testid="terminal-panel"
  data-owned-app={Boolean(application)}
  aria-busy={hostAvailable && !error && !ready}
>
  {#if !hostAvailable}
    {@render hostEmpty(
      "terminal-unavailable",
      "square-terminal",
      "Terminal unavailable",
      plugin.sessions.reason ??
        "Terminal sessions require a supported native host with terminal access enabled.",
    )}
  {:else if error}
    {@render hostEmpty(
      "terminal-error",
      "circle-alert",
      "Unable to start terminal",
      error,
    )}
  {:else}
    {#if toolbar}
      {@render toolbar()}
    {:else}
    <div class="terminal-toolbar">
      <Button
        variant="ghost"
        size="icon"
        aria-label="New Terminal"
        title="New Terminal"
        disabled={!activeSessionId}
        onclick={() => void plugin.createTerminal()}
      >
        <WorkspaceIcon name="plus" />
      </Button>
    </div>
    {/if}
    {#key rendererKey}
      <div
        class="terminal-surface"
        data-testid="terminal-surface"
        {@attach attachRenderer}
      ></div>
    {/key}
    {#if waiting}
      <div class="terminal-panel-start" data-testid="terminal-start">
        <Empty.Root>
          <Empty.Header>
            <Empty.Media variant="icon">
              <WorkspaceIcon name="square-terminal" />
            </Empty.Media>
            <Empty.Title role="heading" aria-level={2}>No running shell</Empty.Title>
            <Empty.Description>
              This terminal tab has no running shell. Start one when you need it.
            </Empty.Description>
          </Empty.Header>
          <Empty.Content>
            <Button onclick={requestStart}>Start</Button>
          </Empty.Content>
        </Empty.Root>
      </div>
    {/if}
  {/if}
</section>

{#snippet hostEmpty(
  testId: string,
  icon: string,
  title: string,
  description: string,
)}
  <div class="terminal-panel-empty">
    <Empty.Root data-testid={testId}>
      <Empty.Header>
        <Empty.Media variant="icon">
          <WorkspaceIcon name={icon} />
        </Empty.Media>
        <Empty.Title role="heading" aria-level={2}>{title}</Empty.Title>
        <Empty.Description>{description}</Empty.Description>
      </Empty.Header>
    </Empty.Root>
  </div>
{/snippet}

<style>
  .terminal-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    padding: 0;
    color: var(--ui-workspace-view-foreground);
    background: var(--ui-workspace-view-background);
  }

  .terminal-panel--empty {
    padding: 0;
  }

  /* Floats over the surface so the first terminal row sits at the top. */
  .terminal-toolbar {
    position: absolute;
    top: 0.25rem;
    right: 0.25rem;
    z-index: 1;
    display: flex;
    opacity: 0;
    transition: opacity 120ms ease;
  }

  .terminal-panel:hover .terminal-toolbar,
  .terminal-toolbar:focus-within {
    opacity: 1;
  }

  .terminal-panel-empty {
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  /* Covers the mounted surface so Start keeps the subscribed renderer. */
  .terminal-panel-start {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    background: var(--ui-workspace-view-background);
  }

  .terminal-surface {
    position: relative;
    /* Grayscale smoothing keeps canvas glyphs at native stroke weight. */
    -webkit-font-smoothing: var(--terminal-smoothing, antialiased);
    -moz-osx-font-smoothing: var(--terminal-osx-smoothing, grayscale);
    flex: 1;
    /* Outside the measured element, so fitting is unaffected. A small top
       inset keeps the first row off the panel's edge. */
    margin-top: var(--terminal-surface-top-inset, 0.25rem);
    margin-left: var(--terminal-surface-inset, 0.5rem);
    min-width: 0;
    min-height: 0;
    color: var(--ui-workspace-view-foreground);
    background: var(--ui-workspace-view-background);
    caret-color: transparent;
  }

  :global(.terminal-surface canvas) {
    height: 100%;
  }

  :global(.terminal-surface textarea),
  :global(.terminal-surface [contenteditable="true"]) {
    caret-color: transparent;
  }
</style>
