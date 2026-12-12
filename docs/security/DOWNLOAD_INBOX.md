# Download Inbox — DEV-02.1 (#124)

The Health > Updates (All or Mods) panel searches the OS Downloads folder
on demand for supported file extensions (.zip, .package, .ts4script, .rar,
.7z), exposes selection and batch preparation, and reports each result.
It excludes common partial-download suffixes, non-regular files and reparse
points. Selection is constrained to one filename in that directory, with
size and modification time checks; a bounded copy is compared with the
source SHA-256. Originals remain untouched.

Staged copies are kept in app data/download-inbox/<job-id>, outside Mods,
not moved into the active game. Each job has isolated payload bytes and
an entry.json commit marker published only after the copy and observed hash.
A provider SHA-256, when supplied, must match. Observed-only hashes do not
prove authenticity. Entries are not validated archives, compatibility claims,
or permission to install. Partial jobs remain isolated, not listed as ready.
Future consumers must rehash and validate the actual payload before use;
the listing checks metadata/size only. Local filesystem race hardening,
deduplication, disk quota/cleanup, cancellation and restart reconciliation
remain open. The 256 MiB limit is retained, no automatic large-file handling.

Native fetch_download_inbox accepts explicit GitHub release URLs under the
existing allowlist, reusing the legacy download transport. Redirects bounded
to five, 15s connection and 600s total timeout; no new dependencies. No
automatic provider discovery or UI for this command yet. CurseForge requires
qualified authentication/distribution permission; Patreon and other sources
use assisted browser downloads followed by local intake. RAR/7z files may
be staged but extraction is not supported in this slice. No watcher or
automatic installation. Automatic downloads are staged in app data; a
configurable Downloads/SimsModHealth export remains open.

Three native tests cover manual intake, unsafe names/stale size and expected
hash mismatch. No compilation or execution claimed. This is stacked on
DEV-01 integration #131, which still has failing CI; fix and qualify upstream
before merging. DEV-02.2 archive inspection is the next consumer.
