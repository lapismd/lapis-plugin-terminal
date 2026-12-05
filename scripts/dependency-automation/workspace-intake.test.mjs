import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse, stringify } from "yaml";
import { expectedPolicy } from "./workspace-policy.mjs";
import {
  verifyCanonicalIntake,
  verifyCompleteRegistryCoverage,
} from "./workspace-facts.mjs";
import {
  checkWorkspaceIntake,
  verifyWorkspaceTransition,
  verifyInitialAdoption,
} from "./check-workspace-intake.mjs";
import { satisfies, validRange } from "./registry-range.mjs";

const read = (path) => readFileSync(path, "utf8");
function input() {
  const old = verifyCanonicalIntake({ read }).facts;
  const before = Object.fromEntries(
    [...expectedPolicy.manifests, "pnpm-workspace.yaml", "pnpm-lock.yaml"].map(
      (p) => [p, read(p)],
    ),
  );
  const documents = Object.fromEntries(
    expectedPolicy.chapters.map((p) => [p, read(p)]),
  );
  return {
    old,
    facts: structuredClone(old),
    before,
    files: structuredClone(before),
    documents,
    baseDocuments: structuredClone(documents),
    changedFiles: [],
  };
}
function patch() {
  const d = input(),
    name = "@lapismd/spec-validator";
  const fact = d.facts.manifests["package.json"].devDependencies[name];
  const previous = fact.version,
    target = previous.replace(/\d+$/, (n) => String(Number(n) + 1));
  const manifest = JSON.parse(d.files["package.json"]);
  fact.declared = fact.range = `^${target}`;
  fact.version = target;
  fact.integrity = "sha512-" + "a".repeat(86) + "==";
  manifest.devDependencies[name] = fact.declared;
  d.files["package.json"] = JSON.stringify(manifest);
  const lock = parse(d.files["pnpm-lock.yaml"]);
  lock.importers["."].devDependencies[name] = {
    specifier: fact.declared,
    version: target,
  };
  const row = lock.packages[`${name}@${previous}`];
  delete lock.packages[`${name}@${previous}`];
  lock.packages[`${name}@${target}`] = {
    ...row,
    resolution: { integrity: fact.integrity },
  };
  for (const key of Object.keys(lock.snapshots))
    if (
      key === `${name}@${previous}` ||
      key.startsWith(`${name}@${previous}(`)
    ) {
      lock.snapshots[key.replace(`${name}@${previous}`, `${name}@${target}`)] =
        lock.snapshots[key];
      delete lock.snapshots[key];
    }
  d.files["pnpm-lock.yaml"] = stringify(lock);
  d.changedFiles = [
    "package.json",
    "pnpm-lock.yaml",
    ...expectedPolicy.chapters,
  ];
  return d;
}

test("actual source facts cover all four external first-party packages and peer promises", () => {
  assert.equal(verifyCanonicalIntake({ read }).chapters, 3);
  assert.equal(expectedPolicy.dependencies.length, 4);
  verifyCompleteRegistryCoverage(read);
});
test("new uncovered first-party edges fail closed", () => {
  const manifest = JSON.parse(read("package.json"));
  manifest.devDependencies["@lapismd/new-library"] = "^1.0.0";
  assert.throws(
    () =>
      verifyCompleteRegistryCoverage((p) =>
        p === "package.json" ? JSON.stringify(manifest) : read(p),
      ),
    /uncovered first-party/,
  );
});
test("same-version integrity cannot be replaced by forged matching facts", () => {
  const d = input(),
    lock = parse(d.files["pnpm-lock.yaml"]),
    name = "@lapismd/design-core";
  const fact = d.facts.manifests["package.json"].devDependencies[name];
  fact.integrity = "sha512-" + "a".repeat(86) + "==";
  lock.packages[`${name}@${fact.version}`].resolution.integrity =
    fact.integrity;
  d.files["pnpm-lock.yaml"] = stringify(lock);
  assert.throws(() => verifyWorkspaceTransition(d), /Immutable first-party/);
});
test("a supported forward tooling patch preserves peers and Ghostty patch", () =>
  verifyWorkspaceTransition(patch()));
for (const [label, mutate] of [
  [
    "public peer change",
    (d) => {
      const m = JSON.parse(d.files["package.json"]);
      m.peerDependencies["@lapis-notes/api"] = "^1.0.0";
      d.files["package.json"] = JSON.stringify(m);
    },
  ],
  ["unrelated runtime scope", (d) => d.changedFiles.push("src/lib/runtime.ts")],
  [
    "authored prose",
    (d) =>
      (d.documents[expectedPolicy.chapters[0]] += "\nChanged manual prose\n"),
  ],
  [
    "lock settings",
    (d) => (d.files["pnpm-lock.yaml"] += "\nunknownSetting: changed\n"),
  ],
  [
    "maintained Ghostty patch",
    (d) => {
      const w = parse(d.files["pnpm-workspace.yaml"]);
      w.patchedDependencies = {};
      d.files["pnpm-workspace.yaml"] = stringify(w);
    },
  ],
])
  test(`compatible patch rejects ${label}`, () => {
    const d = patch();
    mutate(d);
    assert.throws(() => verifyWorkspaceTransition(d));
  });

test("first adoption requires exact check wiring with an identical frozen graph", () => {
  const d = input(),
    m = JSON.parse(d.before["package.json"]);
  delete m.scripts["check:dependency-intake"];
  for (const lane of ["check", "spec:check"])
    m.scripts[lane] = m.scripts[lane].replace(
      /^pnpm check:dependency-intake && /,
      "",
    );
  d.before["package.json"] = JSON.stringify(m);
  verifyInitialAdoption(d.before, d.files);
  const previous = (p) => d.before[p];
  previous.hasFile = (p) =>
    p !== ".github/dependency-automation/canonical-intake.json";
  assert.equal(checkWorkspaceIntake(process.cwd(), () => previous).chapters, 3);
  d.files["pnpm-lock.yaml"] += "\nchanged: true\n";
  assert.throws(
    () => verifyInitialAdoption(d.before, d.files),
    /frozen dependency graph/,
  );
});
test("initial adoption cannot hide unrelated manifest edits", () => {
  const d = input();
  const m = JSON.parse(d.files["package.json"]);
  m.scripts.build = "echo bypass";
  d.files["package.json"] = JSON.stringify(m);
  assert.throws(
    () => verifyInitialAdoption(d.before, d.files),
    /unrelated manifest/,
  );
});
test("stable registry grammar fails closed outside supported ranges", () => {
  assert(satisfies("0.13.7", "^0.9.0 || ^0.13.0"));
  assert(!satisfies("0.14.0", "^0.13.0"));
  assert(!satisfies("0.0.6", "^0.0.5"));
  assert(!validRange("workspace:*"));
  assert(!validRange(">=1.0.0"));
});
