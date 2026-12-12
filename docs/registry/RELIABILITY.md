# Registry reliability (#124)

/health is liveness; /ready queries the database and core catalog tables;
/catalog/status provides observed counts and latest retrieval timestamps.
A populated catalog is not complete coverage, and retrieval time is not proof
of current-patch compatibility. Database errors return 503 without details.

All desktop registry consumers use one endpoint configuration: explicit
SIMS_MOD_HEALTH_REGISTRY_URL override, then SQLite preference registry.base_url,
otherwise offline. The Settings > Scan Behavior panel can save or clear the
preference and test the saved endpoint. HTTPS is required except explicitly
configured HTTP loopback development endpoints. Redirects and embedded
credentials/query strings/fragments are rejected. Only use a trusted registry;
the app transmits fingerprint and filename probes. No automatic production
endpoint is assumed. The local library survives failed checks; /ready is
required for the new library client, so deploy the updated registry before
using this feature. Old registry versions without /ready will be reported
unavailable for enrichment.

No production URL, uptime, ingestion schedule, source permission or catalog
coverage has been established by this PR. No new hosting is created.
Catalog status is an on-demand query, not scheduled monitoring. Offline
source associations and ownership metadata remain local; no stale remote
compatibility result is treated as verified. Future work: bounded catalog
metrics at scale, source-specific refresh/rights, partial batch retention,
local-first rendering, and full library health/version integration.
