# First-party dependency admission

LPT-SPEC-002 admits compatible forward patch preparation for every external
first-party registry edge in Terminal's active importer, including peer facts.
The source-owned verifier checks independent manifest/lock/integrity facts,
complete coverage, immutable same-version metadata, peer promises, the maintained
Ghostty patch and unchanged unrelated lock/workspace settings. Shared code is
reference only; this verifier never imports the coordinator writer.

First adoption admits only the exact source-check wiring changes while preserving
the frozen dependency graph. Later candidates must preserve all authored prose
outside managed slots and stay within the reviewed patch scope. Changesets and
the tagged publisher retain their independent release and authority gates.

A public peer change is never a dependency candidate. It is admitted only as an
authored contract change (`authored-peer-transition.mjs`) that:

- widens existing first-party peers only, each previous range kept as an exact
  prefix with new `||` ranges appended; adding, removing, reordering or
  narrowing a peer fails, as does any other manifest field, an unselected peer
  or a runtime dependency change;
- moves each selected development dependency that is also a peer forward to a
  version its new peer range admits, and every other one by forward patch only;
- keeps the workspace file, lock settings and every unselected direct lock entry
  unchanged, with registry-only integrity for each changed package;
- rewrites the "Native hosted consumers" paragraph of `plugins/terminal.md` in
  the same change, leaving all other authored prose unchanged, and adds a minor
  or major Changeset for the package.

<!-- dependency-intake:framework-registry:start -->

Dependency versions and integrity are verified from manifests and lockfiles.
Routine version updates do not require changes to this specification contract.

<!-- dependency-intake:framework-registry:end -->
