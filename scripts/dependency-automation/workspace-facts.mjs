import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import YAML from "yaml";
import { validRange, satisfies, stableVersion } from "./registry-range.mjs";

import { expectedPolicy } from "./workspace-policy.mjs";
export const policyPath = ".github/dependency-automation/canonical-intake.json";
const sections = [
  "dependencies",
  "optionalDependencies",
  "devDependencies",
  "peerDependencies",
];
const fail = (reason) => {
  throw Error(`Terminal canonical dependency intake: ${reason}`);
};

// Terminal verifies its actual source data, without importing the shared writer.
export function verifyCanonicalIntake({ read }, expected = expectedPolicy) {
  const policy = JSON.parse(read(policyPath));
  if (!isDeepStrictEqual(policy, expected))
    fail("source opt-in changed or unsupported");
  const lock = YAML.parse(read("pnpm-lock.yaml"));
  const workspace = YAML.parse(read("pnpm-workspace.yaml"));
  const facts = {
    schemaVersion: 2,
    repository: policy.repository,
    manifests: {},
  };
  const rows = [];
  const identities = new Set();
  for (const [importer, entry] of Object.entries(lock.importers ?? {}))
    for (const type of sections)
      for (const name of policy.dependencies)
        if (
          entry[type]?.[name] &&
          !String(entry[type][name].version).startsWith("link:") &&
          !policy.manifests.includes(
            importer === "." ? "package.json" : `${importer}/package.json`,
          )
        )
          fail("undeclared active importer");
  for (const path of [...policy.manifests].sort()) {
    const manifest = JSON.parse(read(path));
    const importer = path === "package.json" ? "." : path.slice(0, -13);
    const selected = {};
    for (const type of sections)
      for (const name of [...policy.dependencies].sort()) {
        const declared = manifest[type]?.[name];
        if (
          declared === undefined ||
          (typeof declared === "string" && declared.startsWith("workspace:"))
        )
          continue;
        if (typeof declared !== "string") fail("invalid declared dependency");
        const range = declared.startsWith("catalog:")
          ? (declared.slice(8)
              ? workspace.catalogs?.[declared.slice(8)]
              : workspace.catalog)?.[name]
          : declared;
        if (
          typeof range !== "string" ||
          !validRange(range) ||
          /^(?:workspace|file|link|https?|git|npm):/.test(range)
        )
          fail("non-registry or invalid range");
        let version = null,
          integrity = null;
        if (type !== "peerDependencies") {
          const entry = lock.importers?.[importer]?.[type]?.[name];
          version =
            typeof entry?.version === "string"
              ? entry.version.split("(")[0]
              : null;
          const resolution = lock.packages?.[`${name}@${version}`]?.resolution;
          integrity = resolution?.integrity;
          if (
            !stableVersion(version) ||
            !satisfies(version, range) ||
            !(
              entry.specifier === declared ||
              (declared.startsWith("catalog:") && entry.specifier === range)
            ) ||
            !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity ?? "") ||
            Object.keys(resolution ?? {}).some((key) => key !== "integrity")
          )
            fail("manifest/lock registry coordinates disagree");
          identities.add(name);
        }
        (selected[type] ??= {})[name] = { declared, range, version, integrity };
        rows.push([
          `${path} (${type})`,
          name,
          range,
          version ?? "Peer support",
        ]);
      }
    if (!Object.keys(selected).length)
      fail("selected manifest has no registry edge");
    facts.manifests[path] = selected;
  }
  if (identities.size !== policy.dependencies.length)
    fail("missing registry identities");
  const digest = createHash("sha256")
    .update(JSON.stringify(facts))
    .digest("hex");
  const start = `<!-- dependency-intake:${policy.slot}:start -->`;
  const end = `<!-- dependency-intake:${policy.slot}:end -->`;
  for (const path of policy.chapters) {
    const text = read(path);
    if (text.split("\n").length > 400 || Buffer.byteLength(text) > 32768)
      fail(`oversized chapter: ${path}`);
    if (
      text.split(start).length !== 2 ||
      text.split(end).length !== 2 ||
      text.indexOf(end) < text.indexOf(start)
    )
      fail(`missing or ambiguous slot: ${path}`);
    const body = text.slice(
      text.indexOf(start) + start.length,
      text.indexOf(end),
    );
    if (
      body.trim() ===
      "Dependency versions and integrity are verified from manifests and lockfiles.\nRoutine version updates do not require changes to this specification contract."
    )
      continue;
    const lines = body.trim().split("\n");
    const fingerprints = [
      ...body.matchAll(
        /Manifest, peer and integrity facts SHA256: `([a-f0-9]{64})`\./g,
      ),
    ];
    const table = lines.filter((line) => line.startsWith("|"));
    const cells = (line) =>
      line
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim().replaceAll("`", "").replaceAll("\\|", "|"));
    const compact =
      policy.chapters.includes("spec/src/dependency-automation.md") &&
      path !== "spec/src/dependency-automation.md";
    if (
      lines[0] !==
        "Current registry dependency coordinates; qualification remains separate." ||
      fingerprints.length !== 1 ||
      fingerprints[0][1] !== digest ||
      (compact
        ? table.length !== 0
        : !isDeepStrictEqual(cells(table[0] ?? ""), [
            "Manifest",
            "Dependency",
            "Range",
            "Locked version",
          ]) ||
          !isDeepStrictEqual(cells(table[1] ?? ""), [
            "---",
            "---",
            "---",
            "---",
          ]) ||
          !isDeepStrictEqual(table.slice(2).map(cells), rows))
    )
      fail(`stale or malformed facts: ${path}`);
    const rest = lines.filter(
      (line) =>
        line.trim() &&
        !line.startsWith("|") &&
        line !== lines[0] &&
        line !== "<!-- prettier-ignore -->" &&
        line !== fingerprints[0]?.[0],
    );
    if (rest.length) fail(`manual content inside managed slot: ${path}`);
  }
  return { facts, digest, chapters: policy.chapters.length };
}

export function verifyCompleteRegistryCoverage(read, policy = expectedPolicy) {
  const lock = YAML.parse(read("pnpm-lock.yaml"));
  const manifests = Object.keys(lock.importers ?? {}).map((importer) => {
    const file = importer === "." ? "package.json" : `${importer}/package.json`;
    return { importer, file, manifest: JSON.parse(read(file)) };
  });
  const owned = new Set(manifests.map(({ manifest }) => manifest.name));
  for (const { importer, file, manifest } of manifests) {
    for (const type of sections)
      for (const [name, range] of Object.entries(manifest[type] ?? {})) {
        if (
          !/^@(?:lapismd|lapis-notes)\//.test(name) ||
          owned.has(name) ||
          String(range).startsWith("workspace:")
        )
          continue;
        if (
          !policy.dependencies.includes(name) ||
          !policy.manifests.includes(file)
        )
          fail(`uncovered first-party registry edge: ${file}:${type}:${name}`);
      }
  }
}
