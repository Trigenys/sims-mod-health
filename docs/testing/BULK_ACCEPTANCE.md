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
