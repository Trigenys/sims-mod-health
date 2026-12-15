# Game version history — baseline 2026-12-15

Refs #124. The existing `GamePatch` model and exact/range compatibility engine remain authoritative for compatibility evidence. No new DB table and no compatibility claims are inferred from this dataset.

- 186 reported archive entries across 2014–2026 from https://sims4.crinrict.com/eng/extras-2/list-of-patches/.
- 40 exact platform builds directly cross-checked against the linked official EA patch notes, including March 2025 and December 2026.
- The archive preserves its reported precision and dates; e.g. 1.124.55 and 1.123.80 conflict with EA 1.124.54 and 1.123.85 respectively and are not promoted to exact builds. Source coverage is explicitly partial; launch-date discrepancies, missing hotfixes, legacy editions and full old platform builds require further reconciliation.
- Shared JSON ships with registry and desktop; read endpoint GET /v1/game-content/patch-history. Settings exposes date of exact local build (if known) and latest build in the bundled snapshot, not an assertion of current live availability.
- Optional transactional ingestion after review: from registry service directory, `python -m app.services.game_patch_history`. Imports only exact official builds into existing GamePatch rows with provenance; existing rows are preserved, conflicts counted. No production ingestion performed by this change.
- Next stage: ingest and reconcile the remaining publisher archive including hotfixes, full Windows/macOS builds and platform-specific dates. Scheduled retrieval must stage changes for qualification, never silently change mod compatibility or install the game. A game build does not prove a mod is compatible, nor does the descriptive archive establish DLC integrity.

Related reuse research: https://github.com/BigBadBleuCheese/Sims-4-Tuning (versioned tuning changes, not a complete release catalog); https://github.com/Oops19/TS4-PatchXML (version-specific tuning cache, not a historical release authority). Evaluate licensing and technical evidence before reuse; no external game assets vendored.

## Staged EA collector

Run `python -m app.sources.ea_patch_notes --output patch-candidates.json --mode recent` from `services/registry-api`, or use `--mode historical` for bounded date probes. The report lists new candidates, matching records, disagreements, absent archives and fetch/parse failures. It does not write to the database or replace the published catalog. A source header's explicit update date takes precedence over article publication date; the August 6, 2026 article is dated August 4 but explicitly identifies its update as August 6. The December 2, 2025 PC/Mac versions differ; retain the exact values as printed. Review candidates before importing. A daily read-only GitHub workflow is defined; the schedule takes effect only after inclusion on the default branch. The historical archive remains partial. No completeness percentage is claimed.

## Supplemental historical archive (2026-12-15.3)

179 exact reported PC/Mac observations (2014–June 2020) from https://sims.fandom.com/fr/wiki/Les_Sims_4/Patchs are retained independently, without promoting community claims into GamePatch. This source has possible errors (e.g. 2016 Mac suffixes and 2017 asymmetric build); preserve the source text and review against primary notes. 44 publisher-confirmed records, including March 17 and August 4 2026. August 4 is sourced to TheSimsDirect's official forum post, separately from August 6. The PR workflow now exercises live EA pages with a four-build strict smoke test. Historical collection probes both archive date sets. No claim of exhaustive coverage, no production deployment performed.

## Numbered archive 2026-12-15.4

Bulk extraction from https://sims.fandom.com/wiki/The_Sims_4/Patch on 2026-12-15: all 210 numbered rows 1–210 were retrieved, containing 401 explicit Windows/macOS build observations. Each observation retains its patch-specific URL and exact date; missing platform cells stay absent. These complement the earlier 179 community observations, not necessarily distinct builds. 2 observations disagree with an existing official build for the same platform/date; retain both source records without overriding EA. This is full coverage of that numbered archive only, not a proof of all real EA hotfixes. The historical collector now runs against the union of date sets on PR, producing an evidence artifact before publication. No community report is automatically imported into GamePatch.

## Publisher archive and deployment startup (2026-12-15.5)

Extracted explicit dated headers from https://forums.ea.com/discussions/the-sims-4-technical-issues-pc-en/re-info-sims-4---patch-notes-updated-april-6th/11571159 (EA Community Admin archive, 2014–2016), plus seven official 2024 EA update pages. Added 49 exact platform builds for 93 total; 0 ambiguous publisher conflicts retained separately. No suffix inferred. The native registry CI and Docker deployment ingestion smoke run on the stacked PR. The Compose API now waits for an idempotent, strict publisher-only seed after migration, ensuring the reviewed catalog is loaded on deployment. Daily publisher retrieval remains staged and needs review before catalog publication; this is not a live production deployment. Existing AppFactory contract consulted: no qualified FastAPI/PostgreSQL VPS deployment route identified. Do not invent host credentials or deploy to a new paid provider.

## Publisher aliases and older build headers (2026-12-15.6)

Added 16 exact platform builds directly sourced to eight EA article URLs (2023–2024). The September 5 2023 PC and Mac patch prefixes differ; retain both verbatim. Collector now accepts explicit dotted dates, optional Version labels and a bounded zero-padded URL fallback on missing/unparseable pages. Earlier run 49580997997 verified PostgreSQL with 93 publisher builds, zero conflicts on reimport and persistence after API restart. New revision requires its own CI.

