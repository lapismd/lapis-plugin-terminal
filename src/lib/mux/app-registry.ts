import type { MuxBrandGlyphName } from "./app-icons";
import type { MuxPaneProgram, MuxProcess, MuxStatusRecord } from "./mux-types";

/**
 * Terminal applications Lapis recognises (LPT-039). The registry only maps
 * provider facts to an identity: it never inspects processes or output.
 * Matching is exact on executable names, path segments and status app IDs;
 * there is no substring matching.
 */
export type MuxAppKind = "agent" | "shell" | "runtime" | "editor" | "vcs" | "tool" | "build";

/** A bundled brand glyph, or a Lucide icon name. */
export type MuxAppIcon = { glyph: MuxBrandGlyphName } | { lucide: string };

export type MuxAppDefinition = {
  /** Stable canonical ID, such as `claude-code`. */
  id: string;
  name: string;
  kind: MuxAppKind;
  /** Executable file names, compared exactly after removing a login `-`. */
  executables: readonly string[];
  /** Exact executable names as patterns, for versioned names like python3.12. */
  executablePatterns?: readonly RegExp[];
  /**
   * Package path segments an interpreter's script runs from, such as
   * `@anthropic-ai/claude-code` in `…/node_modules/@anthropic-ai/claude-code/cli.js`.
   */
  scripts?: readonly string[];
  /** OSC 7501 `app` values, compared case-insensitively. */
  statusApps?: readonly string[];
  /** Whole terminal titles, compared case-insensitively, as a last resort. */
  titles?: readonly string[];
  icon: MuxAppIcon;
};

export const MUX_APPS: readonly MuxAppDefinition[] = [
  // Coding agents.
  {
    id: "claude-code",
    name: "Claude Code",
    kind: "agent",
    executables: ["claude"],
    scripts: ["@anthropic-ai/claude-code"],
    statusApps: ["claude-code", "claude", "claudecode"],
    titles: ["claude code"],
    icon: { glyph: "claudecode" },
  },
  {
    id: "codex",
    name: "OpenAI Codex",
    kind: "agent",
    executables: ["codex"],
    scripts: ["@openai/codex"],
    statusApps: ["codex", "openai-codex", "codex-cli"],
    titles: ["codex"],
    icon: { glyph: "codex" },
  },
  {
    id: "opencode",
    name: "OpenCode",
    kind: "agent",
    executables: ["opencode"],
    scripts: ["opencode-ai"],
    statusApps: ["opencode"],
    titles: ["opencode"],
    icon: { glyph: "opencode" },
  },
  {
    id: "cursor-agent",
    name: "Cursor Agent",
    kind: "agent",
    executables: ["cursor-agent"],
    statusApps: ["cursor-agent", "cursor"],
    icon: { glyph: "cursor" },
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    kind: "agent",
    executables: ["gemini"],
    scripts: ["@google/gemini-cli"],
    statusApps: ["gemini-cli", "gemini"],
    icon: { glyph: "geminicli" },
  },
  {
    id: "copilot-cli",
    name: "GitHub Copilot CLI",
    kind: "agent",
    executables: ["copilot"],
    scripts: ["@github/copilot"],
    statusApps: ["copilot-cli", "copilot", "github-copilot"],
    icon: { glyph: "githubcopilot" },
  },
  {
    id: "pi",
    name: "Pi",
    kind: "agent",
    executables: ["pi"],
    scripts: ["@mariozechner/pi-coding-agent"],
    statusApps: ["pi", "pi-coding-agent"],
    icon: { lucide: "pi" },
  },
  {
    id: "goose",
    name: "Goose",
    kind: "agent",
    executables: ["goose"],
    statusApps: ["goose"],
    icon: { glyph: "goose" },
  },
  {
    id: "aider",
    name: "Aider",
    kind: "agent",
    executables: ["aider"],
    statusApps: ["aider"],
    icon: { lucide: "bot" },
  },
  // Shells.
  { id: "bash", name: "Bash", kind: "shell", executables: ["bash"], icon: { glyph: "gnubash" } },
  { id: "zsh", name: "Zsh", kind: "shell", executables: ["zsh"], icon: { glyph: "zsh" } },
  { id: "fish", name: "fish", kind: "shell", executables: ["fish"], icon: { glyph: "fishshell" } },
  {
    id: "sh",
    name: "Shell",
    kind: "shell",
    executables: ["sh", "dash", "ksh", "tcsh", "csh", "nu", "pwsh"],
    icon: { lucide: "square-terminal" },
  },
  // Runtimes.
  { id: "node", name: "Node.js", kind: "runtime", executables: ["node"], icon: { glyph: "nodedotjs" } },
  { id: "deno", name: "Deno", kind: "runtime", executables: ["deno"], icon: { glyph: "deno" } },
  { id: "bun", name: "Bun", kind: "runtime", executables: ["bun", "bunx"], icon: { glyph: "bun" } },
  {
    id: "python",
    name: "Python",
    kind: "runtime",
    executables: ["python", "python3", "ipython"],
    executablePatterns: [/^python\d+(\.\d+)?$/],
    icon: { glyph: "python" },
  },
  // Editors.
  { id: "neovim", name: "Neovim", kind: "editor", executables: ["nvim"], icon: { glyph: "neovim" } },
  { id: "vim", name: "Vim", kind: "editor", executables: ["vim", "vi"], icon: { glyph: "vim" } },
  // Version control.
  { id: "git", name: "Git", kind: "vcs", executables: ["git"], icon: { glyph: "git" } },
  { id: "jujutsu", name: "Jujutsu", kind: "vcs", executables: ["jj"], icon: { lucide: "git-fork" } },
  // Tools.
  {
    id: "docker",
    name: "Docker",
    kind: "tool",
    executables: ["docker", "docker-compose"],
    icon: { glyph: "docker" },
  },
  { id: "ssh", name: "SSH", kind: "tool", executables: ["ssh", "mosh"], icon: { lucide: "server" } },
  // Build tools.
  { id: "make", name: "Make", kind: "build", executables: ["make", "gmake"], icon: { glyph: "make" } },
  { id: "cmake", name: "CMake", kind: "build", executables: ["cmake"], icon: { glyph: "cmake" } },
  {
    id: "cargo",
    name: "Cargo",
    kind: "build",
    executables: ["cargo", "rustc"],
    statusApps: ["cargo"],
    icon: { glyph: "rust" },
  },
  { id: "go", name: "Go", kind: "build", executables: ["go"], icon: { glyph: "go" } },
  { id: "gradle", name: "Gradle", kind: "build", executables: ["gradle", "gradlew"], icon: { glyph: "gradle" } },
  { id: "npm", name: "npm", kind: "build", executables: ["npm", "npx"], icon: { glyph: "npm" } },
  { id: "pnpm", name: "pnpm", kind: "build", executables: ["pnpm", "pnpx"], icon: { glyph: "pnpm" } },
  { id: "yarn", name: "Yarn", kind: "build", executables: ["yarn"], icon: { glyph: "yarn" } },
];

