import { resolveTerminalHostTheme, type TerminalHostTheme } from "./host-theme";
import { createLoginBannerMuter } from "./login-banner";
import type {
  TerminalRenderer,
  TerminalCursorStyle,
  TerminalRendererSize,
} from "./terminal-renderer";

export type GhosttyTerminal = {
  open(parent: HTMLElement): void;
  write(data: string | Uint8Array, callback?: () => void): void;
  resize(cols: number, rows: number): void;
  /** Patched ghostty-web: the CSS size the canvas fills. */
  resizeViewport?(width: number, height: number): void;
  dispose(): void;
  loadAddon(addon: { activate(terminal: never): void; dispose(): void }): void;
  onData: (listener: (data: string) => void) => EventSubscription;
  onResize: (
    listener: (size: TerminalRendererSize) => void,
  ) => EventSubscription;
  focus?: () => void;
  options?: {
    fontFamily?: string;
    fontSize?: number;
    theme?: Partial<TerminalHostTheme>;
    cursorBlink?: boolean;
    cursorStyle?: "block" | "underline" | "bar";
  };
  renderer?: {
    setTheme?(theme: TerminalHostTheme): void;
    getMetrics?(): { width: number; height: number };
  };
  buffer?: { active: { cursorX: number; cursorY: number } };
  /** Lines scrolled back from the bottom; 0 when following output. */
  getViewportY?(): number;
  onRender?: (listener: (value: unknown) => void) => EventSubscription;
  onCursorMove?: (listener: (value: unknown) => void) => EventSubscription;
};

/** Terminals without keyboard focus draw the dotted idle cursor instead. */
const idle = new WeakSet<GhosttyTerminal>();

export type GhosttyFitAddon = {
  fit(): void;
  observeResize?: () => void;
  dispose(): void;
};

export const FIT_RESIZE_DEBOUNCE_MS = 100;
const GHOSTTY_WRITE_CHUNK = 4096;

type EventSubscription = { dispose(): void } | (() => void) | void;

export function wrapGhosttyRenderer(
  terminal: GhosttyTerminal,
  fit: GhosttyFitAddon,
): TerminalRenderer {
  const dataListeners = new Set<(data: string) => void>();
  const resizeListeners = new Set<(size: TerminalRendererSize) => void>();
  let lastSize: TerminalRendererSize | null = null;
  let opened = false;
  let disposed = false;
  /** A size another client imposes; fitting to the host is suspended. */
  let fixed: TerminalRendererSize | null = null;
  const subscriptions: Array<() => void> = [];
  /** Cleared by setActive(false); the cursor then stays idle. */
  let paneActive = true;
  let cursor = {style:"block" as TerminalCursorStyle, blink:true};
  let refreshFocus: (() => void) | null = null;
  const muteLoginBanner = createLoginBannerMuter();

  return {
    kind: "ghostty",
    mount(element, options) {
      if (disposed) throw new Error("ghostty renderer is disposed");
      applyHostTheme(element, terminal, false);
      terminal.loadAddon(fit as never);
      const previousFocus = activeElementOf(element);
      const keepFocus = options?.focus === false || Boolean(
        previousFocus && previousFocus !== element.ownerDocument?.body &&
        !element.contains(previousFocus) && !previousFocus.contains(element)
      );
      terminal.open(element);
      opened = true;
      subscriptions.push(
        subscribe(terminal.onData, (data) => {
          for (const listener of dataListeners) listener(data);
        }),
        subscribe(terminal.onResize, (size) => {
          lastSize = size;
          for (const listener of resizeListeners) listener(size);
        }),
        observeHostResize(element, () => {
          if (!disposed && !fixed) fit.fit();
        }),
        observeHostTheme(element, terminal),
        observeFocus(element, terminal, () => paneActive, () => cursor, (apply) => {
          refreshFocus = apply;
        }),
      );
      if (fixed) holdGrid(terminal, fixed);
      else fit.fit();
      if (keepFocus) {
        // Ghostty open() focuses now and again on the next task. Hand focus
        // back so a background mux pane does not take it from the active one.
        restoreFocus(element, previousFocus);
        const timer = setTimeout(() => {
          if (!disposed) restoreFocus(element, previousFocus);
        }, 0);
        subscriptions.push(() => clearTimeout(timer));
        return;
      }
      const active = element.ownerDocument?.activeElement;
      if (
        !active ||
        active === element.ownerDocument?.body ||
        element.contains(active) ||
        active.contains(element)
      ) {
        terminal.focus?.();
      }
    },
    dispose() {
      disposed = true;
      for (const unsubscribe of subscriptions.splice(0)) unsubscribe();
      dataListeners.clear();
      resizeListeners.clear();
      if (opened) terminal.dispose();
      opened = false;
    },
    write(bytes) {
      if (disposed || !opened) return;
      try {
        for (const part of muteLoginBanner(bytes)) {
          writeChunked(terminal, part);
        }
      } catch (error) {
        if (!isRangeError(error)) throw error;
      }
    },
    resize(cols, rows) {
      if (!disposed && opened) terminal.resize(cols, rows);
    },
    setFont(family, sizePx) {
      if (disposed || !terminal.options) return;
      terminal.options.fontFamily = family;
      terminal.options.fontSize = sizePx;
      if (!opened) return;
      if (fixed) holdGrid(terminal, fixed);
      else fit.fit();
    },
    setCursor(style,blink) { cursor = {style,blink}; refreshFocus?.(); },
    setActive(next) {
      if (paneActive === next) return;
      paneActive = next;
      refreshFocus?.();
    },
    setFixedSize(size) {
      if (size?.cols === fixed?.cols && size?.rows === fixed?.rows) return;
      fixed = size;
      if (disposed || !opened) return;
      if (size) holdGrid(terminal, size);
      else fit.fit();
    },
    onData(listener) {
      dataListeners.add(listener);
      return () => dataListeners.delete(listener);
    },
    onResize(listener) {
      resizeListeners.add(listener);
      if (lastSize) listener(lastSize);
      return () => resizeListeners.delete(listener);
    },
  };
}

