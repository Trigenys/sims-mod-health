# Installation rehearsal and Windows readiness — #124

A native reviewed-plan rehearsal now connects the archive, ownership, planner
and multifile transaction core without mutating active Mods. Recompute plan
under the app database operation gate, reject blocked plans, rehash live old
and staged new bytes, then copy only plan members to a private sandbox with
a separate SQLite database and Mods root. Execute the real transactional
installer there; verify resulting bytes and verify original plan targets
remain unchanged. Clean up the private sandbox if possible. No whole-library
copy, no game launch, no actual install. Input copy budget 512 MiB; total
temporary disk overhead can be higher due to transaction backups/staging.
Existing destination parents required in real root by conservative target
validation. Rehearsal output is not an installation authorization. The
UI offers this only after a nonblocked preview.

The process-local operation gate is replaced by a separate SQLite lock
database and BEGIN IMMEDIATE with zero busy timeout, using the existing
SQLite dependency. This coordinates cooperating processes sharing the same
canonical database path and releases on connection drop/crash; it does not
exclude Sims, external editors, or different databases targeting the same
Mods root. The new journal startup reconciliation takes this gate. Other
metadata writers, legacy startup recovery and bulk scheduler still require
a complete cross-process coordination audit.

Windows tasklist observation returns running, not_detected, or unknown;
non-Windows or unavailable process enumeration stays unknown. This is a
point-in-time observation, not an exclusive game-launch lock. Recovery UI
now loads real pending journal states and the game observation; no rollback
command is exposed. Live installation and recovery remain deliberately
disabled until Windows race/path/disk checks, ownership/source postcommit,
dependency/source authorization, rescan, and real-library qualification.

A native integration fixture executes ADD/REPLACE/REMOVE/KEEP on a copied
subset and checks unchanged originals/unrelated file; a game-process parser
test covers legacy/DX9/DX11 names and unknown status. New tests not executed
locally. Frontend and Registry CI for earlier #136 head ac00941 passed;
remaining jobs on that head were cancelled as newer commits superseded it.
Revalidate exact current head. No merge/deploy. No extra service/dependency.
