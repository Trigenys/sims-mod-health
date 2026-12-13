# Release blockers evidence — 2026-12-13

Exact head 7a30b8f9b009cb5b8a3381a9e615733ec513e1ed:
Windows installer job 151014549740 passed actual published beta.6 MSI
startup, populated v9 SQLite, uninstall/reinstall without deleting app
data, candidate startup and v14 migration, verified pre-upgrade backup
and unchanged fixture file. Log: BETA6_MIGRATION_OK schema=9->14
backup=verified data=preserved. This qualifies the documented
uninstall/reinstall path, not direct MSI upgrade or a user's actual data.

Windows Get-AuthenticodeSignature reported NotSigned. The unsigned
candidate is not eligible for signed production delivery. Shared signing
blocker: Trigenys/appfactory#306. Production registry deployment and
catalog population blocker: Trigenys/appfactory#305; both open.

100-mod acceptance passed again (171897 ms, 300 mutations, 101 preserved).
Registry CI succeeded; impact CI 14/15, only formatting failed.
Applied reported formatting corrections; exact-head requalification
required. Do not release stable until trusted signing, deployment and
catalog coverage evidence, plus real-library acceptance. No production
deployment or paid certificate purchase authorized or performed.