/**
 * Resizes to an imposed grid and sizes the canvas viewport to that grid. The
 * patched renderer draws into the last fitted viewport, so an earlier fit would
 * otherwise clip the imposed grid to the old element size (LPT-027).
 */
function holdGrid(terminal: GhosttyTerminal, size: TerminalRendererSize): void {
  terminal.resize(size.cols, size.rows);
  const metrics = terminal.renderer?.getMetrics?.();
  if (!metrics || metrics.width <= 0 || metrics.height <= 0) return;
  terminal.resizeViewport?.(size.cols * metrics.width, size.rows * metrics.height);
}

function activeElementOf(element: HTMLElement): Element | null {
  return element.ownerDocument?.activeElement ?? null;
}

function restoreFocus(element: HTMLElement, previous: Element | null): void {
  const active = activeElementOf(element);
  if (!active || typeof element.contains !== "function" || !element.contains(active)) return;
  if (previous && previous !== active && "focus" in previous && previous.isConnected) {
    (previous as HTMLElement).focus();
    return;
  }
  if ("blur" in active) (active as HTMLElement).blur();
}

function subscribe<T>(
  event: (listener: (value: T) => void) => EventSubscription,
  listener: (value: T) => void,
): () => void {
  const subscription = event(listener);
  if (typeof subscription === "function") return subscription;
  if (subscription) return () => subscription.dispose();
  return () => {};
}

function writeChunked(
  terminal: GhosttyTerminal,
  bytes: string | Uint8Array,
): void {
  if (bytes.length <= GHOSTTY_WRITE_CHUNK) {
    terminal.write(bytes);
    return;
  }
  for (let index = 0; index < bytes.length; index += GHOSTTY_WRITE_CHUNK) {
    terminal.write(bytes.slice(index, index + GHOSTTY_WRITE_CHUNK));
  }
}

function isRangeError(error: unknown): boolean {
  return (
    error instanceof RangeError ||
    (error instanceof Error && /offset is out of bounds/i.test(error.message))
  );
}

function observeHostResize(
  element: HTMLElement,
  onResize: () => void,
): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new ResizeObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(onResize, FIT_RESIZE_DEBOUNCE_MS);
  });
  observer.observe(element);
  return () => {
    if (timer) clearTimeout(timer);
    observer.disconnect();
  };
}

/**
 * Only the terminal holding keyboard focus shows a blinking block cursor.
 * The others hide the canvas cursor (drawn in the background colour) and show
 * a steady dotted cell outline, so several visible terminals do not all
 * appear active (LPT-033).
 */
