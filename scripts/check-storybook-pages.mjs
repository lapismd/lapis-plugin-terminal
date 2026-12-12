import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(process.argv[2] ?? "storybook-static");
for (const file of [
  "index.html",
  "iframe.html",
  "index.json",
  "spec/index.html",
  "spec/plugins/terminal.html",
  "spec/verification.html",
]) {
  await access(resolve(root, file));
}
const catalog = JSON.parse(await readFile(resolve(root, "index.json"), "utf8"));
for (const id of [
  "specification-introduction--docs",
  "specification-plugins-overview--docs",
  "specification-plugins-terminal--docs",
  "specification-plugins-programs-and-icons--docs",
  "specification-plugins-rex-embedding--docs",
  "specification-plugins-host-lifecycle--docs",
  "specification-governance--docs",
  "specification-dependency-admission--docs",
  "specification-verification--docs",
]) {
  if (catalog.entries[id]?.type !== "docs") {
    throw new Error(
      "The Storybook sidebar is missing specification page " + id,
    );
  }
}
const source = await readFile("spec/src/plugins/terminal.md", "utf8");
const chapter = await readFile(
  resolve(root, "spec/plugins/terminal.html"),
  "utf8",
);
const expectedRows = Array.from(
  source.matchAll(/^\| (LPT-\d+) \|/gm),
  (match) => match[1],
);
const actualRows = Array.from(
  chapter.matchAll(/<tr>\s*<td>(LPT-\d+)<\/td>/g),
  (match) => match[1],
);
if (JSON.stringify(expectedRows) !== JSON.stringify(actualRows)) {
  throw new Error("The rendered Terminal requirements table is incomplete");
}
console.log(
  "Storybook Pages includes the catalog, specification and verification book.",
);
