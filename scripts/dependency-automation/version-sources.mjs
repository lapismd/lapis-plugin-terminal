import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function synchronizeTerminalVersion(root = process.cwd()) {
  const read = (path) => readFile(resolve(root, path), "utf8");
  const pkg = JSON.parse(await read("package.json"));
  if (
    pkg.name !== "@lapis-notes/lapis-plugin-terminal" ||
    !/^\d+\.\d+\.\d+$/.test(pkg.version)
  )
    throw Error("Unexpected Terminal release identity");
  const manifest = JSON.parse(await read("manifest.json"));
  if (manifest.id !== "terminal") throw Error("Unexpected runtime manifest");
  const runtimePath = "src/lib/terminal-plugin.ts";
  const configPath = "spec-validator.config.mjs";
  const runtime = await read(runtimePath);
  const config = await read(configPath);
  const replace = (text, pattern, label) => {
    if ([...text.matchAll(new RegExp(pattern.source, "g"))].length !== 1)
      throw Error(`Ambiguous ${label} version owner`);
    return text.replace(
      pattern,
      (_, prefix) => prefix + JSON.stringify(pkg.version),
    );
  };
  const nextRuntime = replace(
    runtime,
    /(const MANIFEST: PluginManifest = \{[\s\S]*?version:\s*)"[^"]+"/,
    "runtime",
  );
  const nextConfig = replace(
    config,
    /(packageManifest: \{[\s\S]*?version:\s*)"[^"]+"/,
    "specification",
  );
  manifest.version = pkg.version;
  for (const [path, contents] of [
    ["manifest.json", JSON.stringify(manifest, null, 2) + "\n"],
    [runtimePath, nextRuntime],
    [configPath, nextConfig],
  ])
    await writeFile(resolve(root, path), contents);
}
