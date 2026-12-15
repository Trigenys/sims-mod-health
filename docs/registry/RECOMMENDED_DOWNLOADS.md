# Registry downloads and post-install refresh — #124

The new /v1/health/downloads endpoint evaluates installed release IDs against
the requested patch, then returns public GitHub release assets for the
recommended release only. Requires recorded public repository identity,
matching HTTPS release asset path, supported filename, bounded size and a
unique SHA-256 from provider ingestion. No tokens, arbitrary URLs, private
repositories, RAR/7z or missing/disputed digests. Source publication alone is
not proof of archive completeness or license to redistribute; no mirroring.

Native desktop discovers exact deterministic identities in the active
indexed library, excludes mixed releases, checks recommendation identity
and revalidates the selected artifact ID/release/hash before queueing.
Uses existing three-worker persistent preparation queue; no URL is passed
by the new renderer command. FR/EN Health UI shows version, source, digest
and selected files. Multiple assets can be offered for a release; the user
must select the correct package(s) and review archive contents. The same
source-key dedup and expected hash verification apply. No automatic
installation authorization. Registry connection and populated evidence are
required; no invented production URL, no CurseForge authentication bypass.
Other sites still need assisted browser intake; current patch only, no target
patch selector yet. A recommendation is not a dependency-compatibility check.

After successful single/batch install, UI automatically invokes incremental
rescan for the explicit installation ID. Verify recorded root, refuse pending
recovery, reuse scanner and its operation gate. A scan failure/cancellation
is reported separately from successful installation. No guarantee that
previously mounted views reload; reopen library if needed. No persistent
post-install rescan task on process exit.

API integration fixture, native identity-filter test and UI queue test added.
Not executed locally. Previous c6671f4: Registry CI and 11/12 impact jobs
passed; Rustfmt was the remaining failed gate. Applied all 44 logged hunks.
New exact-head formatting/tests and Windows end-to-end qualification remain
required. No merge, registry deployment or installer release.
