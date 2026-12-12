import { describe, expect, it } from "vitest";
import { wrapGhosttyRenderer, type GhosttyTerminal } from "./wrap-ghostty";

function createTerminal(writes: Array<string | Uint8Array>): GhosttyTerminal {
  return {
    open() {},
    write(data) {
      writes.push(data);
    },
    resize() {},
    dispose() {},
    loadAddon() {},
    onData: () => undefined,
    onResize: () => undefined,
  };
}

describe("wrapGhosttyRenderer", () => {
  it("keeps arbitrary bytes intact while chunking large writes", async () => {
    const writes: Array<string | Uint8Array> = [];
    const terminal = createTerminal(writes);
    const renderer = wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} });
    await renderer.mount({} as HTMLElement);
    const bytes = Uint8Array.from({ length: 5_000 }, (_, index) => index % 256);
    renderer.write(bytes);
    expect(writes.map((chunk) => chunk.length)).toEqual([4_096, 904]);
    expect([...(writes[0] as Uint8Array)]).toEqual([
      ...bytes.subarray(0, 4_096),
    ]);
    expect([...(writes[1] as Uint8Array)]).toEqual([...bytes.subarray(4_096)]);
  });

  it("contains Ghostty RangeError writes", async () => {
    const terminal = createTerminal([]);
    terminal.write = () => {
      throw new RangeError("offset is out of bounds");
    };
    const renderer = wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} });
    await renderer.mount({} as HTMLElement);
    expect(() => renderer.write(new Uint8Array([1]))).not.toThrow();
  });

  it("focuses on mount unless a mux pane opts out", async () => {
    let focused = 0;
    const terminal = { ...createTerminal([]), focus: () => void (focused += 1) };
    await wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} }).mount({} as HTMLElement);
    expect(focused).toBe(1);
    await wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} }).mount(
      {} as HTMLElement,
      { focus: false },
    );
    expect(focused).toBe(1);
  });
});

describe("terminal mount focus ownership", () => {
  it("does not steal focus from another active control", async () => {
    let focused = false;
    const terminal = createTerminal([]);
    terminal.focus = () => {
      focused = true;
    };
    const control = { contains: () => false };
    const element = {
      ownerDocument: { activeElement: control, body: {} },
      contains: () => false,
    } as unknown as HTMLElement;
    await wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} }).mount(
      element,
    );
    expect(focused).toBe(false);
  });
  it("focuses a terminal when the host has no competing active control", async () => {
    let focused = false;
    const terminal = createTerminal([]);
    terminal.focus = () => {
      focused = true;
    };
    const body = {};
    const element = {
      ownerDocument: { activeElement: body, body },
      contains: () => false,
    } as unknown as HTMLElement;
    await wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} }).mount(
      element,
    );
    expect(focused).toBe(true);
  });
});

