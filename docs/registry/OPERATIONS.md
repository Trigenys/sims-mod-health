# Registry operational candidate

Run from services/registry-api on a Docker Compose v2 host. Generate a unique
random hexadecimal database password and set it in a private .env file based
on .env.example (permissions 0600 on Linux). Never commit provider keys.

    docker compose up -d --build --wait
    curl -fsS http://127.0.0.1:8000/ready
    curl -fsS http://127.0.0.1:8000/catalog/status

Only the API loopback port is published. PostgreSQL has a persistent volume,
no host port. Migration is a separate one-shot service; API waits for successful
migration. Application image runs non-root; provider tokens are passed only
to the explicit operator service. Do not publish this directly to the internet.
For a remote deployment use an existing authenticated or rate-limited HTTPS
reverse proxy and firewall; select a host and validate its capacity first.
No new VPS, account or external resources are provisioned by this change.

## Ingestion

Operator supplies an explicitly reviewed public creator repository name or
official CurseForge project ID. The CLI accepts repeatable --github and
--curseforge options (up to 100 unique sources). No source identifiers are
guessed or scraped. Set provider credentials in a private operator environment
where applicable, then run e.g.:

    docker compose run --rm sync python -m app.sync_catalog --github OWNER/REPO

    docker compose run --rm sync python -m app.sync_catalog --curseforge PROJECT_ID

The CurseForge example requires a valid official API key. The commands ingest
metadata only, not mod binaries; official download authorization remains a
separate problem. Provider requests reuse existing retry handling. The CLI
reports each source result and a nonzero exit if any failed. It stops that
provider's remaining batch after a reported retry window. Ingestion is serial
to avoid source identity write conflicts; desktop download workers are unchanged.
Review actual catalog counts and compatibility evidence; readiness alone is
not proof that any of the user's mods are covered. No periodic sync is installed.

## Backup and update

Before upgrading, create a protected database dump with the existing Postgres
tools (pg_dump), verify it by restoring to a separate disposable instance,
then run the new migration and readiness checks. Never remove the production
volume with docker compose down -v. This package is not a tested production
backup/restore solution; exact host, TLS, rate limits, credentials, data
retention, resource caps and operational ownership remain to be configured.

CI must verify container startup, migrations and HTTP readiness; no provider
requests or real data are necessary in the smoke job. No deployment or
production catalog population is claimed.

## Game version history seed

After migration, Compose runs the reviewed bundled publisher-only history import in a separate one-shot `patch-seed` service. API startup waits for it. `docker compose run --rm patch-seed` is idempotent and fails on conflicting publisher records without overwriting existing data. The historical collection workflow publishes staging evidence; it does not install a game update or mark any mod compatible. Deployment requires the approved production host, HTTPS proxy and credentials in the existing secret store. Do not expose PostgreSQL or invent a new deployment provider.

## Host-local backup and restore qualification

Run `bash scripts/backup-registry.sh /absolute/private/backup-directory` from the registry package as the authorized Compose operator. Create the directory with mode 0700 first. The script checks ownership, runs PostgreSQL's native custom-format dump and validates its archive list, then publishes without overwriting an existing file and records SHA-256. It does not read or print secrets, alter live records, change access or delete older backups. Backups contain registry data: keep them private and apply the existing host's backup policy. The separate Registry backup and recovery workflow restores a synthetic registry into a fresh isolated PostgreSQL container and compares exact version/platform/date rows. AppFactory's host-local backup operator is a read-only inspector for preapproved systemd units, not an authorized VPS deployment mechanism; do not extend its authority. Production restore, external backup retention, actual server resource capacity and HTTPS proxy still require operator approval and host evidence. Never run the CI cleanup or restore against a production database.

## Initial deployment preflight (local only)

Before first installation run `python3 scripts/preflight-registry.py --min-memory-mib <approved-budget> --min-disk-mib <approved-budget>` on the intended host, with its dedicated private .env. It verifies local Docker, Compose v2, project scope, loopback-only API, no published database port, free memory and Docker disk budget, and refuses an occupied port. It is intentionally not an upgrade or deployment command. It never writes secrets, alters a service or provisions a host. A successful preflight is not TLS/proxy or production acceptance. The reusable Insight VPS workflow in EagleFox31/Trigenys-Insight/.github/workflows/deploy-insight-vps.yml uses an Insight-specific forced-command deployment account and environment; its credentials and release protocol are not authorized for this registry. Reuse its exact-revision, host-key and dedicated-account design only after a registry-specific deployment contract is approved and installed. Existing backup/restore proof: PR #142 run 49594231726, 202 exact patch records restored and compared. The new CI exercises local preflight with valid and invalid private environment, impossible resource budget and occupied port before preserving the existing restore proof.

Compose compatibility: preflight accepts the two officially supported CLI families (v2 and v5), reports the observed major and still checks the resolved Compose contract. See https://docs.docker.com/compose/intro/history/. The previous CI failed at the hard-coded v2 gate; the actual runner version is to be recorded by the next run. No host configuration has changed.

## Consolidated qualification

The 8d424ff operational snapshot passed preflight and restoration of 240 exact patch records in run 49599653261 (Compose 5). It rejected public-readable .env, impossible memory budget and occupied port. This branch now incorporates the latest qualified 242-build history snapshot plus the rotating research plan; the restore proof must run again against the combined tree. No production host was touched. The authorized deployment operator must supply a registry-specific environment and host contract; do not reuse Insight credentials.

The consolidated 246-build snapshot passed isolated restoration in run 49602763961. The branch now incorporates the 252-build snapshot and reproducible reviewed-report staging; CI must verify the combined revision before deployment.

## CI-built registry candidate bundle

The 252-build snapshot passed isolated restoration in run 49604854443. The new combined branch carries 266 publisher-catalog builds. The recovery workflow builds one non-root linux/amd64 image from the exact committed tree, labels it with the Git SHA, saves it as a compressed Docker archive, removes the tag on the disposable runner, reloads it and checks the image ID. It uses the delivered Compose file and imported image to repeat preflight, database migration, seed, backup and isolated restoration. The candidate artifact includes only the image, Compose, operator scripts, example environment, catalog, manifest and checksums; no actual .env, credentials or database dump. This is a staged candidate, not an approved production release. After PR review and authorized host capacity/network preflight, the operator obtains the exact approved artifact, independently verifies its GitHub artifact digest and SHA256SUMS, loads the image with docker load, checks its ID against the manifest and follows the existing initial installation procedure using docker compose up -d --no-build --wait. PostgreSQL still uses the upstream postgres:17-alpine image. Do not use CI cleanup on a live VPS. Actual host architecture, TLS reverse proxy, resource budget and credentials are not qualified here. No SSH or external deployment performed.

## Candidate failure memory (2026-12-15)

Run 49621534782 passed build/reload and failed at the migration container before backup. The private 077 umask used by the packager may strip read/traverse permission from extracted Git archive files subsequently copied into the image. Preserve committed archive modes under the private temporary root, and exercise the unprivileged image user against the migration and catalog files before publishing. The exact underlying exception was not captured by that run; the recovery workflow now emits bounded migration/seed/API logs on startup failure and masks its disposable database password. No production permission relaxation or root runtime is used.
