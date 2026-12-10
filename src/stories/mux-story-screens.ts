import type { MuxPane } from "../lib/mux/mux-types";

/**
 * Representative ANSI screens for the `Plugins/Terminal/Rex/*` stories, so
 * the pane cards show real colour output rather than a bare prompt.
 */
const ESC = "\u001b[";
const reset = `${ESC}0m`;
const sgr = (codes: string) => (text: string) => `${ESC}${codes}m${text}${reset}`;
const bold = sgr("1");
const dim = sgr("2");
const red = sgr("31");
const green = sgr("32");
const yellow = sgr("33");
const blue = sgr("34");
const magenta = sgr("35");
const cyan = sgr("36");
const boldBlue = sgr("1;34");
const boldGreen = sgr("1;32");
const inverseGreen = sgr("30;42");
const inverseRed = sgr("97;41");

const prompt = (cwd: string, branch = "main") =>
  `${boldGreen("➜")}  ${cyan(cwd)} ${blue("git:(")}${red(branch)}${blue(")")} `;

function lines(...rows: string[]): string {
  return rows.join("\r\n");
}

function palette(): string {
  const swatch = (code: number) => `${ESC}48;5;${code}m  ${reset}`;
  const standard = Array.from({ length: 16 }, (_, i) => swatch(i)).join("");
  const ramp = Array.from({ length: 24 }, (_, i) => {
    const r = Math.round(255 * (i / 23));
    const b = 255 - r;
    return `${ESC}48;2;${r};96;${b}m ${reset}`;
  }).join("");
  return lines(`${dim("ansi")} ${standard}`, `${dim("24-bit")} ${ramp}`);
}

const SCREENS: Record<string, () => string> = {
  editor: () =>
    lines(
      `${prompt("lapis-plugin-terminal", "feat/rex-mux-ui")}git diff --stat`,
      ` src/lib/mux/mux-pane.svelte   | ${green("++++++++++")}${red("---")}`,
      ` src/lib/mux/mux-split.svelte  | ${green("++++++")}${red("--")}`,
      ` src/lib/mux/mux-window.svelte | ${green("+++++")}${red("-")}`,
      ` 3 files changed, ${green("21 insertions(+)")}, ${red("6 deletions(-)")}`,
      `${prompt("lapis-plugin-terminal", "feat/rex-mux-ui")}git status -s`,
      ` ${red("M")} src/lib/mux/mux-pane.svelte`,
      ` ${green("A")} src/stories/mux-story-screens.ts`,
      `${red("??")} notes.md`,
      palette(),
      `${prompt("lapis-plugin-terminal", "feat/rex-mux-ui")}`,
    ),
  server: () =>
    lines(
      `${dim(">")} storefront@2.3.0 dev`,
      `${dim(">")} vite`,
      "",
      `  ${boldGreen("VITE")} ${green("v7.1.4")}  ${dim("ready in")} ${bold("312")} ${dim("ms")}`,
      "",
      `  ${green("➜")}  ${bold("Local:")}   ${cyan("http://localhost:5173/")}`,
      `  ${green("➜")}  ${bold("Network:")} ${dim("use --host to expose")}`,
      "",
      `${dim("10:38:52")} ${boldBlue("[vite]")} ${green("hmr update")} ${dim("/src/checkout/Sheet.tsx")}`,
      `${dim("10:39:20")} ${boldBlue("[vite]")} ${green("hmr update")} ${dim("/src/checkout/Pay.tsx")}`,
      `${dim("10:41:47")} ${boldBlue("[vite]")} ${yellow("page reload")} ${dim("src/main.ts")}`,
      `${dim("10:42:16")} ${boldBlue("[vite]")} ${red("Internal server error:")} Unexpected token`,
    ),
  tests: () =>
    lines(
      `${prompt("storefront")}pnpm vitest run checkout`,
      "",
      ` ${inverseGreen(" RUN ")} ${cyan("v4.1.5")} ${dim("/code/storefront")}`,
      "",
      ` ${green("✓")} src/checkout/PaymentStep.test.ts ${dim("(6 tests)")} ${yellow("412ms")}`,
      ` ${green("✓")} src/checkout/CheckoutSheet.test.ts ${dim("(5 tests)")} ${dim("88ms")}`,
      ` ${red("×")} src/checkout/ApplePay.test.ts ${dim("(3 tests | 1 failed)")}`,
      `   ${red("×")} falls back to the card form`,
      "",
      ` ${inverseRed(" FAIL ")} ${red("expected 'card' to be 'apple-pay'")}`,
      "",
      ` ${dim("Test Files")}  ${red(bold("1 failed"))} | ${green(bold("2 passed"))} ${dim("(3)")}`,
      `      ${dim("Tests")}  ${red(bold("1 failed"))} | ${green(bold("13 passed"))} ${dim("(14)")}`,
    ),
  scratch: () =>
    lines(
      `${prompt("~")}ls -la`,
      `${boldBlue(".")}  ${boldBlue("..")}  ${boldBlue("code")}  ${boldBlue("Downloads")}`,
      `${green("deploy.sh")}  notes.md  ${magenta("logo.png")}  ${red("release.tar.gz")}`,
      `${prompt("~")}`,
    ),
  pairing: () =>
    lines(
      `${magenta("pairing")} ${dim("— shared with another client at 80×20")}`,
      `${prompt("lapis-server")}cargo check`,
      `${boldGreen("    Checking")} rex-client v0.4.0`,
      `${bold(yellow("warning"))}${bold(": unused variable: `size`")}`,
      `  ${boldBlue("-->")} src/mux.rs:42:9`,
      `${boldGreen("    Finished")} dev profile in 3.21s`,
      `${prompt("lapis-server")}`,
    ),
};

/** Screen for a story pane: a coloured transcript, or label and prompt. */
export function muxStoryScreen(pane: MuxPane): string {
  return SCREENS[pane.label]?.() ?? lines(bold(pane.label), `${prompt("~")}`);
}
