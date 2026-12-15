# Functional update review — DEV-03 / #124

Live Mod Detail now opens a real local review, including unidentified mods
with indexed hashes. Local inventory is fetched without a remote registry
call; installation ID must match the opened item. The user can load a saved
ownership manifest or create one, search indexed enabled package/script
files, explicitly assign exclusive/shared/preserve roles, and save with
revision checks. Newly selected files default to preserve. Stale members
block saving. Prepared queue archives can be associated with the selected
saved manifest and a destination prefix. Complete replacement is opt-in.
The native preview displays ADD/REPLACE/REMOVE/KEEP/BLOCKED and localized
reasons, including ignored archive entries. No active Mods writes.
No claim of automatic archive-to-mod association or ownership completeness.
The current file-search display is capped at 300 results; no full-library
bulk ownership editor, automatic repair of stale manifests, game-close
gate, execution authorization or recovery UI yet. Installation stays disabled.

CI #135: Registry, dependency audit, adversarial native, 5k benchmarks,
visual evidence, MSI build/install/uninstall passed. Rust formatting and
one SourceBindingPanel test failed (57/58). Candidate applies all 31 logged
rustfmt hunks and fixes a test hook returning the mock function as cleanup.
Two new review component tests authored, not run locally. Revalidate on CI.
No release or real-library acceptance.
