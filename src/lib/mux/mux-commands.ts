import { Notice, promptConfirm } from "@lapis-notes/api";
import { findWindow } from "./mux-layout";
import { muxSessionChoices, muxTargets } from "./mux-hosts";
import type { TerminalMuxPluginHost } from "./mux-plugin-host";
import { MuxSessionPicker, MuxTargetPicker } from "./mux-session-picker";
import type {
  MuxDirection,
  MuxSessionView,
  MuxWindow,
  TerminalMuxClient,
} from "./mux-types";
import { MuxWindowView } from "./mux-window-view";

export const MUX_COMMAND_IDS = [
  "rex-attach-session",
  "rex-new-session",
  "rex-split-right",
  "rex-split-down",
  "rex-close-pane",
  "rex-new-window",
  "rex-close-window",
  "rex-zoom-pane",
] as const;

type ActiveTarget = {
  view: MuxWindowView;
  session: MuxSessionView;
  window: MuxWindow;
  paneId: string | null;
};

/**
 * Multiplexer commands (LPT-022, LPT-025). Every layout action is sent to the
 * provider; the leaf re-renders from the next revision.
 */
export function registerMuxCommands(plugin: TerminalMuxPluginHost): void {
  // The host's own Rex, or added Rex hosts, can serve commands (LPT-037).
  const available = () => plugin.mux.available || Boolean(plugin.mux.mux?.hosts);

  const activeTarget = (): ActiveTarget | null => {
    const view = plugin.app.workspace.activeLeaf?.view;
    if (!(view instanceof MuxWindowView)) return null;
    const session = plugin.muxFor(view.muxState.hostId).store()?.view(view.muxState.sessionId);
    const window = findWindow(session, view.muxState.windowId);
    if (!session || !window) return null;
    return { view, session, window, paneId: window.focusedPaneId };
  };

  const withTarget =
    (needsPane: boolean, run: (target: ActiveTarget) => Promise<unknown>) =>
    (checking: boolean): boolean => {
      if (!available()) return false;
      const target = activeTarget();
      if (!target || (needsPane && !target.paneId)) return false;
      if (!checking) void run(target).catch(report);
      return true;
    };

  const command = <T>(
    target: ActiveTarget,
    run: (client: TerminalMuxClient) => Promise<T>,
  ): Promise<T | null> =>
    plugin.muxFor(target.view.muxState.hostId).store()?.command(target.session.sessionId, run) ??
    Promise.resolve(null);

  const split = (direction: MuxDirection) =>
    withTarget(true, (target) =>
      command(target, (client) =>
        client.split({
          sessionId: target.session.sessionId,
          anchorPaneId: target.paneId!,
          direction,
          side: "after",
        }),
      ),
    );

  const confirm = (target: ActiveTarget, description: string, confirmLabel: string) =>
    promptConfirm(target.view.containerEl.ownerDocument, {
      title: `${confirmLabel}?`,
      description,
      confirmLabel,
      confirmVariant: "destructive",
    });

  plugin.addCommand({
    id: "rex-attach-session",
    name: "Rex: Attach session",
    checkCallback: (checking) => {
      if (!available()) return false;
      if (!checking) void pickSession(plugin).catch(report);
      return true;
    },
  });
  plugin.addCommand({
    id: "rex-new-session",
    name: "Rex: New session",
    checkCallback: (checking) => {
      if (!available()) return false;
      if (!checking) void newSession(plugin).catch(report);
      return true;
    },
  });
  plugin.addCommand({
    id: "rex-split-right",
    name: "Rex: Split pane right",
    checkCallback: split("row"),
  });
  plugin.addCommand({
    id: "rex-split-down",
    name: "Rex: Split pane down",
    checkCallback: split("column"),
  });
  plugin.addCommand({
    id: "rex-close-pane",
    name: "Rex: Close pane",
    checkCallback: withTarget(true, async (target) => {
      const pane = target.session.panes[target.paneId!];
      const ok = await confirm(
        target,
        `Closing "${pane?.label ?? "this pane"}" ends its process in Rex for every client.`,
        "Close pane",
      );
      if (!ok) return;
      await command(target, (client) =>
        client.closePane({ sessionId: target.session.sessionId, paneId: target.paneId! }),
      );
    }),
  });
  plugin.addCommand({
    id: "rex-new-window",
    name: "Rex: New window",
    checkCallback: withTarget(false, async (target) => {
      const sessionId = target.session.sessionId;
      const result = await command(target, (client) => client.newWindow({ sessionId }));
      if (result) await plugin.muxFor(target.view.muxState.hostId).revealWindow(sessionId, result.windowId, target.view);
    }),
  });
  plugin.addCommand({
    id: "rex-close-window",
    name: "Rex: Close window",
    checkCallback: withTarget(false, async (target) => {
      const ok = await confirm(
        target,
        `Closing "${target.window.label}" ends all of its panes in Rex for every client.`,
        "Close window",
      );
      if (!ok) return;
      await command(target, (client) =>
        client.closeWindow({
          sessionId: target.session.sessionId,
          windowId: target.window.windowId,
        }),
      );
    }),
  });
  plugin.addCommand({
    id: "rex-zoom-pane",
    name: "Rex: Toggle pane zoom",
    checkCallback: withTarget(true, (target) =>
      command(target, (client) =>
        client.zoomPane({
          sessionId: target.session.sessionId,
          paneId: target.paneId!,
          zoomed: target.window.zoomedPaneId !== target.paneId,
        }),
      ),
    ),
  });

  function report(error: unknown): void {
    new Notice(
      error instanceof Error ? error.message : "Rex command failed",
      undefined,
      plugin.app,
    );
  }
}

async function pickSession(plugin: TerminalMuxPluginHost): Promise<void> {
  const choices = await muxSessionChoices(await muxTargets(plugin));
  if (choices.length === 0) {
    new Notice("No Rex sessions to attach. Use Rex: New session.", undefined, plugin.app);
    return;
  }
  new MuxSessionPicker(plugin.app, choices, ({ target, session }) => {
    void target.workspace.attachSession(session.sessionId).catch((error: unknown) => {
      new Notice(
        error instanceof Error ? error.message : "Unable to attach",
        undefined,
        plugin.app,
      );
    });
  }).open();
}

async function newSession(plugin: TerminalMuxPluginHost): Promise<void> {
  const targets = await muxTargets(plugin);
  const [only] = targets;
  if (!only) {
    new Notice("No Rex host is available. Add one in Rex hosts settings.", undefined, plugin.app);
    return;
  }
  if (targets.length === 1) {
    await only.workspace.createSession();
    return;
  }
  new MuxTargetPicker(plugin.app, targets, (target) => {
    void target.workspace.createSession().catch((error: unknown) => {
      new Notice(
        error instanceof Error ? error.message : "Unable to create a session",
        undefined,
        plugin.app,
      );
    });
  }).open();
}