function observeFocus(
  element: HTMLElement,
  terminal: GhosttyTerminal,
  isActive: () => boolean,
  cursor: () => {style:TerminalCursorStyle; blink:boolean},
  expose?: (apply: () => void) => void,
): () => void {
  const outline = createIdleCursor(element, terminal);
  let wasFocused: boolean | null = null;
  const apply = () => {
    const current = element.ownerDocument?.activeElement ?? null;
    const focused = isActive() && Boolean(current && element.contains(current));
    terminal.options ??= {};
    const blink = focused && cursor().blink;
    if (terminal.options.cursorBlink !== blink) terminal.options.cursorBlink = blink;
    const style = focused ? cursor().style : "bar";
    if (terminal.options.cursorStyle !== style) terminal.options.cursorStyle = style;
    if (wasFocused !== focused) {
      wasFocused = focused;
      if (focused) idle.delete(terminal);
      else idle.add(terminal);
      terminal.renderer?.setTheme?.(cursorTheme(element, terminal));
    }
    outline.update();
  };
  const stopOutline = outline.dispose;
  expose?.(apply);
  apply();
  if (typeof element.addEventListener !== "function") return stopOutline;
  // Focus moves inside the terminal on the same task; settle before reading.
  // Watch the whole document: a terminal that never held focus must still
  // notice when focus settles elsewhere.
  const later = () => queueMicrotask(apply);
  const doc = element.ownerDocument;
  const target: Pick<HTMLElement, "addEventListener" | "removeEventListener"> =
    typeof doc?.addEventListener === "function" ? doc : element;
  target.addEventListener("focusin", later);
  target.addEventListener("focusout", later);
  const timer = setTimeout(apply, 0);
  return () => {
    clearTimeout(timer);
    target.removeEventListener("focusin", later);
    target.removeEventListener("focusout", later);
    stopOutline();
  };
}

function cursorTheme(element: HTMLElement, terminal: GhosttyTerminal): TerminalHostTheme {
  const theme = resolveTerminalHostTheme(element);
  return idle.has(terminal) ? { ...theme, cursor: theme.background } : theme;
}

/** A dotted outline over the cursor cell, shown while the terminal is idle. */
function createIdleCursor(
  element: HTMLElement,
  terminal: GhosttyTerminal,
): { update(): void; dispose(): void } {
  const doc = element.ownerDocument;
  if (!doc?.createElement || typeof element.appendChild !== "function") {
    return { update() {}, dispose() {} };
  }
  const box = doc.createElement("div");
  box.className = "terminal-idle-cursor";
  box.setAttribute("aria-hidden", "true");
  box.dataset.testid = "terminal-idle-cursor";
  Object.assign(box.style, {
    position: "absolute",
    boxSizing: "border-box",
    border: "1px dotted currentColor",
    opacity: "0.7",
    pointerEvents: "none",
    display: "none",
  });
  element.appendChild(box);
  const update = () => {
    const metrics = terminal.renderer?.getMetrics?.();
    const cursor = terminal.buffer?.active;
    const scrolled = (terminal.getViewportY?.() ?? 0) > 0;
    if (!idle.has(terminal) || !metrics || !cursor || scrolled) {
      box.style.display = "none";
      return;
    }
    Object.assign(box.style, {
      display: "block",
      left: `${cursor.cursorX * metrics.width}px`,
      top: `${cursor.cursorY * metrics.height}px`,
      width: `${metrics.width}px`,
      height: `${metrics.height}px`,
    });
  };
  const stops = [terminal.onRender, terminal.onCursorMove].map((event) =>
    event ? subscribe<unknown>(event, () => update()) : () => {},
  );
  return {
    update,
    dispose() {
      for (const stop of stops) stop();
      box.remove();
    },
  };
}

function observeHostTheme(
  element: HTMLElement,
  terminal: GhosttyTerminal,
): () => void {
  if (typeof MutationObserver === "undefined" || !element.ownerDocument)
    return () => {};
  let lastKey = themeKey(resolveTerminalHostTheme(element));
  const apply = () => {
    const next = themeKey(resolveTerminalHostTheme(element));
    if (next === lastKey) return;
    lastKey = next;
    applyHostTheme(element, terminal, true);
  };
  const observer = new MutationObserver(apply);
  observer.observe(element.ownerDocument.documentElement, {
    attributes: true,
    attributeFilter: ["class", "data-theme", "data-ui-theme", "style"],
  });
  return () => observer.disconnect();
}

function applyHostTheme(
  element: HTMLElement,
  terminal: GhosttyTerminal,
  opened: boolean,
): void {
  const theme = resolveTerminalHostTheme(element);
  if (!opened) {
    terminal.options ??= {};
    terminal.options.theme = { ...terminal.options.theme, ...theme };
    return;
  }
  // Ghostty renders resolved default cell colours from its VT state. Updating
  // only the canvas theme leaves existing default cells in the previous mode.
  // Standard OSC default-colour commands update that state without replacing
  // the session or assigning the unsupported post-open options.theme setter.
  terminal.write(
    `\x1b]10;${theme.foreground}\x1b\\\x1b]11;${theme.background}\x1b\\`,
  );
  terminal.renderer?.setTheme?.(idle.has(terminal) ? { ...theme, cursor: theme.background } : theme);
}

function themeKey(theme: TerminalHostTheme): string {
  return `${theme.background}:${theme.foreground}`;
}
