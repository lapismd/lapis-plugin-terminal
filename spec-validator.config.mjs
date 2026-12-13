import {
  defineConfig,
  singleIdVerification,
  tableRequirements,
} from "@lapismd/spec-validator";

export default defineConfig(tableRequirements(), {
  name: "lapis-plugin-terminal",
  idPattern: /^(?:LPT|LPT-SPEC)-\d{3}$/,
  ruleIds: {
    summary: "LPT-SPEC-001",
    governance: "LPT-SPEC-003",
    verification: "LPT-SPEC-003",
    book: "LPT-SPEC-001",
    bookIgnore: "LPT-SPEC-001",
    packageManifest: "LPT-001",
    specFirst: "LPT-SPEC-002",
    internal: "LPT-SPEC-003",
  },
  diagnostics: {
    "SPEC-PKG-PORTABLE": "LPT-SPEC-004",
    "SPEC-PKG-MANIFEST-MISSING": "LPT-001",
    "SPEC-PKG-MANIFEST": "LPT-001",
  },
  validators: {
    summary: true,
    governance: {
      acceptance: false,
      normative: true,
      proseLimits: false,
      references: true,
      changeMap: false,
    },
    verification: singleIdVerification({
      headers: {
        ids: ["ID"],
        status: ["Status"],
        evidence: ["Evidence"],
        required: [],
      },
      statuses: ["Implemented", "Planned", "Visual pending"],
    }),
    book: true,
    packageManifest: {
      name: "@lapis-notes/lapis-plugin-terminal",
      version: "0.10.2",
      privateAllowed: false,
      portableDependencies: true,
      manifestPath: "manifest.json",
      manifest: {
        id: "terminal",
        distribution: "first-party-external",
        provenance: "official",
        enabledByDefault: true,
      },
    },
    specFirst: {
      dependencyUpdates: true,
      mode: "mapped",
      canonicalPattern:
        "^spec/src/(?:plugins/(?:index|terminal)|spec-governance|dependency-automation)\\.md$",
      ignore: [
        "(^|/)node_modules/",
        "(^|/)(?:dist|build|storybook-static)/",
        "^spec/book/",
        "^spec/src/(?:SUMMARY|verification)\\.md$",
        "\\.(?:spec|test)\\.[cm]?[jt]sx?$",
      ],
      rules: [
        {
          pattern: "^\\.github/dependency-automation/",
          chapters: [
            "spec/src/dependency-automation.md",
            "spec/src/spec-governance.md",
          ],
        },
        {
          pattern:
            "^\\.changeset/|^\\.github/workflows/(?:ci|version-packages|tag-release|publish-npm)\\.yml$",
          chapters: ["spec/src/spec-governance.md"],
        },
        {
          pattern: "^(?:package\\.json$|manifest\\.json$|src/)",
          chapters: ["spec/src/plugins/terminal.md"],
        },
        {
          pattern:
            "^(?:pnpm-|scripts/|AGENTS\\.md$|spec-validator\\.config\\.mjs$)",
          chapters: ["spec/src/spec-governance.md"],
        },
      ],
      protected: [
        "^\\.github/dependency-automation/",
        "^\\.changeset/|^\\.github/workflows/(?:ci|version-packages|tag-release|publish-npm)\\.yml$",
        "^(?:package\\.json$|manifest\\.json$|src/|pnpm-|scripts/|AGENTS\\.md$|spec-validator\\.config\\.mjs$)",
      ],
    },
  },
});
