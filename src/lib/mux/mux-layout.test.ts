import { describe, expect, it } from "vitest";
import {
  canFloatPane,
  clampRatio,
  dividerPanes,
  findSplitBetween,
  insertSplit,
  fractionStyle,
  isNewerView,
  layoutRects,
  moveBounds,
  muxWindowTitle,
  paneIds,
  planLeafSync,
  ratioFromPointer,
  removePane,
  splitFlex,
} from "./mux-layout";
import type { MuxNode, MuxSessionView, MuxSplitNode } from "./mux-types";

const rect = { x: 0, y: 0, width: 1, height: 1 };
const pane = (paneId: string): MuxNode => ({ type: "pane", paneId, rect });
const split = (
  splitId: string,
  direction: "row" | "column",
  before: MuxNode,
  after: MuxNode,
  ratio = 0.5,
): MuxSplitNode => ({ type: "split", splitId, direction, ratio, before, after, rect });

// a | (b / c)
const nested = split("s1", "row", pane("a"), split("s2", "column", pane("b"), pane("c")), 0.4);

function view(revision: number): MuxSessionView {
  return {
    provider: "fake",
    sessionId: "s",
    revision,
    label: "s",
    activeWindowId: null,
    windows: [],
    panes: {},
  };
}

describe("mux layout helpers (LPT-024)", () => {
  it("turns split ratios into clamped flex percentages", () => {
    expect(splitFlex(0.4)).toEqual({ before: "40%", after: "60%" });
    expect(splitFlex(0)).toEqual({ before: "5%", after: "95%" });
    expect(splitFlex(Number.NaN)).toEqual({ before: "50%", after: "50%" });
    expect(clampRatio(2)).toBe(0.95);
  });

  it("identifies a divider by the first pane of each subtree", () => {
    expect(dividerPanes(nested)).toEqual({
      direction: "row",
      beforePaneId: "a",
      afterPaneId: "b",
    });
    const inner = nested.after as MuxSplitNode;
    expect(dividerPanes(inner)).toEqual({
      direction: "column",
      beforePaneId: "b",
      afterPaneId: "c",
    });
    // The provider resolves the same split from those panes.
    expect(findSplitBetween(nested, "a", "b")?.splitId).toBe("s1");
    expect(findSplitBetween(nested, "b", "c")?.splitId).toBe("s2");
    expect(findSplitBetween(nested, "c", "a")).toBeNull();
  });

  it("maps a pointer to a ratio along the split direction", () => {
    const box = { left: 100, top: 50, width: 200, height: 100 };
    expect(ratioFromPointer("row", box, { x: 150, y: 0 })).toBe(0.25);
    expect(ratioFromPointer("column", box, { x: 0, y: 125 })).toBe(0.75);
    expect(ratioFromPointer("row", box, { x: 0, y: 0 })).toBe(0.05);
  });

  it("LPT-025 drops stale and equal revisions", () => {
    expect(isNewerView(null, view(1))).toBe(true);
    expect(isNewerView(view(3), view(4))).toBe(true);
    expect(isNewerView(view(3), view(3))).toBe(false);
    expect(isNewerView(view(3), view(2))).toBe(false);
  });

  it("inserts, removes, and lays out panes", () => {
    const grown = insertSplit(pane("a"), {
      anchorPaneId: "a",
      newPaneId: "b",
      splitId: "s",
      direction: "row",
      side: "after",
    });
    expect(paneIds(grown)).toEqual(["a", "b"]);
    const before = insertSplit(pane("a"), {
      anchorPaneId: "a",
      newPaneId: "b",
      splitId: "s",
      direction: "row",
      side: "before",
    });
    expect(paneIds(before)).toEqual(["b", "a"]);
    expect(removePane(nested, "b")).toMatchObject({
      splitId: "s1",
      after: { type: "pane", paneId: "c" },
    });
    expect(removePane(pane("a"), "a")).toBeNull();
    const laid = layoutRects(nested, { x: 0, y: 0, width: 1, height: 1 }) as MuxSplitNode;
    expect(laid.before.rect).toEqual({ x: 0, y: 0, width: 0.4, height: 1 });
    expect(laid.after.rect).toEqual({ x: 0.4, y: 0, width: 0.6, height: 1 });
    const inner = laid.after as MuxSplitNode;
    expect(inner.before.rect).toEqual({ x: 0.4, y: 0, width: 0.6, height: 0.5 });
    expect(inner.after.rect).toEqual({ x: 0.4, y: 0.5, width: 0.6, height: 0.5 });
  });

  it("LPT-028 positions fractional bounds as window percentages", () => {
    expect(fractionStyle({ x: 0.5, y: 0.1, width: 0.42, height: 0.35 })).toEqual({
      left: "50%",
      top: "10%",
      width: "42%",
      height: "35%",
    });
    expect(fractionStyle({ x: -1, y: 2, width: 0.333333, height: 1 })).toMatchObject({
      left: "0%",
      top: "100%",
      width: "33.33%",
    });
  });

  it("LPT-023 plans leaves: close gone windows, open only new ones", () => {
    expect(planLeafSync(["w1", "w2"], [], null)).toEqual({ open: ["w1", "w2"], close: [] });
    // A window whose leaf the user closed stays closed.
    expect(planLeafSync(["w1", "w2"], ["w1"], ["w1", "w2"])).toEqual({ open: [], close: [] });
    expect(planLeafSync(["w1", "w3"], ["w1", "w2"], ["w1", "w2"])).toEqual({
      open: ["w3"],
      close: ["w2"],
    });
  });
});

