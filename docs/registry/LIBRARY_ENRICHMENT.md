# Library health enrichment — DEV-01.6

The native library resolves canonical identities, then evaluates exact distinct
release IDs in existing 100-item batches against the detected installed game
patch. Responses scoped to another patch/platform are rejected. Only one
assessment matching both mod and release ID can attach to an exact identity;
duplicate responses and probable/ambiguous matches do not establish health.
A failed health lookup retains local inventory and resolved identities.

The desktop reads the additive recommendation contract from PR #125.
Latest published version and confirmed compatible recommendation are separate.
An incompatible installed release stays incompatible even with a replacement.
An unknown or disputed compatibility assessment is not proof of breakage.
Mixed releases with health data are flagged for review. Unchecked dependencies
are not displayed as absent. The detail review action is informational only;
no download/install or ownership authorization is provided.

This branch is stacked on PR #129 and additionally requires PR #125 on the
server. Until #125 is deployed, the recommendation and latest fields remain
unknown, never inferred from legacy target fields. Target game patch selection,
source permissions, release channel eligibility, dependency graph enrichment,
ownership editor and actual installer remain open. No live catalog or Windows
validation. PRs #125 and #126 Registry CI passed, but impact CI failed on Rust
dependency audit; #126 also failed rustfmt. Stacked PRs need integrated CI
before any merge or release. No production deployment.
