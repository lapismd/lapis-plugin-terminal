import { describe, expect, it } from "vitest";
import { createLoginBannerMuter, type TerminalOutputChunk } from "./login-banner";

const decoder = new TextDecoder();
const text = (parts: TerminalOutputChunk[]) =>
  parts
    .map((part) => (typeof part === "string" ? part : decoder.decode(part)))
    .join("");

describe("createLoginBannerMuter", () => {
  it("wraps the leading Last login line in SGR faint", () => {
    const mute = createLoginBannerMuter();
    expect(text(mute("Last login: Thu Dec 10 on ttys004\r\n~ ❯ "))).toBe(
      "\x1b[2mLast login: Thu Dec 10 on ttys004\x1b[22m\r\n~ ❯ ",
    );
    expect(mute("Last login: again\r\n")).toEqual(["Last login: again\r\n"]);
  });

  it("finds the banner across byte chunks split inside the prefix and line", () => {
    const mute = createLoginBannerMuter();
    const encoder = new TextEncoder();
    const out = [
      ...mute(encoder.encode("Last lo")),
      ...mute(encoder.encode("gin: Thu Dec 10")),
      ...mute(encoder.encode(" on ttys004\n$ ")),
    ];
    expect(text(out)).toBe(
      "\x1b[2mLast login: Thu Dec 10 on ttys004\x1b[22m\n$ ",
    );
  });

  it("passes other leading output through unchanged", () => {
    const mute = createLoginBannerMuter();
    const bytes = Uint8Array.from([0x1b, 0x5b, 0x48, 0xe2, 0x9d]);
    expect(mute(bytes)).toEqual([bytes]);
    expect(mute("Last login: later\r\n")).toEqual(["Last login: later\r\n"]);
  });

  it("releases a held partial prefix verbatim when it stops matching", () => {
    const mute = createLoginBannerMuter();
    expect(mute("Last")).toEqual([]);
    expect(text(mute(" call\r\n"))).toBe("Last call\r\n");
  });
});
