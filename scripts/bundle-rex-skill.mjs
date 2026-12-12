// Static plugins need skill text synchronously in browser and native hosts.
import { readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const guide = await readFile(new URL("skills/lapis-rex/SKILL.md", root), "utf8");
const end = guide.indexOf("\n---\n", 4);
if (!guide.startsWith("---\n") || end < 0) throw new Error("Missing skill frontmatter");
const header = guide.slice(4, end);
const instructions = guide.slice(end + 5);
const name = header.match(/^name: (.+)$/m)?.[1];
const description = header.match(/^description: (.+)$/m)?.[1];
if (name !== "lapis-rex" || !description || !instructions?.trim())
  throw new Error("Invalid lapis-rex skill frontmatter");
await writeFile(
  new URL("src/lib/mux/rex-skill-content.json", root),
  JSON.stringify({ name, description, instructions: instructions.trim() }, null, 2) + "\n",
);
