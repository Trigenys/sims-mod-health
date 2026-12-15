# Target-patch preparation and assisted sources

The recommendations UI accepts an optional exact four-component Windows
patch version. Empty uses the indexed installed version. Target evaluation
uses the existing compatibility service and exact registry identities without
overwriting the installed version or local inventory. Unknown target evidence
does not invent compatible releases. This is manual entry, not a catalog of
future patches, and does not guarantee that the requested version exists.

Registry-selected downloads now persist installation ID and target patch in
SQLite migration 14. The preparation queue may download and inspect before the
game update; preview and live installation revalidate the scoped inbox against
the indexed patch and local GameVersion.txt observation. Wrong installation,
missing/mismatched patch or unavailable local version fail closed. User must
update and rescan (and may need to launch the updated game to refresh the
version file) before installation. This scope is attached to registry queue
entries, not arbitrary independently imported files; it is not DRM or a
complete guarantee of mod compatibility. Manual imports still require review.
A separate scope may cause a duplicate download of identical bytes; full
content-addressed dedup remains pending.

Health > Updates also lists saved creator links grouped by URL with local file
paths and a copy/select action. User downloads in the external browser and
imports through the existing Downloads inbox. No arbitrary automated requests,
login, paid-content or API restriction bypass. Links are manually registered,
not automatically discovered; CurseForge automatic integration is not delivered.

Previous exact head 5147260: Registry CI green, 11/12 impact jobs green,
Rustfmt only failed. Applied 12/12 prior logged formatting hunks; new code
still requires formatting and exact-head CI. Two new native regression tests
and adjusted UI request fixture authored, not executed locally. No merge,
deployment, production registry population, or Windows release.
