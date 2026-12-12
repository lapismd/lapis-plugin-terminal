export type TerminalCursorStyle = "block" | "bar" | "underline";

export type TerminalRendererKind = "ghostty" | "plain";

export type TerminalRendererSize = {
  cols: number;
  rows: number;
};

export type TerminalRenderer = {
  readonly kind: TerminalRendererKind;
  /** Focuses the terminal after mounting unless `focus` is false. */
  mount(element: HTMLElement, options?: { focus?: boolean }): Promise<void> | void;
  dispose(): void;
  write(bytes: string | Uint8Array): void;
  resize(cols: number, rows: number): void;
  /**
   * Holds the grid at `size` instead of fitting it to the element, for a pane
   * whose size another client controls; `null` resumes fitting.
   */
  setFixedSize?(size: TerminalRendererSize | null): void;
  /** Update the font of a mounted renderer while retaining its terminal buffer. */
  setCursor?(style: TerminalCursorStyle, blink: boolean): void;
  setFont?(family: string, sizePx: number): void;
  /**
   * Marks whether this terminal is the active one. An inactive terminal shows
   * its idle cursor even while it holds keyboard focus, e.g. a mux pane whose
   * provider moved focus to another pane.
   */
  setActive?(active: boolean): void;
  onData(listener: (data: string) => void): () => void;
  onResize(listener: (size: TerminalRendererSize) => void): () => void;
};

export type TerminalRendererFactory = () => Promise<TerminalRenderer>;
