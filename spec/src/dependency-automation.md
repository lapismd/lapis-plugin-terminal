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

Current registry dependency coordinates; qualification remains separate.

Manifest, peer and integrity facts SHA256: `da7335ea16448162ae6c2f567efc240dac87825d2ccc7ed8854ca64f8e29c004`.

<!-- prettier-ignore -->
| Manifest | Dependency | Range | Locked version |
| --- | --- | --- | --- |
| `package.json (devDependencies)` | `@lapis-notes/api` | `0.6.5` | `0.6.5` |
| `package.json (devDependencies)` | `@lapis-notes/ui` | `0.2.5` | `0.2.5` |
| `package.json (devDependencies)` | `@lapismd/design-core` | `0.13.4` | `0.13.4` |
| `package.json (devDependencies)` | `@lapismd/spec-validator` | `0.2.1` | `0.2.1` |
| `package.json (peerDependencies)` | `@lapis-notes/api` | `^0.2.4 \|\| ^0.4.0 \|\| ^0.6.0` | `Peer support` |
| `package.json (peerDependencies)` | `@lapismd/design-core` | `^0.12.3 \|\| ^0.13.0` | `Peer support` |

<!-- dependency-intake:framework-registry:end -->
