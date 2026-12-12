# Bulk reviewed replacements — #124

A native batch coordinator and Health > Updates panel now let the user
select up to 100 prepared archives, suggest existing ownership manifests,
review individual associations, preview selected plans and invoke serial
transactional installation under a shared operation gate.

Suggestions require an unambiguous exact relative-path overlap (optionally
with one inferred destination prefix) with an exclusive member of a
non-stale saved ownership manifest. Other claimed destinations disqualify
the suggestion. A suggestion does not prove creator, mod identity, version,
archive completeness, or dependency compatibility. No manifest is created
automatically. No filename-only ownership or deletion inference. Complete
replacement is opt-in per mod; otherwise absent old members are retained.
Unmatched or ambiguous archives require individual review.

The existing bounded two-worker pool computes suggestions and previews;
the three asynchronous preparation workers remain unchanged. The batch
rejects duplicate manifests, duplicate inbox IDs, mixed installations,
changed review tokens, blocked plans and cross-plan equal/ancestor path
collisions (including KEEP). Execution holds the shared Mods gate and uses
the existing native per-mod transaction path; writes are serial, not one
atomic transaction for the whole lot. After an error it continues only if
rollback succeeded and no pending recovery is present; otherwise it returns
remaining entries as not attempted. The user must confirm the complete set
of reviewed plans, source/version/dependencies, and the game-closed condition.
No automatic compatibility approval; the bulk UI does not require the
isolated rehearsal that the single-mod UI offers. Native process observations
are not a game-launch lock. Per-mod transaction journals persist; the batch
result/remaining execution list itself is not a persistent resume queue.
Successful changes still require a rescan; prepared queue rows are not
automatically marked consumed. No automatic provider download integration,
source-binding transfer, full Windows race qualification or real library
acceptance yet. The code is not merged/released.

Three native tests authored: unique/ambiguous path suggestions, batch scope
and duplicate rejection, case and file/directory conflicts. No tests for this
head executed locally. Previous Registry CI passed on fe2c2b6; impact CI was
pending when this lot began. Qualification must target the final head.
