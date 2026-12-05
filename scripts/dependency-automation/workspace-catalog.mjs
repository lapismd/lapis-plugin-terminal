import { isDeepStrictEqual as equal } from "node:util";
import YAML from "yaml";

function normalizeWorkspace(workspace, facts) {
  const copy = structuredClone(workspace);
  for (const [name, version] of Object.entries(copy.overrides ?? {})) {
    const values = new Set(
      Object.values(facts.manifests).flatMap((m) =>
        Object.values(m).flatMap((g) =>
          g[name]?.version ? [g[name].version] : [],
        ),
      ),
    );
    if (values.size === 1 && values.has(version))
      copy.overrides[name] = "<selected>";
  }
  return copy;
}

const firstParty = (name) => /^@(?:lapismd|lapis-notes)\//.test(name);
export function verifyImmutablePackages(policy, before, files, old, facts) {
  const previous = YAML.parse(before["pnpm-lock.yaml"]).packages;
  const current = YAML.parse(files["pnpm-lock.yaml"]).packages;
  for (const path of policy.manifests)
    for (const [type, group] of Object.entries(old.manifests[path]))
      for (const [name, value] of Object.entries(group)) {
        const next = facts.manifests[path][type]?.[name];
        if (!value.version || value.version !== next?.version) continue;
        const key = name + "@" + value.version;
        if (!equal(previous[key], current[key]))
          throw Error("Immutable first-party package metadata changed");
      }
}
const fail = (reason) => {
  throw Error(`Terminal dependency catalog: ${reason}`);
};
export function verifyCatalogTransition(
  policy,
  before,
  files,
  old,
  facts,
  reviewed,
) {
  const a = YAML.parse(before["pnpm-lock.yaml"]),
    b = YAML.parse(files["pnpm-lock.yaml"]);
  if (
    !equal(
      normalizeWorkspace(YAML.parse(before["pnpm-workspace.yaml"]), old),
      normalizeWorkspace(YAML.parse(files["pnpm-workspace.yaml"]), facts),
    )
  )
    fail("workspace settings changed");
  function graph(lock, current) {
    const versions = Object.fromEntries(
      policy.dependencies.map((name) => [
        name,
        Object.values(current.manifests).flatMap((m) =>
          Object.values(m).flatMap((g) =>
            g[name]?.version ? [g[name].version] : [],
          ),
        )[0],
      ]),
    );
    const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const text = (s) => {
      for (const [name, version] of Object.entries(versions))
        s = s.replace(
          new RegExp(`(^|\\()${escape(name + "@" + version)}(?=$|[()])`, "g"),
          (_m, prefix) => prefix + name + "@<selected>",
        );
      return s.replace(/\([a-f0-9]{32}\)/g, "(<context>)");
    };
    const walk = (value, name = "") => {
      if (typeof value === "string")
        return text(
          Object.hasOwn(versions, name) &&
            value.split("(")[0] === versions[name]
            ? "<selected>" + value.slice(versions[name].length)
            : value,
        );
      if (Array.isArray(value)) return value.map((v) => walk(v, name));
      if (!value || typeof value !== "object") return value;
      const result = {};
      for (const [key, item] of Object.entries(value)) {
        const identity = text(key);
        if (Object.hasOwn(result, identity)) fail("ambiguous peer context");
        result[identity] = walk(
          item,
          key === "version" || key === "specifier" ? name : key,
        );
      }
      return result;
    };
    const settings = walk(
      Object.fromEntries(
        Object.entries(lock).filter(
          ([key]) => !["packages", "snapshots"].includes(key),
        ),
      ),
    );
    for (const row of Object.values(settings.importers ?? {}))
      for (const type of [
        "dependencies",
        "optionalDependencies",
        "devDependencies",
      ])
        for (const name of policy.dependencies)
          if (row[type]?.[name]) row[type][name].specifier = "<range>";
    const packages = {};
    for (const [key, row] of Object.entries(lock.packages ?? {}))
      if (firstParty(key)) {
        const name = key.slice(0, key.lastIndexOf("@"));
        const identity = text(key);
        if (Object.hasOwn(packages, identity))
          fail("ambiguous first-party identity");
        const normalized = walk(row);
        if (key === `${name}@${versions[name]}`)
          normalized.resolution = {
            ...normalized.resolution,
            integrity: "<selected>",
          };
        packages[identity] = normalized;
      }
    const peers = (s) =>
      [...text(s).matchAll(/(?:^|\()(@(?:lapismd|lapis-notes)\/[^()]+)/g)]
        .map((m) => m[1])
        .sort();
    const edges = [];
    for (const [key, row] of Object.entries(lock.snapshots ?? {})) {
      const references = ["dependencies", "optionalDependencies"].flatMap(
        (type) =>
          Object.entries(row[type] ?? {})
            .filter(([name]) => firstParty(name))
            .map(([name, version]) => [type, name, walk(version, name)]),
      );
      if (!firstParty(key) && !peers(key).length && !references.length)
        continue;
      const primary = key.split("(")[0],
        owner = firstParty(primary)
          ? text(primary)
          : primary.slice(0, primary.lastIndexOf("@"));
      edges.push(
        JSON.stringify([
          owner,
          peers(key),
          references.sort((x, y) =>
            JSON.stringify(x).localeCompare(JSON.stringify(y)),
          ),
        ]),
      );
    }
    return { settings, packages, edges: [...new Set(edges)].sort() };
  }
  const previous = graph(a, old),
    current = graph(b, facts);
  if (!equal(previous.settings, current.settings))
    fail("unrelated importer or workspace lock setting changed");
  if (!equal(previous.packages, current.packages))
    fail("unrelated first-party metadata changed");
  if (!equal(previous.edges, current.edges))
    fail("unrelated first-party edge changed");
  for (const [key, row] of Object.entries(b.packages ?? {}))
    if (
      !equal(a.packages?.[key], row) &&
      (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(row.resolution?.integrity ?? "") ||
        Object.keys(row.resolution).length !== 1)
    )
      fail("changed package lacks registry-only integrity");
}
