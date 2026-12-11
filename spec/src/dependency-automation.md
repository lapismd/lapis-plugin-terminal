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

<!-- dependency-intake:framework-registry:start -->

Dependency versions and integrity are verified from manifests and lockfiles.
Routine version updates do not require changes to this specification contract.

<!-- dependency-intake:framework-registry:end -->
