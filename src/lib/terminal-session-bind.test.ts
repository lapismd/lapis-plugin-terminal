import { describe, expect, it } from "vitest";
import { createFakeTerminalSessionClient } from "./terminal-session-fake";
import { TerminalSessionOwner } from "./terminal-session-owner";
import { reconnectSession, waitsForStart } from "./terminal-session-bind";

describe("terminal session binding (LPT-045, LPT-046)", () => {
  it("waits for Start only under the explicit launch policy", () => {
    const auto = createFakeTerminalSessionClient();
    const explicit = { ...auto, launch: "explicit" as const };
    const owner = new TerminalSessionOwner(explicit);
    expect(waitsForStart(auto, undefined)).toBe(false);
    expect(waitsForStart(explicit, owner)).toBe(true);
    owner.requestStart();
    expect(waitsForStart(explicit, owner)).toBe(false);
  });

  it("prefers attach and treats a rejection as a gone session", async () => {
    const base = createFakeTerminalSessionClient();
    const resized: string[] = [];
    const probing = { ...base, resize: async (id: string) => void resized.push(id) };
    expect(await reconnectSession(probing, "a", { cols: 80, rows: 24 })).toBe(true);
    expect(resized).toEqual(["a"]);
    const attaching = { ...probing, attach: async (id: string) => id === "kept" };
    expect(await reconnectSession(attaching, "kept", { cols: 80, rows: 24 })).toBe(true);
    expect(await reconnectSession(attaching, "gone", { cols: 80, rows: 24 })).toBe(false);
    expect(resized).toEqual(["a"]);
    const failing = {
      ...base,
      attach: async () => {
        throw Error("Terminal unavailable");
      },
    };
    expect(await reconnectSession(failing, "x", { cols: 80, rows: 24 })).toBe(false);
  });
});
