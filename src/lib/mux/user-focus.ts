/**
 * Distinguishes focus the user moved (a pointer press or key such as Tab just
 * before) from focus a renderer takes programmatically while it mounts, so a
 * background pane never moves the provider's focused pane on its own.
 */
const recentInput = new WeakMap<Document, number>();
const watched = new WeakSet<Document>();
const USER_INPUT_WINDOW_MS = 1000;

function watch(doc: Document): void {
  if (watched.has(doc) || typeof doc.addEventListener !== "function") return;
  watched.add(doc);
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const mark = () => {
    recentInput.set(doc, Date.now());
    // Native tab navigation and pointer focus run as part of this input task.
    // Later Ghostty mounts must not inherit the previous interaction.
    clearTimeout(expiry);
    expiry = setTimeout(() => recentInput.delete(doc), 0);
  };
  doc.addEventListener("pointerdown", mark, true);
  doc.addEventListener("keydown", mark, true);
}

/** Start tracking input for the document that owns `element`. */
export function trackUserFocus(element: Element): void {
  if (element.ownerDocument) watch(element.ownerDocument);
}

/** Whether a focus change in `doc` follows recent user input. */
export function isUserFocus(doc: Document | null | undefined, now = Date.now()): boolean {
  if (!doc) return false;
  const last = recentInput.get(doc);
  return last !== undefined && now - last <= USER_INPUT_WINDOW_MS;
}