describe("ghostty cursor and grid ownership", () => {
  function focusableHost() {
    const listeners = new Map<string, Array<() => void>>();
    const inner = {};
    // Focus is observed on the document, so a terminal that never held focus
    // still notices it settling in another pane.
    const doc = {
      activeElement: null as unknown,
      body: {},
      addEventListener: (type: string, listener: () => void) =>
        listeners.set(type, [...(listeners.get(type) ?? []), listener]),
      removeEventListener: () => {},
    };
    const element = {
      ownerDocument: doc,
      contains: (node: unknown) => node === inner,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as HTMLElement;
    const emit = async (type: string, active: unknown) => {
      doc.activeElement = active;
      for (const listener of listeners.get(type) ?? []) listener();
      await Promise.resolve();
    };
    return { element, inner, emit };
  }

  it("blinks a block cursor only while the terminal holds focus", async () => {
    const themes: Array<{ cursor: string; background: string }> = [];
    const terminal = {
      ...createTerminal([]),
      options: {},
      renderer: { setTheme: (theme: { cursor: string; background: string }) => void themes.push(theme) },
    } as GhosttyTerminal;
    const host = focusableHost();
    await wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} }).mount(host.element, {
      focus: false,
    });
    expect(terminal.options).toMatchObject({ cursorBlink: false, cursorStyle: "bar" });
    // An idle terminal hides its canvas cursor; the dotted outline replaces it.
    expect(themes.at(-1)!.cursor).toBe(themes.at(-1)!.background);
    await host.emit("focusin", host.inner);
    expect(themes.at(-1)!.cursor).not.toBe(themes.at(-1)!.background);
    expect(terminal.options).toMatchObject({ cursorBlink: true, cursorStyle: "block" });
    await host.emit("focusout", null);
    expect(terminal.options).toMatchObject({ cursorBlink: false, cursorStyle: "bar" });
  });

  it("applies cursor shape and blink across focus changes without reopening the terminal", async () => {
    const terminal = {...createTerminal([]), options:{}} as GhosttyTerminal;
    const host = focusableHost();
    const renderer = wrapGhosttyRenderer(terminal,{fit(){},dispose(){}});
    renderer.setCursor!("underline",false);
    await renderer.mount(host.element,{focus:false});
    await host.emit("focusin",host.inner);
    expect(terminal.options).toMatchObject({cursorStyle:"underline",cursorBlink:false});
    renderer.setCursor!("bar",true);
    expect(terminal.options).toMatchObject({cursorStyle:"bar",cursorBlink:true});
    renderer.setActive!(false);
    expect(terminal.options).toMatchObject({cursorBlink:false});
    renderer.setActive!(true);
    expect(terminal.options).toMatchObject({cursorStyle:"bar",cursorBlink:true});
    renderer.dispose();
  });

  it("keeps an inactive terminal idle while it holds keyboard focus (LPT-033)", async () => {
    const themes: Array<{ cursor: string; background: string }> = [];
    const terminal = {
      ...createTerminal([]),
      options: {},
      renderer: { setTheme: (theme: { cursor: string; background: string }) => void themes.push(theme) },
    } as GhosttyTerminal;
    const host = focusableHost();
    const renderer = wrapGhosttyRenderer(terminal, { fit() {}, dispose() {} });
    await renderer.mount(host.element, { focus: false });
    await host.emit("focusin", host.inner);
    expect(terminal.options).toMatchObject({ cursorBlink: true, cursorStyle: "block" });
    // The provider focused another pane; keyboard focus has not moved.
    renderer.setActive!(false);
    expect(terminal.options).toMatchObject({ cursorBlink: false, cursorStyle: "bar" });
    expect(themes.at(-1)!.cursor).toBe(themes.at(-1)!.background);
    await host.emit("focusin", host.inner);
    expect(terminal.options).toMatchObject({ cursorBlink: false });
    renderer.setActive!(true);
    expect(terminal.options).toMatchObject({ cursorBlink: true, cursorStyle: "block" });
  });

  it("holds an imposed grid instead of fitting the element", async () => {
    const sizes: Array<[number, number]> = [];
    let fits = 0;
    const terminal = createTerminal([]);
    terminal.resize = (cols, rows) => void sizes.push([cols, rows]);
    const renderer = wrapGhosttyRenderer(terminal, { fit: () => void (fits += 1), dispose() {} });
    renderer.setFixedSize!({ cols: 120, rows: 40 });
    await renderer.mount({} as HTMLElement);
    expect(sizes).toEqual([[120, 40]]);
    expect(fits).toBe(0);
    renderer.setFixedSize!({ cols: 120, rows: 40 });
    expect(sizes).toHaveLength(1);
    renderer.setFixedSize!(null);
    expect(fits).toBe(1);
  });

  it("sizes the canvas viewport to an imposed grid after an earlier fit", async () => {
    const viewports: Array<[number, number]> = [];
    const terminal = {
      ...createTerminal([]),
      renderer: { getMetrics: () => ({ width: 9, height: 17 }) },
      resizeViewport: (width: number, height: number) => void viewports.push([width, height]),
    } as GhosttyTerminal;
    const renderer = wrapGhosttyRenderer(terminal, {
      // A fit records the element size, as the patched ghostty-web does.
      fit: () => void terminal.resizeViewport!(720, 384),
      dispose() {},
    });
    await renderer.mount({} as HTMLElement);
    expect(viewports).toEqual([[720, 384]]);
    renderer.setFixedSize!({ cols: 172, rows: 23 });
    expect(viewports.at(-1)).toEqual([172 * 9, 23 * 17]);
    renderer.setFixedSize!({ cols: 91, rows: 23 });
    expect(viewports.at(-1)).toEqual([91 * 9, 23 * 17]);
    renderer.setFixedSize!(null);
    expect(viewports.at(-1)).toEqual([720, 384]);
  });
});
