import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";

test("version workflow qualifies its read-only runtime independently of writer activation", () => {
  const workflow = parse(
    readFileSync(".github/workflows/version-packages.yml", "utf8"),
  );
  const validation = workflow.jobs["verify-runtime"];
  assert(
    validation,
    "Disabled version writers still need a qualified read-only workflow",
  );
  assert.equal(validation.if, undefined);
  assert.equal(workflow.permissions.contents, "read");
  assert(
    !validation.steps.some((step) =>
      step.uses?.startsWith("actions/create-github-app-token"),
    ),
  );
  assert(
    validation.steps.some(
      (step) =>
        step.run ===
        "node scripts/dependency-automation/versioning-contract.mjs",
    ),
  );
  assert.equal(workflow.jobs.version.needs, "verify-runtime");
  assert.match(
    workflow.jobs.version.if,
    /LAPIS_DEPENDENCY_VERSION_PR_ENABLED == 'true'/,
  );
});
