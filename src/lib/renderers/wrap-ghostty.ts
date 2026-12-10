import { resolveTerminalHostTheme, type TerminalHostTheme } from "./host-theme";
import type {
  TerminalRenderer,
  TerminalRendererSize,
} from "./terminal-renderer";

export type GhosttyTerminal = {
  open(parent: HTMLElement): void;
  write(data: string | Uint8Array, callback?: () => void): void;
  resize(cols: number, rows: number): void;
  dispose(): void;
  loadAddon(addon: { activate(terminal: never): void; dispose(): void }): void;
  onData: (listener: (data: string) => void) => EventSubscription;
  onResize: (
    listener: (size: TerminalRendererSize) => void,
  ) => EventSubscription;
  focus?: () => void;
  options?: {
    theme?: Partial<TerminalHostTheme>;
    cursorBlink?: boolean;
    cursorStyle?: "block" | "underline" | "bar";
  };
  renderer?: { setTheme?(theme: TerminalHostTheme): void };
};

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

  return {
    kind: "ghostty",
    mount(element, options) {
      if (disposed) throw new Error("ghostty renderer is disposed");
      applyHostTheme(element, terminal, false);
      terminal.loadAddon(fit as never);
      const keepFocus = options?.focus === false;
      const previousFocus = keepFocus ? activeElementOf(element) : null;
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
        observeFocus(element, terminal),
      );
      if (fixed) terminal.resize(fixed.cols, fixed.rows);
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
        writeChunked(terminal, bytes);
      } catch (error) {
        if (!isRangeError(error)) throw error;
      }
    },
    resize(cols, rows) {
      if (!disposed && opened) terminal.resize(cols, rows);
    },
    setFixedSize(size) {
      if (size?.cols === fixed?.cols && size?.rows === fixed?.rows) return;
      fixed = size;
      if (disposed || !opened) return;
      if (size) terminal.resize(size.cols, size.rows);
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
 * Only the terminal holding keyboard focus shows a blinking block cursor;
 * the others keep a steady underline so several visible terminals do not
 * all appear active.
 */
function observeFocus(element: HTMLElement, terminal: GhosttyTerminal): () => void {
  const apply = () => {
    const active = element.ownerDocument?.activeElement ?? null;
    const focused = Boolean(active && element.contains(active));
    terminal.options ??= {};
    if (terminal.options.cursorBlink !== focused) terminal.options.cursorBlink = focused;
    const style = focused ? "block" : "underline";
    if (terminal.options.cursorStyle !== style) terminal.options.cursorStyle = style;
  };
  apply();
  if (typeof element.addEventListener !== "function") return () => {};
  // Focus moves inside the terminal on the same task; settle before reading.
  const later = () => queueMicrotask(apply);
  element.addEventListener("focusin", later);
  element.addEventListener("focusout", later);
  const timer = setTimeout(apply, 0);
  return () => {
    clearTimeout(timer);
    element.removeEventListener("focusin", later);
    element.removeEventListener("focusout", later);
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
  terminal.renderer?.setTheme?.(theme);
}

function themeKey(theme: TerminalHostTheme): string {
  return `${theme.background}:${theme.foreground}`;
}
