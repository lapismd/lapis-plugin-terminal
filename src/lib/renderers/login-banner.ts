const encoder = new TextEncoder();
const PREFIX = encoder.encode("Last login:");
/** SGR 2 (faint) on, and SGR 22 (normal intensity) off. */
const FAINT_ON = encoder.encode("\x1b[2m");
const FAINT_OFF = encoder.encode("\x1b[22m");
const LF = 0x0a;
const CR = 0x0d;

export type TerminalOutputChunk = string | Uint8Array;

/**
 * Mutes the `Last login:` banner a login shell prints first, by wrapping
 * that one line in SGR faint. Any other leading output passes through
 * unchanged, and nothing after the first line is ever rewritten.
 */
export function createLoginBannerMuter(): (
  chunk: TerminalOutputChunk,
) => TerminalOutputChunk[] {
  let state: "detect" | "banner" | "done" = "detect";
  let pending: Uint8Array = new Uint8Array(0);

  return (chunk) => {
    if (state === "done") return [chunk];
    let bytes = typeof chunk === "string" ? encoder.encode(chunk) : chunk;
    const out: TerminalOutputChunk[] = [];

    if (state === "detect") {
      const seen = concat(pending, bytes);
      const length = Math.min(seen.length, PREFIX.length);
      for (let index = 0; index < length; index += 1) {
        if (seen[index] !== PREFIX[index]) {
          state = "done";
          const held = pending.length > 0;
          pending = new Uint8Array(0);
          return held ? [seen] : [chunk];
        }
      }
      if (seen.length < PREFIX.length) {
        pending = seen;
        return [];
      }
      pending = new Uint8Array(0);
      state = "banner";
      bytes = seen;
      out.push(FAINT_ON);
    }

    const newline = bytes.indexOf(LF);
    if (newline < 0) {
      out.push(bytes);
      return out;
    }
    const end = newline > 0 && bytes[newline - 1] === CR ? newline - 1 : newline;
    state = "done";
    out.push(bytes.subarray(0, end), FAINT_OFF, bytes.subarray(end));
    return out.filter((part) => part.length > 0);
  };
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  if (left.length === 0) return right;
  const joined = new Uint8Array(left.length + right.length);
  joined.set(left);
  joined.set(right, left.length);
  return joined;
}
