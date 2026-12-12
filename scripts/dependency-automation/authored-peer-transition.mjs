// LPT-SPEC-002 authored peer admission: widen-only, reviewed with its contract.
import { isDeepStrictEqual as equal } from "node:util";
import YAML from "yaml";
import { forwardPatch, narrowsRange, satisfies, validRange } from "./registry-range.mjs";

const PACKAGE = "@lapis-notes/lapis-plugin-terminal";
const CONTRACT = "spec/src/plugins/terminal.md";
const PARAGRAPH = "Native hosted consumers";
const runtime = ["dependencies", "optionalDependencies"];
const fail = (reason) => {
  throw Error(`Terminal authored peer admission: ${reason}`);
};
const parts = (range) => range.split(/\s*\|\|\s*/);
const newer = (a, b) => {
  const x = a.split(".").map(Number),
    y = b.split(".").map(Number);
  return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] >= y[2];
};

/** Whether any selected peer declaration differs between the two fact sets. */
export function peerFactsChanged(old, facts) {
  return Object.keys({ ...old.manifests, ...facts.manifests }).some(
    (path) =>
      !equal(
        old.manifests[path]?.peerDependencies,
        facts.manifests[path]?.peerDependencies,
      ),
  );
}

/** A widened peer keeps its previous range as an exact prefix. */
export function widens(before, after) {
  if (before === after) return false;
  const prefix = `${before} || `;
  return (
    after.startsWith(prefix) &&
    parts(after.slice(prefix.length)).every((part) => validRange(part))
  );
}

function verifyManifests(policy, before, files, old, facts) {
  const strip = (manifest) => {
    const result = structuredClone(manifest);
    for (const type of [...runtime, "devDependencies", "peerDependencies"])
      for (const name of policy.dependencies)
        if (Object.hasOwn(result[type] ?? {}, name)) result[type][name] = "<selected>";
    return result;
  };
  let widened = 0;
  for (const path of policy.manifests) {
    if (!equal(strip(JSON.parse(before[path])), strip(JSON.parse(files[path]))))
      fail("unrelated manifest data changed");
    const a = old.manifests[path],
      b = facts.manifests[path];
    if (!equal(Object.keys(a).sort(), Object.keys(b).sort()))
      fail("selected dependency groups changed");
    for (const type of Object.keys(a))
      if (!equal(Object.keys(a[type]).sort(), Object.keys(b[type]).sort()))
        fail("selected dependency scope changed");
    for (const type of runtime)
      if (!equal(a[type], b[type])) fail("runtime dependencies changed");
    for (const [name, peer] of Object.entries(a.peerDependencies ?? {})) {
      const next = b.peerDependencies[name].declared;
      if (next === peer.declared) continue;
      if (!widens(peer.declared, next)) fail(`peer ${name} must only widen`);
      widened++;
    }
    for (const [name, dev] of Object.entries(a.devDependencies ?? {})) {
      const next = b.devDependencies[name];
      const peer = b.peerDependencies?.[name]?.declared;
      const admitted = peer
        ? newer(next.version, dev.version) && satisfies(next.version, peer)
        : forwardPatch(dev.version, next.version) &&
          narrowsRange(dev.declared, next.declared);
      if (!admitted) fail(`development cohort ${name} is outside the admitted peers`);
    }
  }
  if (!widened) fail("no peer was widened");
}

function verifyLock(policy, before, files) {
  if (before["pnpm-workspace.yaml"] !== files["pnpm-workspace.yaml"])
    fail("workspace settings changed");
  const a = YAML.parse(before["pnpm-lock.yaml"]),
    b = YAML.parse(files["pnpm-lock.yaml"]);
  const top = (lock) =>
    Object.fromEntries(
      Object.entries(lock).filter(
        ([key]) => !["importers", "packages", "snapshots"].includes(key),
      ),
    );
  if (!equal(top(a), top(b))) fail("lock settings changed");
  // Only the selected cohort may move among direct dependencies.
  const direct = (lock) => {
    const result = {};
    for (const [importer, entry] of Object.entries(lock.importers ?? {}))
      for (const [type, group] of Object.entries(entry))
        for (const [name, row] of Object.entries(group ?? {}))
          if (!policy.dependencies.includes(name))
            result[`${importer}:${type}:${name}`] = [
              row.specifier,
              String(row.version).split("(")[0],
            ];
    return result;
  };
  if (!equal(direct(a), direct(b))) fail("lock drift outside the selected cohort");
  for (const [key, row] of Object.entries(b.packages ?? {}))
    if (
      !equal(a.packages?.[key], row) &&
      (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(row.resolution?.integrity ?? "") ||
        Object.keys(row.resolution).length !== 1)
    )
      fail("changed package lacks registry-only integrity");
}

function verifyContract(policy, baseDocuments, documents) {
  const start = `<!-- dependency-intake:${policy.slot}:start -->`,
    end = `<!-- dependency-intake:${policy.slot}:end -->`;
  const outside = (text) =>
    text.slice(0, text.indexOf(start)) + text.slice(text.indexOf(end) + end.length);
  const paragraph = (text) => {
    const at = text.indexOf(`\n${PARAGRAPH}`);
    if (at < 0 || text.indexOf(`\n${PARAGRAPH}`, at + 1) >= 0)
      fail("missing or ambiguous hosted consumers paragraph");
    const close = text.indexOf("\n\n", at + 1);
    return [at, close < 0 ? text.length : close];
  };
  for (const path of policy.chapters) {
    let base = outside(baseDocuments[path]),
      next = outside(documents[path]);
    if (path === CONTRACT) {
      const [a0, a1] = paragraph(base),
        [b0, b1] = paragraph(next);
      if (base.slice(a0, a1) === next.slice(b0, b1))
        fail("peer widening must update the hosted consumers paragraph");
      base = base.slice(0, a0) + base.slice(a1);
      next = next.slice(0, b0) + next.slice(b1);
    }
    if (base !== next) fail("manual canonical prose changed");
  }
}

function verifyChangesets(policy, changedFiles, changesets) {
  const allowed = new Set([
    ...policy.manifests,
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ...policy.chapters,
  ]);
  const notes = changedFiles.filter((path) => /^\.changeset\/[^/]+\.md$/.test(path));
  if (changedFiles.some((path) => !allowed.has(path) && !notes.includes(path)))
    fail("unexpected source scope");
  const release = new RegExp(`^"${PACKAGE}": (minor|major)$`, "m");
  if (!notes.some((path) => release.test(changesets[path] ?? "")))
    fail("peer widening needs a minor Changeset");
}

/** Admit a reviewed widen-only peer change and its development cohort. */
export function verifyAuthoredPeerTransition(input) {
  const { policy, before, files, old, facts } = input;
  verifyManifests(policy, before, files, old, facts);
  verifyLock(policy, before, files);
  verifyContract(policy, input.baseDocuments, input.documents);
  verifyChangesets(policy, input.changedFiles, input.changesets ?? {});
}