## Backfill evidence and offline identification (2026-12-15.7)

Verified artifact from run 49580997997, artifact 16901725339, ZIP SHA-256 bb70ea66ade8614af7f212899ec38449e86ee0035fd3d20cc3adffffd77796a0: 24 candidates, 40 matches, 0 conflicts, 186 errors (159 missing URLs, 20 missing explicit build headers, 7 missing explicit dates). Added 22 new publisher builds, attached page SHA-256 to matching records and retained 28 additional exact observations from EA forum notes. Total 159. Missing URLs are not proof of missing patches; legacy source discovery is required. Desktop Settings now identifies exact community-observed versions offline with explicit uncertainty and never treats those observations as compatibility reports. Added standalone frontend qualification to stacked PR. Production import remains gated by approved deployment host and reviewed catalog.

## Publisher reconciliation (2026-12-15.8)

Retrieved archive 16899894214, run 49581566419; verified ZIP digest 48fc1d3592a2a45f8dde052c85491dff5d2b242c7bb8bb0dddd79ff0300018dc. Two new 2025-01-28 EA platform builds added, 161 total. The previous revision passed 75 registry tests and Docker persistence with 159 builds (run 49583929143). The frontend fixture revealed a real date conflict for 1.7.65.1020: French archive May 15 2015, English numbered archive May 16. Preserve both, test disputed state and show the disagreement even when an official date also exists. Community data is never compatibility proof.

## Coverage accounting (2026-12-15.9)

Added five explicitly printed EA staff/manager builds from 2019. The August 8 EA forum header repeats the PC build under Mac; both conflicting Mac observations are retained, neither promoted automatically. Source: https://forums.ea.com/discussions/the-sims-4-technical-issues-pc-en/pcmac-august-8th-2019-patch-notes---welcome-to-haute-august/11740318. New GET /v1/game-content/patch-history/coverage reports unique platform/version pairs, numbered archive matches, unmatched and disputed records by platform. The current snapshot has 166 publisher builds and 158/401 numbered builds matching by exact platform/version. A matching build is descriptive evidence, not proof of compatibility; date disputes are counted separately.

## Repeated publication headings (2026-12-15.10)

Run 49585127929: eight gates green, 76 registry tests, 77 frontend tests, 166 publisher builds persisted. Historical artifact 16901254889 (verified ZIP SHA-256 71a4a525f78521d90e91bb43ac4511bd18e7e6b8656c7a6f11624b688e674a6a) reports zero new candidates, 64 matches and 191 errors. Many old article URLs are genuinely absent, including soft 404 pages. Reviewed https://www.ea.com/games/the-sims/the-sims-4/news/update-12-14-2023 directly: both platform builds are printed after a repeated date heading. Added these two records, 168 total. Parser now checks immediate header boundaries, repeated date labels, soft 404 and bounded URL aliases; arbitrary prose and conflicting dated headers are rejected. No claim that all 31 previous parse failures will resolve.

## Source-qualified 2017–2018 batch and gap queue (2026-12-15.11)

Added 12 exact platform builds directly from six EA staff posts; publisher author is preserved with the original URL. The June 19 2018 forum repost by a user without staff attribution was not promoted. Total 180 publisher builds, 172/401 numbered builds matched. Added read-only /v1/game-content/patch-history/gaps?year=2018, returning only unmatched numbered records grouped by patch. Queue count must agree with the coverage endpoint; matching is by exact platform and version, not inferred dates or suffixes. No community report is automatically promoted, no production changes. Native DPI proof still refers to exact beta.11 MSI, not a future release.

## Publisher cross-language evidence (2026-12-15.12)

Added 22 exact platform builds directly checked against publisher articles and EA official patch-note posts from 2022–2026. Preserve asymmetric Mac suffix (June 6 2024: .1230, not .1220) and source URLs. Total 202 official builds, 194/401 numbered builds matched. Explicit two-digit update years are now handled in the 2000s with a 2014 lower bound and regression tests; no publication-date inference for pages without an explicit header. Run 49593304989 verified 180-build persistence and 79 registry / 77 frontend tests before this revision. Native DPI already passed for beta.11. Production not deployed.

## Indexed publisher archive paths (2026-12-15.13)

Added 20 exact platform builds from ten indexed EA-authored news articles for 2021–2022, with explicit version/date headers, original URLs and retrieval status. Several EA Motive mirror URLs returned soft 404 when fetched directly in this session; the indexed publisher text was still retrievable, so these rows are not labeled live-reproduced and no HTML digest is invented. The collector accepts only explicitly reviewed historical aliases, never arbitrary other EA game news, and supports French explicit date headers with day/month ordering. Total 222 publisher records and 214/401 numbered builds matched. Run 49594002093 qualified the previous 202 records, 80 registry and 77 frontend tests; PR #142 run 49594231726 restored all 202 rows in isolated PostgreSQL. Production host not accessed.

## Live historical report reconciliation (2026-12-15.14)

