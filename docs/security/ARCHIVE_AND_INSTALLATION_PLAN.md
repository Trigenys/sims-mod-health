# DEV-02.2 / DEV-02.3 — Archive inspection and dry-run planning (#124)

This bulk lot implements independent native components and connects them
through typed ArchiveMember/Inspection records. No Mods file is mutated.

## Bounded concurrency
Two local worker threads per batch, shared process-wide two-slot permit for
copy/import, inspection and individual plan previews. Import UI now invokes
one native batch rather than sequentially invoking per file. Archive inspection
also runs as a native batch and returns individual results; ordering is stable.
Batch maximum 500 items; no per-file unbounded thread fanout. The pool bounds
active local jobs, not number of concurrent requests/waiting threads or total
disk use. No claim of speedup before benchmarking. Network scheduling,
resource budgets, persistent queue, cancellation and progress streaming remain
DEV-02.6 work. The existing individual provider download is unchanged.

## Archive security
Reopen committed inbox entry, validate ID and root containment, rehash payload.
Reuse TS4Script ZIP preflight and limits (256 MiB compressed, 4096 entries,
64 MiB/member, 512 MiB expanded, 500:1 ratio), reject path traversal,
case collisions, symlinks, encryption, Windows device names and unsafe paths.
Stream supported .package and .ts4script members into uniquely allocated
private inspection directory, using generated names rather than archive paths.
Parse DBPF or inspect TS4Script structure, hash each member, publish marker only
after success. Script archives remain intact, never execute embedded code.
Report ignored entries. RAR/7z not supported. Rehash staged members on load.
These are structural/integrity checks, not malware or source authenticity
proof. Full Windows alias/hardlink/reparse/TOCTOU hardening, disk quota,
cleanup and large archives remain open.

## Plan preview
Native preview accepts installation ID, ownership manifest ID/revision,
inbox/inspection IDs, explicit destination prefix and explicit replacement
completeness. Read existing manifest, other claims and indexed inventory.
Return ADD/REPLACE/REMOVE/KEEP/BLOCKED with reasons and hashes.
Default preserve absent old members unless replacement completeness confirmed.
Shared/preserved files and unrelated path collisions cannot be overwritten.
Block stale claims, case aliases, file/directory collisions and too-deep
script destinations. Keep unchanged bytes. No automatic ownership inference.
The read of ownership and inventory is not one atomic snapshot across both
queries; preview can become stale. A complete replacement flag is not an
installation authorization. Future installer must recompute under shared
mutation/scan lock and verify actual disk, source authenticity, dependencies,
backups, journal and user authorization. No UI editor/plan view yet; only
the archive inspection UI is wired. No file removal or install implemented.

## Evidence
Prior #131 dependency audit and registry CI green, frontend 57/58 and
rustfmt failed. This branch applies 11/12 exact prior rustfmt hunks where
applicable and changes stale-source rejection test to an Error. Remaining
formatting and all new tests require integrated CI. New tests: 100-item
bounded-worker order, archive path rules, fake package, ZIP script preservation,
tamper and case-collision rejection, planner protected/stale/collision cases.
Tests authored, not executed; local environment lacks Cargo/rustfmt.
