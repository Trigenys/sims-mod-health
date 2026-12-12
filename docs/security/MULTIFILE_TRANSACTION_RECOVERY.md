# Multifile transaction and recovery — DEV-02.4 / DEV-02.5

## Durable state

SQLite schema v12 introduces mod_install_journal and mod_install_steps.
A partial unique index admits one active transaction per installation.
Transactions keep immutable canonical root, backup root, old/new hashes,
and a durable per-file ordinal. The journal connection uses synchronous FULL.
Before publishing prepared, copy and verify all old files and incoming
members into a private directory outside Mods. No Mods writes in prepare.
Before each filesystem operation, persist intent, then verify the resulting
hash/absence and persist applied. Only after whole-set verification mark
completed. Replacement uses a synced same-directory temp and rename;
addition uses hard-link create-without-overwrite then removes the temp;
removal requires verified backup and current hash. Cross-file atomicity is
not claimed. File data is synced, but Windows power-loss directory metadata
durability and NTFS behavior require qualification.

## Recovery

On ordinary error, restore backwards using old hashes. Recovery preflights
all targets: pending/restored steps must be old; intent/applied steps may
be old or new. Unknown external edits cause recovery_required without
overwriting them; backups stay intact. Known complete temp copies can be
removed; incomplete or unknown temp bytes require review. Startup only
marks interrupted applying/rolling_back transactions and exposes a narrow
read-only pending-list command. It does NOT mutate files at startup.
Retry rollback under exclusive access, reconcile actual disk state rather
than trusting journal alone. Completed updates are not yet user-rollbackable
with this new core (legacy rollback unchanged).

## Concurrency

Process-local gate keyed by application database serializes native scanner,
legacy apply/rollback and new prepare/apply/rollback. Staging/import/inspection
workers remain independent. Conservative scope: one database, not independent
Mods roots; no cross-process or external game exclusion yet. Existing directory
paths only; reject unsafe paths and reparse points, require canonical containment.
No automatic directory creation, no arbitrary UI paths. Multi-process races,
Windows aliases/hardlinks, free-space preflight, cleanup, power failure and
game-running lock are open.

## Integration and release boundary

Internal core takes trusted native Change records; no Tauri command exposes
prepare/apply/rollback. Before activation, construct changes from a fresh
authorized plan and inspected native staging, hold a guard across validation
and mutation, verify source/release/dependencies/game-closed, update ownership
and source associations, refresh scan, and make recovery action available.
Legacy single-file path remains, now guarded; it does not use this journal.
Incomplete prepare backups are isolated and require cleanup. No on-disk
user data touched by development. Tests authored for three-file change,
nine injected failure boundaries, restart reconciliation, external edit
refusal, stale preflight and guard contention; not executed here. Fixture
bytes exercise transaction semantics, not game compatibility. Windows
qualification and real copied-library acceptance remain mandatory.
