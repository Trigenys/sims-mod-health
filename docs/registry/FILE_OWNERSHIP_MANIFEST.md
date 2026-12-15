# Local file ownership manifest — DEV-01.4 / #124

## Contract

Schema v11 adds ownership_manifests and ownership_members; no changes to user
files, existing scanner rows or saved source links. A manifest is a stable local
ID scoped to one installation, with name and optimistic revision. Each member
is recorded as its scanned relative path, SHA-256 and explicit role:

- exclusive: candidate for future replacement/removal by this manifest only;
- shared: never remove or overwrite as part of this manifest alone;
- preserve: never mutate as part of this manifest.

All unlisted files (including user configurations and unrelated content) are
preserved by default. A canonical registry match or user-saved creator URL is
not proof of complete ownership. Explicit review is required to establish or
amend a manifest; no fuzzy grouping can authorize mutation.

The narrow native commands save_ownership_manifest, list_ownership_manifests,
and remove_ownership_manifest manage SQLite metadata only. Save validates every
member against its installation, file ID, path and unique scanned SHA-256 in
one immediate SQLite transaction. Conflicting claims are rejected atomically:
an exclusive member cannot coexist with any other manifest's claim at the
same normalized path; shared/preserve claims may coexist. Case-folded separator
normalization is a conservative collision key, not actual Windows canonicalization.

List exposes indexMatches (not a live disk guarantee). A missing or changed
file remains recorded for review; a rename does not transfer ownership
automatically. Revisions prevent stale edits/deletion. Removing a manifest
deletes only its metadata, never a Mods file.

## Integration boundary

DEV-02 must compute ADD/REPLACE/REMOVE/KEEP from a reviewed old manifest and
a verified incoming archive manifest; any absent or uncertain membership,
shared ownership, stale evidence, or filesystem collision must block unsafe
changes. Recheck real on-disk hashes, game/process locks, Windows reparse
points and aliases immediately before mutation; verify backups and journal
each operation. An indexed match alone is never authorization to delete.
No arbitrary external files, user config overwrite or automatic download.

This slice is the storage/native contract only. The visual manifest editor,
cross-file manual grouping, archive member manifests, dry-run plan, live
filesystem checks and transactional replacement remain open. No mutation
engine consumes these records yet. Existing v9/v10 binaries cannot open the
newer schema; validate upgrade on copied databases and retain a backup before
upgrading. No Windows runtime or Rust compilation has been performed here.
