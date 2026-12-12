import { appendFile, readFile, readdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function releaseTag({ event, pkg, manifest, changesets, lookup }) {
  const run = event.workflow_run;
  if (
    event.repository?.full_name !== "lapismd/lapis-plugin-terminal" ||
    run?.head_repository?.full_name !== event.repository.full_name ||
    run.name !== "Terminal UI CI" ||
    run.event !== "push" ||
    run.head_branch !== "main" ||
    run.conclusion !== "success"
  )
    return null;
  if (!/^[a-f0-9]{40}$/.test(run.head_sha))
    throw Error("Invalid verified commit");
  if (
    pkg.name !== "@lapis-notes/lapis-plugin-terminal" ||
    pkg.private ||
    pkg.publishConfig?.access !== "public" ||
    manifest.id !== "terminal" ||
    manifest.version !== pkg.version ||
    !/^\d+\.\d+\.\d+$/.test(pkg.version)
  ) {
    throw Error("Invalid stable public package identity");
  }
  if (changesets.some((name) => name.endsWith(".md") && name !== "README.md"))
    return null;
  const response = await lookup(
    `https://registry.npmjs.org/${encodeURIComponent(pkg.name)}/${pkg.version}`,
  );
  if (response.status === 404)
    return { tag: `v${pkg.version}`, sha: run.head_sha };
  if (!response.ok) throw Error(`Registry lookup failed: ${response.status}`);
  const published = await response.json();
  if (published.version !== pkg.version || published.name !== pkg.name)
    throw Error("Unexpected registry identity");
  return null;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [event, pkg, manifest, changesets] = await Promise.all([
    readFile(process.env.GITHUB_EVENT_PATH, "utf8").then(JSON.parse),
    readFile("package.json", "utf8").then(JSON.parse),
    readFile("manifest.json", "utf8").then(JSON.parse),
    readdir(".changeset"),
  ]);
  const plan = await releaseTag({
    event,
    pkg,
    manifest,
    changesets,
    lookup: (url) => fetch(url, { signal: AbortSignal.timeout(30000) }),
  });
  if (plan) {
    await appendFile(
      process.env.GITHUB_OUTPUT,
      `tag=${plan.tag}\nsha=${plan.sha}\n`,
    );
    console.log(`Prepare ${plan.tag} from verified commit ${plan.sha}`);
  } else console.log("No unpublished stable version is ready for tagging.");
}
