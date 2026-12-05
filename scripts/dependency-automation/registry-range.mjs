// This source opts into stable exact, caret, tilde and OR ranges only.
// Unknown syntax requires source review rather than a permissive approximation.
export const stableVersion = (text) =>
  typeof text === "string" &&
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(text);
const parts = (range) =>
  typeof range === "string" ? range.split(/\s*\|\|\s*/) : [];
const term = (text) =>
  /^([~^]?)(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(text);
export const validRange = (range) =>
  parts(range).length > 0 && parts(range).every((p) => term(p));
export function satisfies(version, range) {
  if (!stableVersion(version) || !validRange(range)) return false;
  const [major, minor, patch] = version.split(".").map(Number);
  return parts(range).some((part) => {
    const [, operator, a, b, c] = term(part);
    const [x, y, z] = [a, b, c].map(Number);
    const forward =
      major > x || (major === x && (minor > y || (minor === y && patch >= z)));
    if (!forward) return false;
    if (operator === "~") return major === x && minor === y;
    if (operator === "^")
      return major === x && (x > 0 || (minor === y && (y > 0 || patch === z)));
    return major === x && minor === y && patch === z;
  });
}
export function forwardPatch(before, after) {
  if (!stableVersion(before) || !stableVersion(after)) return false;
  const a = before.split(".").map(Number),
    b = after.split(".").map(Number);
  return a[0] === b[0] && a[1] === b[1] && b[2] >= a[2];
}
export function narrowsRange(before, after) {
  if (before === after) return true;
  const a = term(before),
    b = term(after);
  return (
    !!a &&
    !!b &&
    a[1] === b[1] &&
    forwardPatch(a.slice(2).join("."), b.slice(2).join("."))
  );
}
