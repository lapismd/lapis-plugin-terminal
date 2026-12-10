import type { MuxPane } from "../lib/mux/mux-types";

/**
 * A small zsh stand-in for the Rex playground story: line editing, a few
 * commands, and zsh's PROMPT_SP marker. Like zsh, output that ends without a
 * newline is followed by `%` and padding to the shell's column count, so a
 * renderer whose width differs from the shell's shows a stray `%`.
 */
const ESC = "\u001b[";
const reset = `${ESC}0m`;
const color = (code: string) => (text: string) => `${ESC}${code}m${text}${reset}`;
const cyan = color("36");
const blue = color("1;34");
const green = color("32");
const red = color("31");
const dim = color("2");
const magenta = color("35");

type ShellState = { line: string; cwd: string };

const states = new Map<string, ShellState>();

export function storyPrompt(cwd = "~"): string {
  return `${cyan(cwd)} ${magenta("❯")} `;
}

/** PROMPT_SP: mark a partial line, then let the prompt start on a clean row. */
function promptSp(cols: number): string {
  return `${ESC}7m%${reset}${" ".repeat(Math.max(0, cols - 1))}\r \r`;
}

const LISTING = [
  `${blue("code")}  ${blue("Documents")}  ${blue("Downloads")}  ${blue("notes")}`,
  `${green("deploy.sh")}  README.md  ${magenta("logo.png")}  ${red("release.tar.gz")}`,
];

function run(command: string, state: ShellState): string {
  const [name, ...args] = command.trim().split(/\s+/);
  switch (name) {
    case undefined:
    case "":
      return "";
    case "ls":
      return `${LISTING.join("\r\n")}\r\n`;
    case "pwd":
      return `/Users/demo${state.cwd === "~" ? "" : `/${state.cwd.replace(/^~\//, "")}`}\r\n`;
    case "cd":
      state.cwd = args[0] && args[0] !== "~" ? `~/${args[0]}` : "~";
      return "";
    case "echo":
      return `${args.join(" ")}\r\n`;
    // Output without a trailing newline triggers PROMPT_SP, as in zsh.
    case "printf":
      return args.join(" ").replace(/^["']|["']$/g, "");
    case "date":
      return "Thu Dec 10 17:00:00 GMT 2026\r\n";
    case "clear":
      return `${ESC}H${ESC}2J`;
    case "git":
      return [
        `On branch ${green("main")}`,
        "Changes not staged for commit:",
        `\t${red("modified:   src/lib/mux/mux-pane.svelte")}`,
        "",
      ].join("\r\n");
    case "help":
      return `${dim("try: ls, pwd, cd <dir>, echo, printf <text>, date, git status, clear")}\r\n`;
    default:
      return `zsh: command not found: ${name}\r\n`;
  }
}

/** `respond` for `createFakeMuxTerminalClient`: one shell per pane. */
export function storyShell(pane: MuxPane, data: string, cols: number): string {
  const key = pane.streamId ?? pane.paneId;
  let state = states.get(key);
  if (!state) states.set(key, (state = { line: "", cwd: "~" }));
  let out = "";
  // Arrow and function keys are not edited in this stand-in.
  const typed = data.replace(/\u001b(?:\[[0-9;?]*[A-Za-z~]|O.)/g, "");
  for (const char of typed) {
    if (char === "\r") {
      const output = run(state.line, state);
      state.line = "";
      out += "\r\n" + output;
      if (output && !output.endsWith("\n") && !output.endsWith(`${ESC}2J`)) {
        out += promptSp(cols);
      }
      out += storyPrompt(state.cwd);
    } else if (char === "\u007f") {
      if (state.line) {
        state.line = state.line.slice(0, -1);
        out += "\b \b";
      }
    } else if (char === "\u0003") {
      state.line = "";
      out += `^C\r\n${storyPrompt(state.cwd)}`;
    } else if (char >= " ") {
      state.line += char;
      out += char;
    }
  }
  return out;
}
