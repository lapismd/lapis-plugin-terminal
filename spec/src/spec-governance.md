# Specification governance

## Requirements

| ID           | Requirement                                                                                                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LPT-SPEC-001 | `spec/src` MUST remain the canonical standalone specification and MUST build with mdBook. Storybook MUST render every canonical chapter as a native MDX Docs page with Markdown tables and MUST bundle the rendered mdBook under /spec/. GitHub Pages MUST deploy the catalog and book together from main.                                                                                                                                                                                                        |
| LPT-SPEC-002 | Protected package, manifest, source, agent-guidance, and validation changes MUST update an owning canonical chapter in the same Jujutsu change. Existing dependency version updates and lockfiles MAY omit canonical edits for any author on PRs and main; all functional gates remain required. A public peer range MAY only widen, as an authored change that updates the owning hosted-consumer contract and adds a minor Changeset ([Dependency admission](dependency-automation.md)). |
| LPT-SPEC-003 | Every normative requirement ID MUST be unique and MUST have exactly one verification row.                                                                                                                                                                                                        |
| LPT-SPEC-004 | Published package manifests MUST use portable semver ranges and MUST NOT contain `workspace:`, `link:`, `file:`, or machine-specific dependency paths.                                                                                                                                           |

The shared `@lapismd/spec-validator` package is repository validation tooling,
not a runtime package. It MUST resolve from npm through the root development
dependency. This exception does not weaken source-first validation for runtime
Lapis or Design Core dependencies.

Validation uses the Deno-free spec-validator 0.2.1 release from npm. The
qualified hosted UI uses released API/Design Core peers, never local source
aliases in the publishable manifest, workspace configuration or lockfile.
The committed lockfile resolves the validation cohort that the "Native hosted
consumers" paragraph of `plugins/terminal.md` names, from npm; clean registry
installation passes the test, check, build, specification and package lanes.

The canonical GitHub repository is `lapismd/lapis-plugin-terminal`. Pull requests
and main pushes run the source, test, build, specification and package checks
on Node 24 with locked registry dependencies. A source-matching `v*` tag runs
the same locked qualification before immutable public npm publication, verifies
the packaged Ghostty WASM and runtime manifest in a clean consumer, checks npm
signatures and provenance, and only then creates the GitHub release. Initial
publication may use the protected bootstrap token; later releases use the npm
trusted publisher through GitHub OIDC.

Renderer lifecycle, theme and viewport checks run in real Chromium at Retina pixel density alongside units. Unpublished upstream renderer qualification uses ignored archives and explicit pnpm hooks without lockfile writes; portable registry ranges remain authoritative for publication.

The maintained Ghostty patch is an explicit user-authorized exception to the
workspace dependency-patch restriction. It backports the owning upstream source
fix to the exact registry version, records source/artifact hashes, and is bundled
into the public Terminal package. Local archive overrides are not required for
Ghostty acceptance. CI and tagged release qualification verify both normal source and packaged runtime lanes. Beyond the backport it rounds the overlay scrollbar track and thumb (LPT-015);
a JavaScript-only patch change reuses the pinned, hash-verified WASM after the
unchanged backport reproduces the pinned JavaScript and type hashes.

The 0.1.1 release uses the existing immutable v-tag workflow after source and
packaged-runtime qualification, retaining the pnpm patch and its checksums.

Package Storybook validation runs through `pnpm test:storybook`, which executes
every story's play function and an axe check that fails on violations, in
headless Chromium. `pnpm build-storybook` produces the static catalog. Stories
whose appearance changed MUST keep the `visual-pending` tag. They MUST NOT
update visual baselines without approval (LPT-007).

## Dependency preparation tooling

LPT-SPEC-002 uses reviewed Node-only Changesets 3.0.3 to prepare source version
PRs. The workflow remains behind its explicit activation variable; it grants no
publication authority. The source recipe synchronizes npm, runtime manifest,
plugin fallback and specification version identities before refreshing the lock.
The pinned Ghostty patch, tagged publisher and all existing functional/package
checks remain required. Only trusted dependency-bot PRs receive the shared
specification exemption; functional checks remain active. Source tooling tests
run in ordinary checks, and YAML is a direct registry development dependency.

Current source registry coordinates are independently guarded for every first-party dependency. Candidate qualification and publication remain separate.

<!-- dependency-intake:framework-registry:start -->

Current registry dependency coordinates; qualification remains separate.

Manifest, peer and integrity facts SHA256: `6b5a24a3bf7f8537cf9e2020fc16a5db910ec4c7b0d404bd37ea964764e7258b`.

<!-- dependency-intake:framework-registry:end -->

The version workflow always validates its read-only Node executable and source
version synchronization contract, even when version-PR creation is disabled.
Only the dependent writer job is activation-gated; it cannot mint a token before
that validation passes. A disabled writer therefore does not turn normal source
qualification into a skipped workflow.

The 0.2.0 release uses the same immutable v-tag workflow after source and
packaged-runtime qualification, with its changeset consumed into CHANGELOG.md.

