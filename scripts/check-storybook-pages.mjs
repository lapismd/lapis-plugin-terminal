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
if (!catalog.entries["specification--book"]) {
  throw new Error("The Storybook sidebar is missing the bundled specification");
}
console.log(
  "Storybook Pages includes the catalog, specification and verification book.",
);
