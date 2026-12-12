import { describe, expect, it } from "vitest";
import { isUserFocus, trackUserFocus } from "./user-focus";

function fakeDocument() {
  const listeners = new Map<string, () => void>();
  const doc = {
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
  } as unknown as Document;
  return { doc, fire: (type: string) => listeners.get(type)?.() };
}

describe("user focus", () => {
  it("ignores focus from a later renderer mount after an input event finishes", async () => {
    const { doc, fire } = fakeDocument();
    trackUserFocus({ ownerDocument: doc } as Element);
    fire("keydown");
    expect(isUserFocus(doc)).toBe(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(isUserFocus(doc)).toBe(false);
  });

  it("LPT-027 treats focus without recent input as programmatic", () => {
    const { doc, fire } = fakeDocument();
    trackUserFocus({ ownerDocument: doc } as Element);
    expect(isUserFocus(doc)).toBe(false);
    fire("keydown");
    expect(isUserFocus(doc)).toBe(true);
    expect(isUserFocus(doc, Date.now() + 5_000)).toBe(false);
    fire("pointerdown");
    expect(isUserFocus(doc)).toBe(true);
  });
});
