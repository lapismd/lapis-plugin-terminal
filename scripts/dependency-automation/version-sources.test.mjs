import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { synchronizeTerminalVersion } from "./version-sources.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "terminal-version-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src/lib"), { recursive: true });
  for (const [path, value] of [
    [
      "package.json",
      JSON.stringify({
        name: "@lapis-notes/lapis-plugin-terminal",
        version: "0.1.2",
      }),
    ],
    [
      "manifest.json",
      JSON.stringify({ id: "terminal", version: "0.1.1", preserved: true }),
    ],
    [
      "src/lib/terminal-plugin.ts",
      'const MANIFEST: PluginManifest = { id: TERMINAL_PLUGIN_ID, version: "0.1.1", name: "Terminal" };',
    ],
    [
      "spec-validator.config.mjs",
      'export default { packageManifest: { name: "terminal", version: "0.1.1" } };',
    ],
  ])
    await writeFile(join(root, path), value);
  return root;
}
test("version preparation synchronizes all three Terminal source identities", async (t) => {
  const root = await fixture(t);
  await synchronizeTerminalVersion(root);
  assert.deepEqual(JSON.parse(await readFile(join(root, "manifest.json"))), {
    id: "terminal",
    version: "0.1.2",
    preserved: true,
  });
  for (const path of [
    "src/lib/terminal-plugin.ts",
    "spec-validator.config.mjs",
  ])
    assert.match(await readFile(join(root, path), "utf8"), /version: "0.1.2"/);
  await synchronizeTerminalVersion(root);
});
test("missing source owners fail before writing any manifest", async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, "spec-validator.config.mjs"),
    "export default {};",
  );
  await assert.rejects(
    synchronizeTerminalVersion(root),
    /Ambiguous specification/,
  );
  assert.equal(
    JSON.parse(await readFile(join(root, "manifest.json"))).version,
    "0.1.1",
  );
});
