import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sourceRoot = resolve(fileURLToPath(new URL(".", import.meta.url)));

describe("TerminalPlugin contracts", () => {
  it("registers Open Terminal, New Terminal, and a bottom-panel seed", () => {
    const source = readFileSync(
      resolve(sourceRoot, "terminal-plugin.ts"),
      "utf8",
    );
    const manifest = readFileSync(
      resolve(sourceRoot, "../../package.json"),
      "utf8",
    );
    expect(source).toContain('id: "open-terminal"');
    expect(source).toContain('name: "Open Terminal"');
    expect(source).toContain('name: "New Terminal"');
    expect(source).toContain("getBottomLeaf");
    expect(source).toContain("seedDefaultTerminal");
    expect(source).toContain("registerTerminalSettings");
    expect(source).toContain("refreshHostSessions");
    expect(source).toContain('addRibbonIcon("square-terminal"');
    expect(manifest).toContain('"ghostty-web"');
    expect(manifest).not.toContain('"@xterm/xterm"');
    expect(manifest).not.toContain('"@xterm/addon-fit"');
    expect(manifest).toContain('"./ghostty-vt.wasm"');
    expect(manifest).not.toContain("@lapismd/terminal-host");
    expect(manifest).not.toMatch(/"(?:workspace|link|file):/u);
  });

  it("renders unavailable and error states with design-core Empty", () => {
    const panel = readFileSync(
      resolve(sourceRoot, "terminal-panel.svelte"),
      "utf8",
    );
    const settings = readFileSync(
      resolve(sourceRoot, "register-terminal-settings.ts"),
      "utf8",
    );
    expect(panel).toContain("@lapismd/design-core/shadcn/empty");
    expect(panel).toContain("@lapismd/design-core/workspace/icon");
    expect(panel).toContain("Empty.Root");
    expect(panel).toContain("Empty.Title");
    expect(panel).toContain("Empty.Description");
    expect(panel).toContain("terminal-unavailable");
    expect(panel).toContain("terminal-error");
    expect(panel).toContain("data-testid={testId}");
    expect(panel).toContain(
      "Terminal sessions require a supported native host with terminal access enabled.",
    );
    expect(panel).not.toContain("lapis-terminal-host");
    expect(panel).not.toContain("Terminal server URL");
    expect(settings).not.toContain("terminal-host workspace on web");
  });

  it("subscribes to session output before create and follows the host theme", () => {
    const panel = readFileSync(
      resolve(sourceRoot, "terminal-panel.svelte"),
      "utf8",
    );
    const wrap = readFileSync(
      resolve(sourceRoot, "renderers/wrap-ghostty.ts"),
      "utf8",
    );
    const ghostty = readFileSync(
      resolve(sourceRoot, "renderers/ghostty-engine.ts"),
      "utf8",
    );
    expect(panel.indexOf("plugin.sessions.onOutput(writeBound)")).toBeLessThan(
      panel.indexOf("plugin.sessions.create"),
    );
    expect(panel).toContain("caret-color: transparent");
    expect(panel).toContain("resolveTerminalCreateOptions");
    expect(panel).toContain("createSession");
    expect(panel).toContain("onSessionExit");
    expect(panel).toContain("keepAlive");
    expect(panel).toContain("closeBoundSession");
    expect(panel).toContain("isUnavailableSession");
    expect(panel).not.toContain("process exited");
    expect(panel).toMatch(/\.terminal-panel\s*\{[^}]*padding: 0;/s);
    expect(panel).toContain(".terminal-panel--empty");
    expect(panel).toContain("square-terminal");
    expect(wrap).toContain("resolveTerminalHostTheme");
    expect(wrap).toContain('kind: "ghostty"');
    expect(wrap).toContain("FIT_RESIZE_DEBOUNCE_MS");
    expect(wrap).toContain("writeChunked");
    expect(wrap).toContain("isRangeError");
    expect(wrap).toContain("lastSize");
    expect(panel).toContain("sendResize");
    expect(panel).toContain("lastSent");
    expect(panel).toContain("fitted");
    expect(panel).not.toContain("resize(boundSessionId, 80, 24)");
    expect(ghostty).toContain("resolveTerminalHostTheme");
    expect(ghostty).not.toContain("theme: {}");
    expect(panel).toContain("plugin.createRenderer()");
    expect(panel).not.toContain("fallbackStatus");
  });

  it("routes an exited shell to its owning tab and detaches the final leaf", () => {
    const view = readFileSync(resolve(sourceRoot, "terminal-view.ts"), "utf8");
    const panel = readFileSync(resolve(sourceRoot, "interface/ShellTabPanel.svelte"), "utf8");
    expect(panel).toContain("onSessionExit={exit}");
    expect(view).toContain("if (tab) this.closeTab(tab)");
    expect(view).toContain("this.leaf.detach()");
    expect(view).toContain("requestSaveLayout");
    expect(view).toContain("close-terminal-session");
    expect(view).toContain("square-terminal");
  });
});

describe("terminal multiplexer contracts", () => {
  const muxSource = (name: string) => readFileSync(resolve(sourceRoot, "mux", name), "utf8");

  it("LPT-020 keeps the plugin provider-neutral", () => {
    const files = [
      "mux-types.ts",
      "mux-layout.ts",
      "mux-session-store.svelte.ts",
      "mux-workspace.ts",
      "mux-window-view.ts",
      "mux-commands.ts",
      "mux-window.svelte",
      "mux-split.svelte",
      "mux-pane.svelte",
      "mux-pane-stream.ts",
    ];
    for (const file of files) {
      const source = muxSource(file);
      expect(source, file).not.toMatch(/from\s+["'][^"']*(?:terminal-host|rex-client)/u);
      expect(source, file).not.toMatch(/\bRex[A-Z]\w*/u);
    }
    const fake = readFileSync(resolve(sourceRoot, "terminal-session-fake.ts"), "utf8");
    expect(fake).toContain("mux?: TerminalMuxClient");
    const index = readFileSync(resolve(sourceRoot, "index.ts"), "utf8");
    expect(index).toContain("TerminalMuxClient");
    expect(index).toContain("MuxSessionView");
  });

  it("LPT-021 registers terminal-mux with provider, session, and window state", () => {
    const plugin = readFileSync(resolve(sourceRoot, "terminal-plugin.ts"), "utf8");
    const viewType = muxSource("mux-view-type.ts");
    expect(viewType).toContain('TERMINAL_MUX_VIEW_TYPE = "terminal-mux"');
    expect(viewType).toContain("provider, sessionId, windowId");
    expect(plugin).toContain("TERMINAL_MUX_VIEW_TYPE");
    expect(plugin).toContain("new MuxWindowView(leaf, this)");
  });

  it("LPT-022 registers every rex command", () => {
    const commands = muxSource("mux-commands.ts");
    for (const id of [
      "rex-attach-session",
      "rex-new-session",
      "rex-split-right",
      "rex-split-down",
      "rex-close-pane",
      "rex-new-window",
      "rex-close-window",
      "rex-zoom-pane",
    ]) {
      expect(commands).toContain(`id: "${id}"`);
    }
    expect(commands).toContain("MuxSessionPicker");
    // Sessions are listed across every target Rex (LPT-037).
    expect(commands).toContain("muxSessionChoices");
    expect(muxSource("mux-hosts.ts")).toContain("listSessions");
    expect(commands).toContain("promptConfirm");
  });

  it("LPT-026 closes leaves without provider destroy commands", () => {
    const view = muxSource("mux-window-view.ts");
    const workspace = muxSource("mux-workspace.ts");
    const close = view.slice(view.indexOf("  close(): void"), view.indexOf("  async reveal"));
    expect(close).toContain("this.leaf.detach()");
    expect(close).not.toMatch(/closeWindow|closePane|stop\(/u);
    expect(workspace).toContain("client.detach(sessionId)");
    expect(workspace).not.toMatch(/closeWindow|closePane/u);
  });
});