describe("floating layer movement (LPT-031)", () => {
  it("offsets bounds and keeps the layer inside the window", () => {
    const bounds = { x: 0.5, y: 0.1, width: 0.4, height: 0.3 };
    expect(moveBounds(bounds, -0.2, 0.1)).toEqual({ ...bounds, x: 0.3, y: expect.closeTo(0.2) });
    expect(moveBounds(bounds, 0.5, -0.5)).toEqual({ ...bounds, x: 0.6, y: 0 });
    expect(moveBounds({ x: 0, y: 0, width: 1.2, height: 1 }, 0.3, 0.3)).toMatchObject({ x: 0, y: 0 });
  });
});

describe("float availability (LPT-031)", () => {
  const layer = (layerId: string, root: MuxNode, floating = false) => ({
    layerId,
    floating,
    minimized: false,
    bounds: floating ? { x: 0.5, y: 0.1, width: 0.4, height: 0.3 } : null,
    root,
  });
  const win = (...layers: ReturnType<typeof layer>[]) => ({
    windowId: "w",
    label: "w",
    focusedPaneId: null,
    zoomedPaneId: null,
    layers,
  });

  it("keeps the only tiled pane from floating", () => {
    expect(canFloatPane(win(layer("base", pane("a"))), "a")).toBe(false);
    // A floating layer does not count towards the tiled layer.
    const withFloat = win(layer("base", pane("a")), layer("f", pane("b"), true));
    expect(canFloatPane(withFloat, "a")).toBe(false);
  });

  it("floats a tiled pane once the tiled layer has another", () => {
    const two = win(layer("base", split("s", "row", pane("a"), pane("b"))));
    expect(canFloatPane(two, "a")).toBe(true);
    expect(canFloatPane(two, "b")).toBe(true);
  });

  it("always lets a floating pane dock back", () => {
    const withFloat = win(layer("base", pane("a")), layer("f", pane("b"), true));
    expect(canFloatPane(withFloat, "b")).toBe(true);
  });

  it("refuses panes outside the window", () => {
    expect(canFloatPane(win(layer("base", pane("a"))), "zz")).toBe(false);
  });
});

describe("window leaf titles (LPT-032)", () => {
  const window = (windowId: string, label: string) => ({
    windowId,
    label,
    focusedPaneId: null,
    zoomedPaneId: null,
    layers: [],
  });

  it("names the session, adding the window only when there are several", () => {
    const one = { ...view(1), label: "Onboarding", windows: [window("w1", "zsh")] };
    expect(muxWindowTitle(one, "w1")).toBe("Onboarding");
    const two = { ...one, windows: [window("w1", "zsh"), window("w2", "logs")] };
    expect(muxWindowTitle(two, "w2")).toBe("Onboarding · logs");
    expect(muxWindowTitle(two, "w2", true)).toBe("Onboarding");
  });

  it("falls back to the window label for an unnamed session", () => {
    const unnamed = { ...view(1), label: "s", windows: [window("w1", "zsh")] };
    expect(muxWindowTitle(unnamed, "w1")).toBe("zsh");
    expect(muxWindowTitle(null, "w1")).toBe("Terminal window");
  });
});
