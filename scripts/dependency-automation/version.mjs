import { execFileSync } from "node:child_process";
import { assertVersioningRuntime } from "./versioning-contract.mjs";
import { synchronizeTerminalVersion } from "./version-sources.mjs";

await assertVersioningRuntime();
execFileSync("pnpm", ["exec", "changeset", "version"], { stdio: "inherit" });
await synchronizeTerminalVersion();
execFileSync(
  "pnpm",
  ["install", "--lockfile-only", "--ignore-scripts", "--ignore-pnpmfile"],
  { stdio: "inherit" },
);
