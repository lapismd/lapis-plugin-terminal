import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { skipSpecification } from "./spec-policy.mjs";

const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
const botRelease = {
  CI: "true",
  LAPIS_CI_EVENT: "pull_request",
  LAPIS_CI_PR_AUTHOR: "lapismd-dependency-bot[bot]",
  LAPIS_CI_PR_AUTHOR_TYPE: "Bot",
  LAPIS_CI_PR_HEAD: "changeset-release/main",
};

test("Storybook builds the specification book it serves, even on exempt bot PRs", () => {
  const first = scripts["build-storybook"].split("&&")[0].trim();
  const lane = first.match(/^pnpm (?:run )?(\S+)$/u)?.[1];
  assert.ok(
    lane === undefined || !skipSpecification(lane, botRelease),
    `build-storybook starts with ${first}, which bot PRs skip, so spec/book is missing`,
  );
  assert.match(first, /spec-validator build|spec:book/u);
});
