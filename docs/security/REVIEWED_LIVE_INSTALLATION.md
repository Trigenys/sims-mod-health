# Reviewed manual installation — #124

The cumulative PR #136 now exposes an explicit manual replacement and
pending-transaction recovery path. It is not an unattended bulk installer.
The preview binds a SHA-256 review token to the serialized plan, selected
installation root and indexed game patch, archive hash and destination options.
The native installer acquires the shared operation gate and recomputes the
plan; a stale token, blocked plan or missing explicit confirmations fails.
The user confirms source authenticity, appropriate version and required
dependencies manually; these are not automatically verified by the registry.

The UI requires successful isolated rehearsal before offering install,
then separate source/dependency and game-closed confirmations. The native
command independently checks plan, actual old/new hashes, existing canonical
parents, destination aliases, other pending multifile transactions and a
512 MiB input budget. The game process must not be detected; unknown fails.
It is observed before preparation, before each journaled mutation, at
finalization and during rollback. This is not a game-launch lock: there is
still an external race window. Do not start Sims or externally edit Mods
during the operation. Only Windows is supported for live mutation.
No source URL or arbitrary absolute path comes from renderer parameters.

Successful transaction finalization updates the selected ownership revision
and affected membership hashes/paths, invalidates the touched local index
rows and marks the journal completed in one SQLite transaction. If that
metadata transaction fails, the file engine attempts rollback. Backups remain.
A rescan is explicitly required; source bindings are not transferred
automatically to new hashes. The recovery UI can request restoration of
pending transactions after game-closed confirmation and native checks.
If the game starts or external modifications are detected, stop and retain
backups for review. Completed-transaction undo is not yet exposed.

Open before release: full Windows runtime verification and filesystem
race/alias/free-space/power-loss qualification; source/dependency automation;
automatic rescan; independent multi-mod plans and final serial commit queue;
source-binding propagation; legacy mutation coordination; real copied-library
acceptance. The operation gate coordinates same database, not all external
processes. Directory creation for new destination parents remains unsupported.
Rehearsal is an interface requirement, not a persisted native authorization
certificate. New tests authored for stale review token, missing confirmations,
metadata rollback/commit and protected index rows, and rollback on finalization
failure. Local environment lacks Cargo/rustfmt; no new tests claimed passed.
Prior #136 cdb8da7: Registry, frontend, MSI, adversarial/security and benchmarks
passed; 11/12 impact jobs passed, Rust formatting failed. Applied 15/15 prior
formatting hunks; current changes need exact-head integrated CI. No release,
no real user files touched.