/** No process known yet, or none in the foreground. */
export const MUX_TERMINAL_ICON: MuxAppIcon = { lucide: "terminal" };
/** A foreground program the registry does not know. */
export const MUX_EXECUTABLE_ICON: MuxAppIcon = { lucide: "square-terminal" };

/** How the identity was decided, strongest first (LPT-039). */
export type MuxAppEvidence = "status" | "foreground" | "ancestor" | "title" | "none";

export type MuxAppIdentity = {
  /** A registry ID, or `null` for an unknown program. */
  appId: string | null;
  name: string;
  icon: MuxAppIcon;
  evidence: MuxAppEvidence;
};

/** Login is the macOS parent of a login shell, never an application. */
const IGNORED_ANCESTORS = new Set(["login"]);

export class MuxAppRegistry {
  readonly #apps: MuxAppDefinition[] = [];
  readonly #byExecutable = new Map<string, MuxAppDefinition>();
  readonly #byStatusApp = new Map<string, MuxAppDefinition>();
  readonly #byTitle = new Map<string, MuxAppDefinition>();

  constructor(apps: readonly MuxAppDefinition[] = MUX_APPS) {
    for (const app of apps) this.register(app);
  }

  /** Add an application; a later definition wins for the names it claims. */
  register(app: MuxAppDefinition): void {
    this.#apps.push(app);
    for (const name of app.executables) this.#byExecutable.set(name, app);
    for (const name of app.statusApps ?? []) this.#byStatusApp.set(name.toLowerCase(), app);
    for (const title of app.titles ?? []) this.#byTitle.set(title.toLowerCase(), app);
  }

