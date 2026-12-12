import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse, stringify } from "yaml";
import { expectedPolicy } from "./workspace-policy.mjs";
import { verifyCanonicalIntake } from "./workspace-facts.mjs";
import { verifyWorkspaceTransition } from "./check-workspace-intake.mjs";
import { widens } from "./authored-peer-transition.mjs";

const read = (path) => readFileSync(path, "utf8");
const API = "@lapis-notes/api";
const CONTRACT = "spec/src/plugins/terminal.md";
const NOTE = ".changeset/host-cohorts.md";

/** The repository's own facts with the API peer widened by one cohort. */
function widening() {
  const old = verifyCanonicalIntake({ read }).facts;
  const before = Object.fromEntries(
    [...expectedPolicy.manifests, "pnpm-workspace.yaml", "pnpm-lock.yaml"].map(
      (p) => [p, read(p)],
    ),
  );
  const documents = Object.fromEntries(
    expectedPolicy.chapters.map((p) => [p, read(p)]),
  );
  const d = {
    old,
    facts: structuredClone(old),
    before,
    files: structuredClone(before),
    baseDocuments: documents,
    documents: structuredClone(documents),
    changedFiles: ["package.json", CONTRACT, NOTE],
    changesets: { [NOTE]: `---\n"@lapis-notes/lapis-plugin-terminal": minor\n---\n\nAdmit API 0.12.\n` },
  };
  setPeer(d, API, `${peer(d, API)} || ^0.12.0`);
  d.documents[CONTRACT] = d.documents[CONTRACT].replace(
    "Native hosted consumers inject",
    "Native hosted consumers, now including API 0.12 hosts, inject",
  );
  return d;
}
const peer = (d, name) => d.facts.manifests["package.json"].peerDependencies[name].declared;
function setPeer(d, name, range) {
  const m = JSON.parse(d.files["package.json"]);
  m.peerDependencies[name] = range;
  d.files["package.json"] = JSON.stringify(m);
  const fact = d.facts.manifests["package.json"].peerDependencies;
  if (range === undefined) {
    delete m.peerDependencies[name];
    d.files["package.json"] = JSON.stringify(m);
    delete fact[name];
  } else fact[name] = { ...(fact[name] ?? { version: null, integrity: null }), declared: range, range };
}

test("a widen-only peer change with its contract and Changeset passes", () => {
  verifyWorkspaceTransition(widening());
  assert(widens("^0.6.0", "^0.6.0 || ^0.10.0 || ^0.11.0"));
  assert(!widens("^0.6.0 || ^0.10.0", "^0.6.0"));
  assert(!widens("^0.6.0", "^0.10.0 || ^0.6.0"));
  assert(!widens("^0.6.0", "^0.6.0 || >=1.0.0"));
});

for (const [label, mutate, reason] of [
  ["a narrowed peer", (d) => setPeer(d, API, "^0.2.4 || ^0.4.0"), /must only widen/],
  ["a reordered peer", (d) => setPeer(d, API, "^0.12.0 || ^0.2.4 || ^0.4.0 || ^0.6.0"), /must only widen/],
  ["a removed peer", (d) => setPeer(d, "@lapismd/design-core", undefined), /unrelated manifest|scope changed/],
  ["a new first-party peer", (d) => setPeer(d, "@lapis-notes/ui", "^0.2.0"), /unrelated manifest|scope changed/],
  [
    "a changed unselected peer",
    (d) => {
      const m = JSON.parse(d.files["package.json"]);
      m.peerDependencies.svelte = "^5.0.0 || ^6.0.0";
      d.files["package.json"] = JSON.stringify(m);
    },
    /unrelated manifest/,
  ],
  [
    "a new runtime dependency",
    (d) => {
      const m = JSON.parse(d.files["package.json"]);
      m.dependencies = { zod: "^4.0.0" };
      d.files["package.json"] = JSON.stringify(m);
    },
    /unrelated manifest/,
  ],
  [
    "another manifest field",
    (d) => {
      const m = JSON.parse(d.files["package.json"]);
      m.version = "9.9.9";
      d.files["package.json"] = JSON.stringify(m);
    },
    /unrelated manifest/,
  ],
  [
    "a development cohort outside the peers",
    (d) => (d.facts.manifests["package.json"].devDependencies[API].version = "0.9.0"),
    /outside the admitted peers/,
  ],
  ["an unchanged contract paragraph", (d) => (d.documents = structuredClone(d.baseDocuments)), /hosted consumers paragraph/],
  [
    "other authored prose",
    (d) => (d.documents["spec/src/spec-governance.md"] += "\nChanged manual prose\n"),
    /manual canonical prose/,
  ],
  ["a missing Changeset", (d) => (d.changesets = {}), /minor Changeset/],
  [
    "a patch Changeset",
    (d) => (d.changesets[NOTE] = d.changesets[NOTE].replace("minor", "patch")),
    /minor Changeset/,
  ],
  ["unrelated source scope", (d) => d.changedFiles.push("src/lib/runtime.ts"), /source scope/],
  [
    "lock drift outside the cohort",
    (d) => {
      const lock = parse(d.files["pnpm-lock.yaml"]);
      lock.importers["."].devDependencies.svelte.version = "5.0.0";
      d.files["pnpm-lock.yaml"] = stringify(lock);
    },
    /outside the selected cohort/,
  ],
  [
    "the maintained Ghostty patch",
    (d) => {
      const w = parse(d.files["pnpm-workspace.yaml"]);
      w.patchedDependencies = {};
      d.files["pnpm-workspace.yaml"] = stringify(w);
    },
    /workspace settings/,
  ],
])
  test(`authored peer admission rejects ${label}`, () => {
    const d = widening();
    mutate(d);
    assert.throws(() => verifyWorkspaceTransition(d), reason);
  });