The 0.3.0 release uses the same immutable v-tag workflow after source and
packaged-runtime qualification, with its changesets consumed into CHANGELOG.md.

The optional mux rename methods are a minor contract change: hosts that omit
them keep working and simply hide session and tab renaming.

The 0.4.0 release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It is the first published release after 0.2.0,
so it also carries the unpublished 0.3.0 changes.

The 0.5.0 release uses the same immutable v-tag workflow after source and
packaged-runtime qualification.

The 0.6.0 release uses the same immutable v-tag workflow after source and
packaged-runtime qualification.

The 0.6.1 patch release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It draws Rex panes at the grid their size owner
imposes and makes claim-on-focus the default Rex pane control. Its release commit
consumes the patch changeset into CHANGELOG.md.

The 0.6.2 patch release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It disables the Rex float toggle on a window's
only tiled pane (LPT-031), so floating it can no longer empty the tiled layer. Its
release commit consumes the patch changeset into CHANGELOG.md.

The 0.7.0 minor release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It adds optional `program` metadata to mux panes, pane
program events and session summary `programs` (LPT-038 to LPT-041). It is a
backward-compatible contract change: hosts that send none keep the generic
terminal icon and show no activity. Its release commit consumes the minor
changeset into CHANGELOG.md.

The 0.8.0 minor release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It adds `TerminalMuxPlugin` and the command
transport client (LPT-042 to LPT-044) without changing any published peer
range, and its release commit consumes the minor changeset into CHANGELOG.md.

The 0.9.0 minor release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It adds host launch control, reconnect and the
command terminal client (LPT-045 to LPT-048), and it appends the API 0.10 to
0.12 and Design Core 0.14 to 0.16 cohorts through the authored widen-only peer
path. Its release commit consumes both minor changesets into CHANGELOG.md.

The 0.10.2 patch release uses the same immutable v-tag workflow after source and
packaged-runtime qualification. It retires the last tab's shell when closing it
also closes the leaf (LPT-049), and its release commit consumes the patch
changesets into CHANGELOG.md.

The 0.10.2 tag never reached npm: the qualify job packs into `.release`, and
`actions/upload-artifact` skips dot-directories unless `include-hidden-files`
is set, so no archive reached the publish job. The 0.10.3 patch release ships
the 0.10.2 changes through the corrected workflow; tags stay immutable.

The shared terminal workspace carries a minor changeset for both plugin entry
points. Its consumer acceptance uses the packed plugin in Server’s hosted
terminal catalog and Desktop’s shared-plugin integration catalog. The changeset includes self-contained tabs by default and a declarative opt-in to separate Lapis tabs. Both modes are qualified before release.

The release package includes the lapis-rex guide and the skill content generated from it during prepack. The app-backed installation check compares the installed guide to the source.

Restore tests cover both legacy start keys and newly opened tabs: an explicit start request belongs only to the live terminal owner (LPT-045).

Window move qualification exercises the capability reported at status, attach and refresh, the last-window transfer through the workspace coordinator, and palette reordering and transfer in the standalone Rex story.

Palette keybinding changes carry a patch changeset and are qualified in both the Terminal and standalone Rex workspace stories, including idle and recording states, full-width saved chips above the command row, both discard actions and icon contrast.

The 0.10.0 release qualifies explicit launch and negotiated window moves with the shared workspace and shortcut editor before tagging the versioned package.

Terminal UI follow-up qualification covers event-driven shortcut chips and short bottom-panel headers in live Storybook before automated checks.

The README documents package integration, Terminal and Rex surfaces, settings, validation and release delivery. The build-storybook task builds the canonical mdBook before copying it into the static catalog, including on dependency-bot and release PRs whose specification checks are exempt, because the book is a catalog input rather than a specification gate. The check:pages task verifies the catalog entry points, specification chapter, verification table and all native Docs sidebar entries. Pull requests verify the deployment artifact before merge.

The main branch requires the GitHub Actions Verify source and package check for pull requests, including administrators, with resolved conversations and stale review dismissal. Automatic merging and branch deletion after merge are enabled. The npm-production environment requires the repository owner review and admits only v-prefixed release tags.

After successful main push CI, tag-release.yml checks the exact verified commit for a synchronized public stable version and no pending changesets. It checks npm before minting a repository-scoped dependency App token and creates an immutable matching v-tag only for an unpublished version. The App token permits the existing protected publish workflow to run. Failed, pull-request, non-main and foreign-repository runs cannot tag; registry errors fail closed. Existing tags are never moved.

Release qualification packs one verified archive and uploads it immutably. The protected publish job consumes those exact bytes. Registry installation and provenance verification run in a separate job with bounded metadata and attestation propagation waits, so a failed verification can be retried without rebuilding or publishing again. Registry integrity must match the qualified archive. GitHub release creation waits for verification.

Close-control contrast qualification covers the shared tab and pane confirmation component, including white destructive-state icons and cancellation in light and dark Storybook views.