  get(id: string): MuxAppDefinition | null {
    return lastMatch(this.#apps, (app) => app.id === id);
  }

  byStatusApp(app: string | undefined): MuxAppDefinition | null {
    return app ? (this.#byStatusApp.get(app.toLowerCase()) ?? null) : null;
  }

  byExecutable(name: string | undefined): MuxAppDefinition | null {
    const base = executableName(name);
    if (!base) return null;
    const exact = this.#byExecutable.get(base);
    if (exact) return exact;
    return lastMatch(this.#apps, (app) =>
      (app.executablePatterns ?? []).some((pattern) => pattern.test(base)),
    );
  }

  /** An interpreter's script: its package path segments, then its file name. */
  byScript(script: string | undefined): MuxAppDefinition | null {
    if (!script) return null;
    const segments = script.split(/[\\/]+/).filter(Boolean);
    for (let index = this.#apps.length - 1; index >= 0; index--) {
      const app = this.#apps[index]!;
      for (const pattern of app.scripts ?? []) {
        const wanted = pattern.split("/");
        for (let start = 0; start + wanted.length <= segments.length; start++) {
          if (wanted.every((part, offset) => segments[start + offset] === part)) return app;
        }
      }
    }
    const file = segments[segments.length - 1]?.replace(/\.(c|m)?(js|ts)$|\.py$/, "");
    const named = this.byExecutable(file);
    // A script named like an interpreter says nothing about the program.
    return named && named.kind !== "runtime" ? named : null;
  }

  /** What one process is, by its script, then `argv0`, then its names. */
  byProcess(process: MuxProcess | undefined): MuxAppDefinition | null {
    if (!process) return null;
    return (
      this.byScript(process.script) ??
      this.byExecutable(process.argv0) ??
      this.byExecutable(process.name) ??
      this.byExecutable(process.invokedPath) ??
      this.byExecutable(process.path)
    );
  }

  byTitle(title: string | undefined): MuxAppDefinition | null {
    if (!title) return null;
    // Titles often lead with a status glyph, such as "✳ Claude Code".
    const text = title.replace(/^[^\p{L}\p{N}]+/u, "").trim().toLowerCase();
    return this.#byTitle.get(text) ?? null;
  }
}

/** The file name of an executable path or `argv0`, without a login `-`. */
export function executableName(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.trim().split(/[\\/]/);
  const base = parts[parts.length - 1] ?? "";
  const name = base.replace(/^-/, "").replace(/\.exe$/i, "");
  return name || null;
}

function sameProcess(owner: MuxStatusRecord["owner"], process: MuxProcess | undefined): boolean {
  // Records name the owner by its process name; the pid is not exposed for
  // foreground processes, so match on the name Rex uses for both.
  return Boolean(owner && process && owner.name === process.name);
}

/**
 * The status records that still speak for the running program: working or
 * blocked records, and any record whose owner is the foreground process or
 * one of its ancestors. A `done` or `error` record left by a program that
 * has since exited does not decide identity (LPT-039).
 */
export function applicableRecords(program: MuxPaneProgram | null | undefined): MuxStatusRecord[] {
  const records = program?.statuses ?? [];
  const chain = [program?.foreground, ...(program?.ancestors ?? [])].filter(Boolean);
  return records.filter((record) => {
    if (record.state === "working" || record.state === "blocked") return true;
    if (!record.owner || !program?.processKnown) return false;
    return chain.some((process) => sameProcess(record.owner, process));
  });
}

/** Resolves a terminal's application from provider facts (LPT-039). */
export function resolveMuxApp(
  program: MuxPaneProgram | null | undefined,
  registry: MuxAppRegistry = defaultMuxAppRegistry,
): MuxAppIdentity {
  const identity = (
    app: MuxAppDefinition,
    evidence: MuxAppEvidence,
  ): MuxAppIdentity => ({ appId: app.id, name: app.name, icon: app.icon, evidence });

  // 1. An applicable status record that names its program.
  for (const record of applicableRecords(program)) {
    const reported = record.effectiveApp ?? record.app;
    if (!reported) continue;
    const app = registry.byStatusApp(reported);
    return app
      ? identity(app, "status")
      : { appId: null, name: reported, icon: MUX_EXECUTABLE_ICON, evidence: "status" };
  }

  const foreground = program?.foreground;
  // 2–3. An agent that started the foreground process keeps its identity
  // while a tool it runs is in front, such as `git` under Claude Code.
  for (const ancestor of program?.ancestors ?? []) {
    if (IGNORED_ANCESTORS.has(ancestor.name)) continue;
    const app = registry.byProcess(ancestor);
    if (app?.kind === "agent") return identity(app, "ancestor");
  }
  if (foreground) {
    const app = registry.byProcess(foreground);
    if (app) return identity(app, "foreground");
    return {
      appId: null,
      name: processLabel(foreground),
      icon: MUX_EXECUTABLE_ICON,
      evidence: "foreground",
    };
  }

  // 4. The title, only while no process is known.
  if (!program?.processKnown) {
    const app = registry.byTitle(program?.title);
    if (app) return identity(app, "title");
  }

  // 5. Nothing to go on.
  return { appId: null, name: "Terminal", icon: MUX_TERMINAL_ICON, evidence: "none" };
}

/** Rex's labelling rule: the first of script, argv0 and name present. */
export function processLabel(process: MuxProcess): string {
  return (
    executableName(process.script) ?? executableName(process.argv0) ?? executableName(process.name) ?? "Program"
  );
}

function lastMatch<T>(items: readonly T[], match: (item: T) => boolean): T | null {
  for (let index = items.length - 1; index >= 0; index--) {
    if (match(items[index]!)) return items[index]!;
  }
  return null;
}

export const defaultMuxAppRegistry = new MuxAppRegistry();
