import { TerminalPlugin } from "../lib/terminal-plugin";
import type { FakeMuxLayoutSpec } from "../lib/mux/fake-mux-client";
import type { MuxProgramState } from "../lib/mux/mux-types";
import type { bootTerminalWorkspaceDemo } from "./create-terminal-workspace-demo";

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

export async function seedTerminalWorkspace(
  boot: Awaited<ReturnType<typeof bootTerminalWorkspaceDemo>>,
) {
  const { app, control } = boot;
  const plugin = app.plugins.plugins.get("terminal");
  if (!(plugin instanceof TerminalPlugin)) throw new Error("Terminal plugin unavailable");
  const context = plugin.mux.context()!;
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
  const remote = plugin.muxFor("build").store()!;
  const remoteControl = boot.hostsControl.fake("build")!.control;
  remoteControl.seedSession({
    sessionId: "build",
    label: "Build server",
    windows: [{ label: "Deploy", layout: "npm" }],
  });
  for (const sessionId of ["review", "build"]) {
    const source = sessionId === "build" ? remoteControl : control;
    for (const pane of Object.values(source.snapshot(sessionId).panes)) {
      const state = states[pane.label] ?? (pane.label === "npm" ? "working" : undefined);
      source.setProgram(sessionId, pane.paneId, {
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
    await (sessionId === "build" ? remote : context.store).ensureAttached(sessionId);
  }
  return plugin;
}
