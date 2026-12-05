export const expectedPolicy = {
  schemaVersion: 2,
  kind: "workspace-dependency-intake",
  repository: "lapismd/lapis-plugin-terminal",
  slot: "framework-registry",
  dependencies: [
    "@lapis-notes/api",
    "@lapis-notes/ui",
    "@lapismd/design-core",
    "@lapismd/spec-validator",
  ],
  manifests: ["package.json"],
  chapters: [
    "spec/src/plugins/terminal.md",
    "spec/src/spec-governance.md",
    "spec/src/dependency-automation.md",
  ],
  lockClosure: "registry-transitives",
};
