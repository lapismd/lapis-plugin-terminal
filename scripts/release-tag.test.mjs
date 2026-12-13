import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";

test("successful main CI automatically prepares the source-pinned release tag", () => {
  const workflow = parse(
    readFileSync(".github/workflows/tag-release.yml", "utf8"),
  );
  assert.deepEqual(workflow.on.workflow_run.workflows, ["Terminal UI CI"]);
  assert.deepEqual(workflow.on.workflow_run.branches, ["main"]);
  assert.deepEqual(workflow.on.workflow_run.types, ["completed"]);
  const job = workflow.jobs.tag;
  assert.match(job.if, /conclusion == 'success'/);
  assert.match(job.if, /head_repository.full_name == github.repository/);
  assert.match(job.if, /event == 'push'/);
  const checkout = job.steps.find((s) =>
    s.uses?.startsWith("actions/checkout@"),
  );
  assert.equal(checkout.with.ref, "${{ github.event.workflow_run.head_sha }}");
  const mint = job.steps.find((s) => s.id === "app");
  assert.equal(mint.if, "steps.release.outputs.tag != ''");
  assert.equal(mint.with["permission-contents"], "write");
});

import { releaseTag } from "./prepare-release-tag.mjs";
const repository = { full_name: "lapismd/lapis-plugin-terminal" };
const sha = "527c0ecc3ee2d6fe76fdce5fc4a9dbfd19e4f42b";
const base = {
  event: {
    repository,
    workflow_run: {
      name: "Terminal UI CI",
      head_repository: repository,
      event: "push",
      head_branch: "main",
      conclusion: "success",
      head_sha: sha,
    },
  },
  pkg: {
    name: "@lapis-notes/lapis-plugin-terminal",
    version: "0.10.1",
    publishConfig: { access: "public" },
  },
  manifest: { id: "terminal", version: "0.10.1" },
  changesets: ["README.md", "config.json"],
  lookup: async () => ({ status: 404 }),
};
test("a merged stable version tags the exact verified commit", async () => {
  assert.deepEqual(await releaseTag(base), { tag: "v0.10.1", sha });
});
test("failed, PR, foreign repository and non-main CI never release", async () => {
  for (const patch of [
    { conclusion: "failure" },
    { event: "pull_request" },
    { head_branch: "feature" },
    { head_repository: { full_name: "foreign/repo" } },
    { name: "Untrusted workflow" },
  ]) {
    assert.equal(
      await releaseTag({
        ...base,
        event: {
          ...base.event,
          workflow_run: { ...base.event.workflow_run, ...patch },
        },
      }),
      null,
    );
  }
});
test("pending changesets and published versions never create tags", async () => {
  assert.equal(await releaseTag({ ...base, changesets: ["pending.md"] }), null);
  assert.equal(
    await releaseTag({
      ...base,
      lookup: async () => ({
        status: 200,
        ok: true,
        json: async () => base.pkg,
      }),
    }),
    null,
  );
});
test("registry outages and unexpected identities fail closed", async () => {
  await assert.rejects(
    releaseTag({ ...base, lookup: async () => ({ status: 503, ok: false }) }),
    /Registry lookup failed/,
  );
  await assert.rejects(
    releaseTag({
      ...base,
      lookup: async () => ({ status: 200, ok: true, json: async () => ({}) }),
    }),
    /Unexpected registry identity/,
  );
});
test("mismatched manifest, prerelease, private package and invalid commit fail closed", async () => {
  for (const patch of [
    { manifest: { id: "terminal", version: "0.10.0" } },
    {
      pkg: { ...base.pkg, version: "0.10.1-rc.1" },
      manifest: { id: "terminal", version: "0.10.1-rc.1" },
    },
    { pkg: { ...base.pkg, private: true } },
    {
      event: {
        ...base.event,
        workflow_run: { ...base.event.workflow_run, head_sha: "bad" },
      },
    },
  ]) {
    await assert.rejects(releaseTag({ ...base, ...patch }), /Invalid/);
  }
});

test("registry verification retries independently of immutable publication", () => {
  const workflow = parse(
    readFileSync(".github/workflows/publish-npm.yml", "utf8"),
  );
  assert.deepEqual(workflow.jobs.publish.needs, ["qualify"]);
  assert.deepEqual(workflow.jobs["verify-registry"].needs, [
    "qualify",
    "publish",
  ]);
  assert.deepEqual(workflow.jobs.release.needs, ["verify-registry"]);
  assert.equal(workflow.jobs.publish.environment, "npm-production");
  assert.equal(workflow.jobs["verify-registry"].environment, undefined);
  const upload = workflow.jobs.qualify.steps.find((s) =>
    s.uses?.startsWith("actions/upload-artifact@"),
  );
  assert.ok(upload);
  // upload-artifact skips dot-directories such as .release unless asked.
  assert.ok(
    !/(^|\/)\./u.test(upload.with.path) ||
      upload.with["include-hidden-files"] === true,
    `${upload.with.path} is hidden from upload-artifact`,
  );
  assert.ok(
    workflow.jobs.publish.steps.some((s) =>
      s.uses?.startsWith("actions/download-artifact@"),
    ),
  );
  assert.ok(
    !workflow.jobs["verify-registry"].steps.some((s) =>
      /npm publish/.test(s.run || ""),
    ),
  );
  assert.ok(
    workflow.jobs["verify-registry"].steps.some((s) =>
      /npm audit signatures --include-attestations/.test(s.run || ""),
    ),
  );
});
