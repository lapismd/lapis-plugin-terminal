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
  onData(listener: (data: string) => void): () => void;
  onResize(listener: (size: TerminalRendererSize) => void): () => void;
};

export type TerminalRendererFactory = () => Promise<TerminalRenderer>;
