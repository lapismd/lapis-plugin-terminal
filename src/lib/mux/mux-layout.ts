import type {
  MuxDirection,
  MuxLayer,
  MuxNode,
  MuxRect,
  MuxSessionView,
  MuxSplitNode,
  MuxSplitSide,
  MuxWindow,
} from "./mux-types";

export const MIN_SPLIT_RATIO = 0.05;
export const MAX_SPLIT_RATIO = 0.95;

export function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

/** Flex percentages for the two children of a split. */
export function splitFlex(ratio: number): { before: string; after: string } {
  const before = Math.round(clampRatio(ratio) * 10_000) / 100;
  const after = Math.round((100 - before) * 100) / 100;
  return { before: `${before}%`, after: `${after}%` };
}

export function firstPaneId(node: MuxNode): string {
  return node.type === "pane" ? node.paneId : firstPaneId(node.before);
}

export function paneIds(node: MuxNode): string[] {
  return node.type === "pane"
    ? [node.paneId]
    : [...paneIds(node.before), ...paneIds(node.after)];
}

export function windowPaneIds(window: MuxWindow): string[] {
  return window.layers.flatMap((layer) => paneIds(layer.root));
}

export function containsPane(node: MuxNode, paneId: string): boolean {
  if (node.type === "pane") return node.paneId === paneId;
  return containsPane(node.before, paneId) || containsPane(node.after, paneId);
}

/**
 * Panes that identify a divider. The first pane on each side has this split
 * as its innermost common ancestor, so the provider resolves the same split.
 */
export function dividerPanes(split: MuxSplitNode): {
  direction: MuxDirection;
  beforePaneId: string;
  afterPaneId: string;
} {
  return {
    direction: split.direction,
    beforePaneId: firstPaneId(split.before),
    afterPaneId: firstPaneId(split.after),
  };
}

/** The innermost split whose `before` holds one pane and `after` the other. */
export function findSplitBetween(
  node: MuxNode,
  beforePaneId: string,
  afterPaneId: string,
): MuxSplitNode | null {
  if (node.type === "pane") return null;
  const inner =
    findSplitBetween(node.before, beforePaneId, afterPaneId) ??
    findSplitBetween(node.after, beforePaneId, afterPaneId);
  if (inner) return inner;
  return containsPane(node.before, beforePaneId) &&
    containsPane(node.after, afterPaneId)
    ? node
    : null;
}

/** Ratio for a pointer position inside a split container's client box. */
export function ratioFromPointer(
  direction: MuxDirection,
  box: { left: number; top: number; width: number; height: number },
  pointer: { x: number; y: number },
): number {
  const ratio =
    direction === "row"
      ? (pointer.x - box.left) / Math.max(1, box.width)
      : (pointer.y - box.top) / Math.max(1, box.height);
  return clampRatio(ratio);
}

/** True when `incoming` should replace `current`. Stale revisions drop. */
export function isNewerView(
  current: MuxSessionView | null | undefined,
  incoming: MuxSessionView,
): boolean {
  if (!current) return true;
  return incoming.revision > current.revision;
}

export function baseLayer(window: MuxWindow): MuxLayer | null {
  return window.layers.find((layer) => !layer.floating) ?? null;
}

/** CSS position for a fractional rect, clamped to the window. */
export function fractionStyle(rect: MuxRect): {
  left: string;
  top: string;
  width: string;
  height: string;
} {
  const pct = (value: number) =>
    `${Math.round(Math.max(0, Math.min(1, value)) * 10_000) / 100}%`;
  return { left: pct(rect.x), top: pct(rect.y), width: pct(rect.width), height: pct(rect.height) };
}

/**
 * Whether the float toggle may act on a pane (LPT-031). A floating pane can
 * always dock; a tiled pane floats only when its tiled layer keeps another
 * pane, so floating never empties the tiled layer.
 */
export function canFloatPane(window: MuxWindow, paneId: string): boolean {
  const layer = window.layers.find((entry) => containsPane(entry.root, paneId));
  if (!layer) return false;
  return layer.floating || paneIds(layer.root).length > 1;
}

export function floatingLayers(window: MuxWindow): MuxLayer[] {
  return window.layers.filter((layer) => layer.floating && !layer.minimized);
}

export function minimizedLayers(window: MuxWindow): MuxLayer[] {
  return window.layers.filter((layer) => layer.floating && layer.minimized);
}

export function findWindow(
  view: MuxSessionView | null | undefined,
  windowId: string,
): MuxWindow | null {
  return view?.windows.find((window) => window.windowId === windowId) ?? null;
}

