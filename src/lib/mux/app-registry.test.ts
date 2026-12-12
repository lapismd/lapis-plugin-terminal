import { describe, expect, it } from "vitest";
import {
  MUX_APPS,
  MUX_EXECUTABLE_ICON,
  MUX_TERMINAL_ICON,
  MuxAppRegistry,
  applicableRecords,
  executableName,
  resolveMuxApp,
} from "./app-registry";
import { MUX_BRAND_GLYPHS } from "./app-icons";
import type { MuxPaneProgram, MuxProcess, MuxStatusRecord } from "./mux-types";

const zsh: MuxProcess = { name: "zsh", path: "/bin/zsh", argv0: "-zsh" };
const login: MuxProcess = { name: "login", path: "/usr/bin/login" };

function program(partial: Partial<MuxPaneProgram>): MuxPaneProgram {
  return { version: 1, processKnown: true, ancestors: [login], ...partial };
}

function record(partial: Partial<MuxStatusRecord>): MuxStatusRecord {
  return { id: "", state: "working", updatedAt: "2026-12-12T00:00:00Z", ...partial };
}

describe("terminal application registry (LPT-039)", () => {
  it("defines every application once with a bundled icon", () => {
    const ids = MUX_APPS.map((app) => app.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const app of MUX_APPS) {
      if ("glyph" in app.icon) expect(MUX_BRAND_GLYPHS[app.icon.glyph]).toBeDefined();
      else expect(app.icon.lucide).toMatch(/^[a-z0-9-]+$/);
    }
    for (const id of ["claude-code", "codex", "opencode", "cursor-agent", "gemini-cli", "copilot-cli", "pi", "goose", "aider"]) {
      expect(MUX_APPS.find((app) => app.id === id)?.kind).toBe("agent");
    }
  });

  it("resolves Claude Code and Codex from their executables and scripts", () => {
    expect(resolveMuxApp(program({ foreground: { name: "claude" }, ancestors: [zsh, login] })).appId).toBe("claude-code");
    const node: MuxProcess = {
      name: "node",
      path: "/opt/homebrew/bin/node",
      script: "/Users/u/.npm/_npx/1/node_modules/@anthropic-ai/claude-code/cli.js",
    };
    expect(resolveMuxApp(program({ foreground: node, ancestors: [zsh, login] }))).toMatchObject({
      appId: "claude-code",
      name: "Claude Code",
      icon: { glyph: "claudecode" },
      evidence: "foreground",
    });
    const codex = { name: "node", script: "/usr/local/lib/node_modules/@openai/codex/bin/codex.js" };
    expect(resolveMuxApp(program({ foreground: codex })).icon).toEqual({ glyph: "codex" });
    // A process that renames itself reports its name in argv0.
    expect(resolveMuxApp(program({ foreground: { name: "node", argv0: "codex" } })).appId).toBe("codex");
  });

  it("restores the shell icon once the agent exits", () => {
    const done = record({ state: "done", app: "claude-code", effectiveApp: "claude-code", owner: { pid: 40, name: "node" } });
    const running = program({ foreground: { name: "node", argv0: "claude" }, ancestors: [zsh, login], statuses: [done] });
    expect(resolveMuxApp(running).appId).toBe("claude-code");
    const back = program({ foreground: zsh, statuses: [done] });
    expect(resolveMuxApp(back)).toMatchObject({ appId: "zsh", icon: { glyph: "zsh" } });
  });

  it("keeps an agent's identity while a tool it started is in front", () => {
    const git = program({ foreground: { name: "git" }, ancestors: [{ name: "node", argv0: "claude" }, zsh, login] });
    expect(resolveMuxApp(git)).toMatchObject({ appId: "claude-code", evidence: "ancestor" });
    // A tool started from a shell is itself.
    expect(resolveMuxApp(program({ foreground: { name: "git" }, ancestors: [zsh, login] })).appId).toBe("git");
  });

  it("resolves wrappers when Rex gives the wrapped program", () => {
    const viaNpx = { name: "node", script: "/u/.npm/_npx/9/node_modules/@google/gemini-cli/dist/index.js" };
    expect(resolveMuxApp(program({ foreground: viaNpx, ancestors: [{ name: "npm", argv0: "npm exec" }, zsh] })).appId).toBe("gemini-cli");
    const pi = { name: "bun", script: "/u/.bun/install/global/node_modules/@mariozechner/pi-coding-agent/dist/cli.js" };
    expect(resolveMuxApp(program({ foreground: pi })).appId).toBe("pi");
    // sudo: Rex reports the command sudo runs.
    expect(resolveMuxApp(program({ foreground: { name: "nvim", path: "/usr/bin/nvim" } })).appId).toBe("neovim");
    // An unknown script falls back to its interpreter.
    expect(resolveMuxApp(program({ foreground: { name: "node", script: "/srv/app/server.js" } })).appId).toBe("node");
    expect(resolveMuxApp(program({ foreground: { name: "python3.12", script: "/u/bin/aider" } })).appId).toBe("aider");
    expect(resolveMuxApp(program({ foreground: { name: "python3.12" } })).appId).toBe("python");
  });

  it("prefers an active status record that names its program", () => {
    const status = record({ state: "blocked", kind: "permission", app: "codex", effectiveApp: "codex" });
    const resolved = resolveMuxApp(program({ foreground: { name: "node" }, statuses: [status] }));
    expect(resolved).toMatchObject({ appId: "codex", evidence: "status" });
    // An unknown reported app keeps its name with a generic icon.
    const cargo = record({ app: "terraform", effectiveApp: "terraform" });
    expect(resolveMuxApp(program({ foreground: zsh, statuses: [cargo] }))).toMatchObject({
      appId: null,
      name: "terraform",
      icon: MUX_EXECUTABLE_ICON,
    });
  });

  it("does not let a stale completed record override a newly running app", () => {
    const stale = record({ state: "done", app: "claude-code", effectiveApp: "claude-code", owner: { pid: 40, name: "node" } });
    const vim = program({ foreground: { name: "vim" }, ancestors: [zsh, login], statuses: [stale] });
    expect(applicableRecords(vim)).toEqual([]);
    expect(resolveMuxApp(vim).appId).toBe("vim");
  });

  it("uses the title only while no process is known, and only on a whole match", () => {
    const titled = { version: 1, processKnown: false, title: "✳ Claude Code" };
    expect(resolveMuxApp(titled)).toMatchObject({ appId: "claude-code", evidence: "title" });
    expect(resolveMuxApp({ version: 1, processKnown: false, title: "notes about claude code" }).appId).toBeNull();
    expect(resolveMuxApp({ version: 1, processKnown: true, title: "Claude Code" }).evidence).toBe("none");
  });

  it("gives unknown programs and empty terminals a generic icon", () => {
    expect(resolveMuxApp(program({ foreground: { name: "htop" } }))).toMatchObject({
      appId: null,
      name: "htop",
      icon: MUX_EXECUTABLE_ICON,
    });
    expect(resolveMuxApp(null)).toMatchObject({ appId: null, icon: MUX_TERMINAL_ICON, evidence: "none" });
    expect(resolveMuxApp(program({}))).toMatchObject({ icon: MUX_TERMINAL_ICON });
  });

  it("never matches on substrings and tolerates malformed names", () => {
    expect(resolveMuxApp(program({ foreground: { name: "claudette" } })).appId).toBeNull();
    expect(resolveMuxApp(program({ foreground: { name: "my-git-tool" } })).appId).toBeNull();
    expect(resolveMuxApp(program({ foreground: { name: "node", script: "/x/claude-code-helper/run.js" } })).appId).toBe("node");
    expect(executableName("")).toBeNull();
    expect(executableName("-zsh")).toBe("zsh");
    expect(executableName("C:\\Tools\\git.exe")).toBe("git");
    expect(resolveMuxApp(program({ foreground: { name: "\u0000<script>" } })).name).toBe("\u0000<script>");
  });

  it("accepts additional applications", () => {
    const registry = new MuxAppRegistry();
    registry.register({ id: "k9s", name: "k9s", kind: "tool", executables: ["k9s"], icon: { lucide: "ship" } });
    expect(resolveMuxApp(program({ foreground: { name: "k9s" } }), registry).appId).toBe("k9s");
  });
});