Run 49594002093 passed all eight jobs. Artifact 16906282897, ZIP SHA-256 ae297fa6c0d4a5cdad4ebfec2fe26801881714a8e6b98a5dff98651c2e9793be, yielded 20 candidates, 112 matches, 4 contradictions and 155 errors. Added 18 new builds with exact collector source URLs and page digests; enriched 2 existing builds with the retrieved evidence. The September 18 2025 PC/Mac date is distinct from the console September 23 date, explicitly documented at https://www.ea.com/games/the-sims/the-sims-4/news/update-9-18-2025. The other two contradictions are retained: https://www.ea.com/games/the-sims/the-sims-4/news/update-08-02-2022 has August 2 in title/publication date and August 4 in update header. No existing release date overwritten. Added a regression test for separated PC/Mac and console headers. Total 240 official records; 231/401 numbered builds match. Full CI pending for this revision.

## Targeted archival research (2026-12-15.15)

Added the two desktop builds explicitly published by EA staff SimGuruRusskii on June 10, 2020: https://forums.ea.com/discussions/the-sims-franchise-discussion-en/june-10th-2020-patch-notes/2410601. Total 242 publisher-catalog builds. The preceding 240-build snapshot passed 82 registry tests, 77 frontend tests, native DPI and Docker persistence in run 49597333310. Introduced gaps mode, selecting only dates with unmatched numbered platform/version pairs in true chronological order and supporting an optional year and bounded page budget. PR research now probes at most 24 dates rather than rescanning up to 240 on every data edit; the strict live sample remains mandatory, as do all regression, registry, frontend and native tests. Full historical mode remains available via manual dispatch. A research batch with no evidence reports that explicitly; it is not proof of exhaustive history. No production changes.

## Rotating research plan

Run 49599889064 passed all eight gates, including 83 registry and 77 frontend tests, exact 242-build persistence, and native DPI. The first 24-date gap batch yielded zero new candidates, ten matches and nineteen errors. Rotating batches now traverse the current gap plan instead of repeatedly selecting the same dates; the report records the requested URLs, batch count and next index. Manual dispatch accepts year and batch inputs; PR runs use their workflow run number. Rotation covers every slice for an unchanged plan, but no guarantee is claimed when the catalog changes. No change to publisher evidence classification, no new versions fabricated, and no production deployment.

## Verified multilingual 2020 notes

Four exact PC/Mac records confirmed directly from EA Community Manager posts: EA_Groguet, September 3 2020, and EA_Cath, November 10 2020. Preserve the explicit body date of the latter rather than its inherited thread title. No unverified versions added. Total 246 publisher-catalog builds. Sources are recorded per row; no invented HTML hash.

## Publisher archive and reproducible review (2026-12-15.17)

Run 49602670769 passed all eight gates, including 84 registry tests, 246-build persistence and native DPI. Run 49602763961 restored the same 246 exact patch rows. Added six exact desktop builds from three EA pages independently opened: https://www.ea.com/games/battlefield/news/update-notes-june-4-2020, https://www.ea.com/news/update-notes-nov-17-2020, https://www.ea.com/games/battlefield/news/update-notes-dec-14-2020. The historic pages are available in indexed publisher content; exact reviewed subtitle strings are accepted only on their own URLs. No unverified versions promoted, no HTML hashes fabricated. Total 252 publisher-catalog builds; 243/401 numbered builds match. The new `python -m app.sources.review_patch_candidates` prepares an exclusive new JSON output from an exact SHA-256 report, explicit reviewer-selected platform/build keys and numeric workflow/artifact references. Stale reports, conflicts, duplicates, unknown URLs, malformed digests and missing selections are rejected. This is a staged review tool, not automatic publication, and it does not independently authenticate a report's claimed page hash. The reviewer must inspect original sources and commit the output through ordinary PR review; no production writes. Latest revision CI pending.

## Multilingual source recovery and console-first header (2026-12-15.18)

The preceding 252-build snapshot passed 86 registry tests, exact persistence (49604676775) and isolated restoration (49604854443). The rotated 24-page research batch produced no candidates and 24 errors. Manually confirmed 14 builds from seven directly observed publisher/EA team notes in Portuguese, Spanish, French and English. Exact source URLs and EA staff authors where shown are retained on each row. EA pages for March 14 and July 18 2023 print the console build before the desktop build; allow only a strictly numeric console header in that position, with a negative arbitrary-prose regression test. Total 266 publisher-catalog builds; 257/401 numbered builds match. The Russian community repost and other unsigned posts were not promoted. No production changes.

## Recovered publisher notes (2026-12-15.19)

Six exact desktop builds from three directly reviewed EA articles: https://www.ea.com/games/the-sims/the-sims-4/news/update-05-27-2022, https://www.ea.com/games/the-sims/the-sims-4/news/update-7-26-2022, https://www.ea.com/games/the-sims/the-sims-4/news/update-08-30-2022. The August 30 article title explicitly identifies the update date; its erroneous April 26 publication metadata is retained as a rejected observation, not silently discarded. German and French forum reposts by Hero users were not promoted. Total 272 publisher builds; 263/401 numbered builds match. The previous history CI 49621237787 passed eight gates. New revision requires its own CI. No production writes.
