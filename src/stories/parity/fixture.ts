import { getWorkspaceHostBinding } from "@lapis-notes/api/workspace-host";
import { TerminalPlugin } from "../../lib/terminal-plugin";
import { createGhosttyRenderer } from "../../lib/renderers/ghostty-engine";
import type { FakeMuxLayoutSpec } from "../../lib/mux/fake-mux-client";
import type { MuxProgramState } from "../../lib/mux/mux-types";
import { bootTerminalWorkspaceDemo } from "../create-terminal-workspace-demo";
import { ReviewPreferences } from "./review-preferences.svelte";

const windows = [
  { label: "Feature work", programs: ["zsh", "codex"] },
  { label: "Code review", programs: ["claude", "nvim", "git"] },
  {
    label: "Build and release verification",
    programs: ["cargo", "node", "python", "pnpm", "go", "local-tool"],
  },
  { label: "Shell", programs: ["fish"] },
];

function layout(names: string[]): FakeMuxLayoutSpec {
  if (names.length === 1) return names[0]!;
  const mid = Math.ceil(names.length / 2);
  return {
    direction: names.length > 2 ? "column" : "row",
    before: layout(names.slice(0, mid)),
    after: layout(names.slice(mid)),
  };
}

export async function createReviewFixture(
  boot: Awaited<ReturnType<typeof bootTerminalWorkspaceDemo>>,
) {
  const { app, control } = boot;
  const plugin = app.plugins.plugins.get("terminal");
  if (!(plugin instanceof TerminalPlugin)) throw new Error("Terminal plugin unavailable");
  const context = plugin.mux.context()!;
  const preferences = new ReviewPreferences();
  const registration = plugin.registerSettingsSection(preferences.definition());
  context.confirmPaneClose = () => Boolean(preferences.values.confirmClose);
  const shell = getWorkspaceHostBinding(app.workspace).controller;
  const states: Record<string, MuxProgramState> = {
    zsh: "done",
    codex: "working",
    claude: "blocked",
    nvim: "idle",
    cargo: "error",
    fish: "idle",
  };
  control.seedSession({
    sessionId: "review",
    label: "Studio",
    windows: windows.map((w) => ({ label: w.label, layout: layout(w.programs) })),
  });
  control.seedSession({
    sessionId: "build",
    label: "Build server",
    windows: [{ label: "Deploy", layout: "npm" }],
  });
  for (const sessionId of ["review", "build"]) {
    for (const pane of Object.values(control.snapshot(sessionId).panes)) {
      const state = states[pane.label] ?? (pane.label === "npm" ? "working" : undefined);
      control.setProgram(sessionId, pane.paneId, {
        foreground: { name: pane.label },
        processKnown: true,
        statuses: state
          ? [
              {
                id: "",
                state,
                updatedAt: "2026-12-12T10:00:00Z",
                ...(state === "working" ? { progress: 40 } : {}),
                ...(state === "blocked"
                  ? { kind: "permission" as const, message: "Review changes" }
                  : {}),
              },
            ]
          : [],
      });
    }
    await context.store.ensureAttached(sessionId);
  }
  plugin.useTestRenderer(async () => {
    const renderer = await createGhosttyRenderer({
      fontFamily: preferences.family,
      fontSize: preferences.sizePx,
    });
    const unsubscribe = preferences.subscribe((id) => {
      if (
        [
          "terminal.appearance.size",
          "terminal.appearance.family",
          "terminal.appearance.fallback",
        ].includes(id ?? "")
      )
        renderer.setFont?.(preferences.family, preferences.sizePx);
    });
    return {
      ...renderer,
      dispose() {
        unsubscribe();
        renderer.dispose();
      },
    };
  });
  return { app, plugin, context, preferences, registration, shell };
}

export type Fixture = Awaited<ReturnType<typeof createReviewFixture>>;
