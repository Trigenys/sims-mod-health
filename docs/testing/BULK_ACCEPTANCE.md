# Windows synthetic bulk acceptance gate

Separate Windows CI job runs the 100-mod acceptance test while native
unit tests, frontend and registry jobs run independently. Uses temp-only
generated DBPF/TS4Script files and ZIPs, not EA or creator assets. Full
scan, explicit ownership via production native save, staged inbox fixtures,
persistent queue with bounded workers, unique suggestions, parallel plans,
100 serial transactional commits, incremental scan, ownership revision/hash
verification and unchanged unrelated file/config bytes. Each mod has one
replace, one add, one remove. Reports timings per stage, not a performance
SLO. The local fixture seeds committed inbox markers rather than downloading
from real providers. Scripts are synthetic ZIP members, not executable
Python payloads. Test uses actual Windows game-process observation and must
fail if Sims is detected. No live library touched.

Required acceptance still includes actual source downloads and authorization,
a copied user's real library, game launch with a copied save, upgrade from
previous beta, larger real-volume workloads, disk/power-failure qualification,
and exact candidate MSI. Do not equate synthetic gate with real-game proof.

## Baseline evidence

Desktop baseline `7575dea9bc4d6f0b2b046564ddb074dbbc78a73b`:
[Impact CI #113](https://github.com/Trigenys/sims-mod-health/actions/runs/49039900095)
passed all 12 applicable jobs; 168 Rust tests passed (4 ignored), 61
frontend tests passed, and 65 registry tests passed. The MSI smoke
and all three scanner benchmarks passed. This evidence does not
include the new 100-mod or container-startup gates. PR #137 is
retargeted to main to qualify these gates together; do not merge
prior stacked PRs independently.

## Executed evidence — 2026-12-13

Candidate `221651b871988ba29002b360f35274631a2288ac`:
[Windows 100-mod job](https://github.com/Trigenys/sims-mod-health/actions/runs/49052004340/job/150883068669)
passed. All 100 mods, 300 mutations and 101 preserved files verified.
Recorded milliseconds: scan/manifest 1538, prepare 5416, review 1094,
install 255899, rescan 183, total 264131. Installation dominates this
small synthetic corpus; no network or real-library throughput claim.
[Registry deployment smoke](https://github.com/Trigenys/sims-mod-health/actions/runs/49052004340/job/150883068632)
passed Compose build, migration, HTTP readiness, empty catalog assertions,
operator CLI help and disposable teardown. Registry 67 tests and frontend
61 tests passed. Impact CI 14/15 jobs passed; only Rustfmt failed on the
new acceptance fixture, so the ordinary native suite did not run on this
head. Requalification required after formatting corrections.