export function findWindowOfPane(
  view: MuxSessionView,
  paneId: string,
): MuxWindow | null {
  return (
    view.windows.find((window) =>
      window.layers.some((layer) => containsPane(layer.root, paneId)),
    ) ?? null
  );
}

/** The whole window as a fractional rect. */
export const FULL_WINDOW_RECT: MuxRect = { x: 0, y: 0, width: 1, height: 1 };

/** Lay out fractional rects for a tree inside `rect` from split ratios. */
export function layoutRects(node: MuxNode, rect: MuxRect): MuxNode {
  if (node.type === "pane") return { ...node, rect };
  const horizontal = node.direction === "row";
  const ratio = clampRatio(node.ratio);
  const first = (horizontal ? rect.width : rect.height) * ratio;
  const second = (horizontal ? rect.width : rect.height) - first;
  const beforeRect: MuxRect = horizontal
    ? { ...rect, width: first }
    : { ...rect, height: first };
  const afterRect: MuxRect = horizontal
    ? { ...rect, x: rect.x + first, width: second }
    : { ...rect, y: rect.y + first, height: second };
  return {
    ...node,
    rect,
    before: layoutRects(node.before, beforeRect),
    after: layoutRects(node.after, afterRect),
  };
}

/** Replace `anchorPaneId` with a split holding it and `newPaneId`. */
export function insertSplit(
  node: MuxNode,
  request: {
    anchorPaneId: string;
    newPaneId: string;
    splitId: string;
    direction: MuxDirection;
    side: MuxSplitSide;
    ratio?: number;
  },
): MuxNode {
  if (node.type === "pane") {
    if (node.paneId !== request.anchorPaneId) return node;
    const created: MuxNode = { type: "pane", paneId: request.newPaneId, rect: node.rect };
    const anchor: MuxNode = { ...node };
    return {
      type: "split",
      splitId: request.splitId,
      direction: request.direction,
      ratio: clampRatio(request.ratio ?? 0.5),
      before: request.side === "before" ? created : anchor,
      after: request.side === "before" ? anchor : created,
      rect: node.rect,
    };
  }
  return {
    ...node,
    before: insertSplit(node.before, request),
    after: insertSplit(node.after, request),
  };
}

/** Remove a pane; its sibling takes the parent split's place. */
export function removePane(node: MuxNode, paneId: string): MuxNode | null {
  if (node.type === "pane") return node.paneId === paneId ? null : node;
  const before = removePane(node.before, paneId);
  const after = removePane(node.after, paneId);
  if (!before) return after;
  if (!after) return before;
  return { ...node, before, after };
}

export function setSplitRatio(
  node: MuxNode,
  splitId: string,
  ratio: number,
): MuxNode {
  if (node.type === "pane") return node;
  if (node.splitId === splitId) return { ...node, ratio: clampRatio(ratio) };
  return {
    ...node,
    before: setSplitRatio(node.before, splitId, ratio),
    after: setSplitRatio(node.after, splitId, ratio),
  };
}

/**
 * Leaves to open and close for a new provider view (LPT-023).
 *
 * Leaves whose window is gone close. A window opens a leaf only when it is
 * new since `previousWindowIds`, so a leaf the user closed stays closed while
 * its window lives on. Pass `null` on an explicit attach to open every
 * window. `open` keeps provider order.
 */
export function planLeafSync(
  windowIds: readonly string[],
  openWindowIds: readonly string[],
  previousWindowIds: readonly string[] | null,
): { open: string[]; close: string[] } {
  const wanted = new Set(windowIds);
  const present = new Set(openWindowIds);
  const known = new Set(previousWindowIds ?? []);
  return {
    open: windowIds.filter((id) => !present.has(id) && !known.has(id)),
    close: openWindowIds.filter((id) => !wanted.has(id)),
  };
}

/** Offset floating bounds by a window-fraction delta, kept inside the window. */
export function moveBounds(bounds: MuxRect, dx: number, dy: number): MuxRect {
  const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));
  return {
    ...bounds,
    x: clamp(bounds.x + dx, 1 - bounds.width),
    y: clamp(bounds.y + dy, 1 - bounds.height),
  };
}

/**
 * Tab title for a window leaf: the active session name with a window label fallback (LPT-032).
 */
export function muxWindowTitle(
  view: MuxSessionView | null | undefined,
  windowId: string,
  separateWorkspaceTabs = false,
): string {
  if (!view) return "Terminal window";
  const window = findWindow(view, windowId);
  const session = view.label && view.label !== view.sessionId ? view.label : "";
  if (!window) return session || "Terminal window";
  if (!session) return window.label;
  return !separateWorkspaceTabs && view.windows.length > 1 ? session + " · " + window.label : session;
}
