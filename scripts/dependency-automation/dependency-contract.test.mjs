import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { parse, stringify } from "yaml";
import { expectedPolicy } from "./workspace-policy.mjs";
import { verifyCanonicalIntake } from "./workspace-facts.mjs";
const contract =
  "Dependency versions and integrity are verified from manifests and lockfiles.\nRoutine version updates do not require changes to this specification contract.";
const read = (path) => {
  const source = readFileSync(path, "utf8");
  if (!expectedPolicy.chapters.includes(path)) return source;
  const start = `<!-- dependency-intake:${expectedPolicy.slot}:start -->`,
    end = `<!-- dependency-intake:${expectedPolicy.slot}:end -->`;
  return (
    source.slice(0, source.indexOf(start) + start.length) +
    "\n\n" +
    contract +
    "\n\n" +
    source.slice(source.indexOf(end))
  );
};
test("reviewed contract slots still verify current registry coordinates", () => {
  assert.equal(
    verifyCanonicalIntake({ read }).chapters,
    expectedPolicy.chapters.length,
  );
});
test("a manifest/lock version bump requires no canonical coordinate rewrite", () => {
  const manifest = JSON.parse(read("package.json")),
    lock = parse(read("pnpm-lock.yaml"));
  const name = "@lapismd/spec-validator",
    previous = lock.importers["."].devDependencies[name].version,
    next = "0.2.99";
  manifest.devDependencies[name] = "^" + next;
  lock.importers["."].devDependencies[name] = {
    specifier: "^" + next,
    version: next,
  };
  lock.packages[`${name}@${next}`] = structuredClone(
    lock.packages[`${name}@${previous}`],
  );
  const candidate = (path) =>
    path === "package.json"
      ? JSON.stringify(manifest)
      : path === "pnpm-lock.yaml"
        ? stringify(lock)
        : read(path);
  assert.equal(
    verifyCanonicalIntake({ read: candidate }).facts.manifests["package.json"]
      .devDependencies[name].version,
    next,
  );
  delete lock.packages[`${name}@${next}`].resolution.integrity;
  assert.throws(
    () => verifyCanonicalIntake({ read: candidate }),
    /registry coordinates disagree/,
  );
});
test("contract slots reject arbitrary manual content", () => {
  assert.throws(
    () =>
      verifyCanonicalIntake({
        read: (path) =>
          read(path).replace(contract, contract + "\nUnreviewed text."),
      }),
    /facts|slot/,
  );
});
