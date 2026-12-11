import type { TerminalRenderer } from "../renderers/terminal-renderer";
import type { TerminalSessionClient } from "../terminal-session-fake";

export type MuxPaneStreamOptions = {
  sessions: TerminalSessionClient;
  createRenderer: () => Promise<TerminalRenderer>;
  streamId: string;
  /** Ask the provider to replay this pane's screen (`openStream`). */
  open?: () => Promise<void>;
  /** Whether this client may send size for the pane (LPT-027). */
  canResize: () => boolean;
  /**
   * The grid another client imposes on the pane. The renderer holds this
   * size instead of fitting its element, so output lines up with the PTY.
   */
  fixedSize?: () => { cols: number; rows: number } | null;
  /** Take keyboard focus on mount; only the provider's focused pane does. */
  focus?: boolean;
  /** Floating panes are read-only in v1 (LPT-028). */
  readOnly?: boolean;
  /** The stream exited or reported itself unavailable. */
  onGone: () => void;
  onError: (message: string) => void;
  /** Mounting focus has settled; later focus changes come from the user. */
  onReady?: () => void;
  /**
   * Receives a function that re-applies `fixedSize()` and re-sends the fitted
   * size, for when ownership or the imposed size changes.
   */
  onResizeControl?: (sync: () => void) => void;
  /** Receives a setter for whether this pane is the provider's focused one. */
  onActiveControl?: (setActive: (active: boolean) => void) => void;
};

/**
 * Bind one renderer to one pane stream. Mirrors `TerminalPanel`: subscribe to
 * output and exit before the first open or resize (LPT-013), skip unchanged
 * resizes (LPT-018), and report an unavailable write or resize as gone.
 */
export function attachMuxPaneStream(
  element: HTMLElement,
  options: MuxPaneStreamOptions,
): () => void {
  let cancelled = false;
  let renderer: TerminalRenderer | null = null;
  const detach: Array<() => void> = [];
  const { sessions, streamId } = options;

  void (async () => {
    try {
      const selected = await options.createRenderer();
      if (cancelled) {
        selected.dispose();
        return;
      }
      renderer = selected;
      // Hold an imposed grid from the first frame; fitting first would size
      // the canvas to the element before the provider's grid applies.
      renderer.setFixedSize?.(options.fixedSize?.() ?? null);
      await renderer.mount(element, { focus: options.focus ?? false });
      if (cancelled) return;
      let fitted: { cols: number; rows: number } | null = null;
      let lastSent = { cols: 0, rows: 0 };
      let opened = false;
      const keepAlive = (task: Promise<void>) => {
        void task.catch((error: unknown) => {
          if (cancelled) return;
          if (isUnavailableStream(error)) options.onGone();
        });
      };
      const sendResize = () => {
        if (!opened || !fitted || !options.canResize()) return;
        const { cols, rows } = fitted;
        if (cols < 2 || rows < 1) return;
        if (cols === lastSent.cols && rows === lastSent.rows) return;
        lastSent = { cols, rows };
        keepAlive(sessions.resize(streamId, cols, rows));
      };
      detach.push(
        sessions.onOutput((id, bytes) => {
          if (id === streamId) renderer?.write(bytes);
        }),
        sessions.onExit((id) => {
          if (id === streamId && !cancelled) options.onGone();
        }),
        renderer.onData((data) => {
          if (!options.readOnly) keepAlive(sessions.write(streamId, data));
        }),
        renderer.onResize((size) => {
          fitted = size;
          sendResize();
        }),
      );
      const sync = () => {
        renderer?.setFixedSize?.(options.fixedSize?.() ?? null);
        sendResize();
      };
      renderer.setFixedSize?.(options.fixedSize?.() ?? null);
      options.onResizeControl?.(sync);
      options.onActiveControl?.((active) => renderer?.setActive?.(active));
      await options.open?.();
      if (cancelled) return;
      opened = true;
      sendResize();
      setTimeout(() => {
        if (!cancelled) options.onReady?.();
      }, 0);
    } catch (caught: unknown) {
      if (cancelled) return;
      if (isUnavailableStream(caught)) {
        options.onGone();
        return;
      }
      options.onError(
        caught instanceof Error ? caught.message : "Unable to attach the terminal pane",
      );
    }
  })();

  return () => {
    cancelled = true;
    for (const dispose of detach) dispose();
    renderer?.dispose();
  };
}

export function isUnavailableStream(error: unknown): boolean {
  return error instanceof Error && /unavailable|closed/i.test(error.message);
}
