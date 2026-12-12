import type { FakeMuxWindowSpec } from "../lib/mux/fake-mux-client";

export type MuxStoryScenario =
  | "two-way"
  | "nested"
  | "zoomed"
  | "floating"
  | "minimized"
  | "foreign"
  | "remote"
  | "unavailable"
  | "single"
  | "playground";

export const MUX_STORY_SESSION = "story";

/** Fake provider windows behind each `Plugins/Terminal/Rex/*` story. */
export const MUX_STORY_WINDOWS: Record<MuxStoryScenario, FakeMuxWindowSpec> = {
  "two-way": {
    label: "editor",
    layout: { direction: "row", before: "editor", after: "server" },
  },
  nested: {
    label: "dev",
    layout: {
      direction: "row",
      ratio: 0.45,
      before: "editor",
      after: { direction: "column", before: "server", after: "tests" },
    },
  },
  zoomed: {
    label: "editor",
    layout: { direction: "row", before: "editor", after: "server" },
    zoomed: "editor",
    focused: "editor",
  },
  floating: {
    label: "dev",
    // The floating layer sits over the tiled divider (stacking regression).
    layout: { direction: "row", before: "editor", after: "server" },
    floating: [{ layout: "scratch", bounds: { x: 0.3, y: 0.1, width: 0.42, height: 0.35 } }],
  },
  minimized: {
    label: "dev",
    layout: "editor",
    floating: [{ layout: "htop", minimized: true }],
  },
  foreign: {
    label: "shared",
    // Not the default 80 columns, so a renderer that ignores the grid shows.
    layout: { label: "pairing", ownership: "other", size: { cols: 132, rows: 20 } },
  },
  remote: {
    label: "fleet",
    layout: {
      direction: "row",
      before: { label: "build-box", remote: true },
      after: {
        direction: "column",
        before: { label: "gpu-box", remote: true, attachable: false },
        after: { label: "image-viewer", kind: "unsupported" },
      },
    },
  },
  unavailable: { label: "editor", layout: "editor" },
  single: { label: "zsh", layout: "zsh", focused: "zsh" },
  playground: {
    label: "zsh ~",
    layout: {
      direction: "row",
      ratio: 0.55,
      before: "zsh",
      after: {
        direction: "column",
        before: "server",
        after: { label: "pairing", ownership: "other", size: { cols: 72, rows: 14 } },
      },
    },
    focused: "zsh",
  },
};

/** Further windows of the playground session, behind the header tabs. */
export const MUX_PLAYGROUND_WINDOWS: FakeMuxWindowSpec[] = [
  { label: "logs", layout: "tests" },
  { label: "scratch", layout: "scratch" },
];
