import {
  createFakeMuxTerminalClient,
  type FakeMuxControl,
} from "../lib/mux/fake-mux-client";

type FakeMuxClientOptions = NonNullable<Parameters<typeof createFakeMuxTerminalClient>[0]>;
import type { MuxPane } from "../lib/mux/mux-types";
import type { TerminalSessionClient } from "../lib/terminal-session-fake";
import { MUX_PLAYGROUND_WINDOWS, MUX_STORY_SESSION, MUX_STORY_WINDOWS, type MuxStoryScenario } from "./mux-story-scenarios";
import { muxStoryScreen } from "./mux-story-screens";
import { storyPrompt, storyShell } from "./mux-story-shell";

const LOGIN = "Last login: Thu Dec 10 16:58:02 on ttys004";

/**
 * A host terminal client for app-backed stories: Terminal panel sessions and
 * Rex panes both behave like zsh (see `storyShell`), and `mux` is an
 * in-memory Rex with a named session of three windows plus a second session.
 */
export function createStoryTerminalClient(
  extra: Pick<FakeMuxClientOptions, "location" | "rexHostId" | "hosts"> & {
    /** `explicit` adds `launch` and an `attach` that replays a prompt (LPT-045, LPT-046). */
    launch?: "explicit";
    scenario?: MuxStoryScenario;
  } = {},
): {
  client: TerminalSessionClient;
  control: FakeMuxControl;
} {
  const { launch, scenario = "playground", ...muxOptions } = extra;
  const fake = createFakeMuxTerminalClient({
    ...muxOptions,
    screen: (pane) =>
      pane.label === "zsh"
        ? `${LOGIN}\r\n${storyPrompt()}`
        : `${muxStoryScreen(pane)}\r\n${storyPrompt()}`,
    respond: storyShell,
  });
  fake.control.seedSession({
    sessionId: MUX_STORY_SESSION,
    label: scenario === "playground" ? "Onboarding" : "work",
    windows: [MUX_STORY_WINDOWS[scenario], ...(scenario === "playground" ? MUX_PLAYGROUND_WINDOWS : [])],
  });
  if (scenario === "playground") fake.control.seedSession({
    sessionId: "story-release",
    label: "Release 2.4",
    windows: [{ label: "deploy", layout: "server" }],
  });

  const encoder = new TextEncoder();
  const output = new Set<(sessionId: string, bytes: Uint8Array) => void>();
  const exits = new Set<(sessionId: string, code: number | null) => void>();
  const shells = new Map<string, number>();
  let next = 1;
  const emit = (sessionId: string, text: string) => {
    const bytes = encoder.encode(text);
    for (const listener of output) listener(sessionId, bytes);
  };
  const asPane = (sessionId: string) =>
    ({ paneId: sessionId, streamId: sessionId }) as MuxPane;

  const client: TerminalSessionClient = {
    available: true,
    reason: null,
    async create(options) {
      const sessionId = `story-shell-${next++}`;
      shells.set(sessionId, options?.cols ?? 80);
      setTimeout(() => emit(sessionId, `${LOGIN}\r\n${storyPrompt()}`), 0);
      return { sessionId, status: "running" };
    },
    async write(sessionId, data) {
      const cols = shells.get(sessionId);
      if (cols === undefined) return fake.client.write(sessionId, data);
      const reply = storyShell(asPane(sessionId), data, cols);
      if (reply) emit(sessionId, reply);
    },
    async resize(sessionId, cols, rows) {
      if (!shells.has(sessionId)) return fake.client.resize(sessionId, cols, rows);
      shells.set(sessionId, cols);
    },
    async stop(sessionId) {
      if (!shells.delete(sessionId)) return fake.client.stop(sessionId);
      for (const listener of exits) listener(sessionId, 0);
    },
    onOutput(listener) {
      output.add(listener);
      const stop = fake.client.onOutput(listener);
      return () => {
        output.delete(listener);
        stop();
      };
    },
    onExit(listener) {
      exits.add(listener);
      const stop = fake.client.onExit(listener);
      return () => {
        exits.delete(listener);
        stop();
      };
    },
    mux: fake.mux,
    ...(launch
      ? {
          launch,
          async attach(sessionId: string) {
            if (!shells.has(sessionId)) return false;
            setTimeout(() => emit(sessionId, `${LOGIN}\r\n${storyPrompt()}`), 0);
            return true;
          },
        }
      : {}),
  };
  return { client, control: fake.control };
}
