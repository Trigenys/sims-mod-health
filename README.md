<!-- appfactory:hero:start -->
<div align="center">

# Sims Mod Health

### Understand your Mods folder before changing it.

**An offline-first Windows companion for The Sims 4 mods and custom content, focused on safe diagnostics and evidence-aware compatibility checks.**

[![Stage: beta](https://img.shields.io/badge/Stage-beta-0969da)](#current-boundaries)
[![Engineering: Local first](https://img.shields.io/badge/Engineering-Local%20first-263238)](#current-boundaries)

[**Purpose**](#what-it-does) · [**Status**](#current-boundaries) · [**Scan**](#mod-scanning-journey) · [**Architecture**](#target-architecture) · [**Security**](#security-and-privacy) · [**Status**](#product-status) · [**Run**](#development)

</div>

---
<!-- appfactory:hero:end -->

## What it does

The desktop utility inspects local Mods data without executing scripts and produces a diagnostic view of known, unknown and potential compatibility concerns.

## Current boundaries

**beta.** Unknown metadata is not confirmed breakage. Neither scanning nor registry signals can guarantee compatibility across every patch; raw mods and save files stay local unless a separately authorized workflow says otherwise.

**Implementation evidence:** [DBPF inspection](docs/dbpf/READ_ONLY_PARSER.md) · [Script archive security](docs/ts4script/SAFE_INSPECTOR.md) · [Release validation](docs/releases/WINDOWS_BETA_VALIDATION.md).

## Mod scanning journey

```text
Local Mods folder → bounded package/archive inspection
→ artifact fingerprints → local inventory → evidence-aware report
```

The application must **not execute** `.ts4script` payloads. Scans should preserve `Unknown` states and explicitly identify possible conflicts as uncertain. [Safe package parser](docs/dbpf/READ_ONLY_PARSER.md) · [Archive safety](docs/ts4script/SAFE_INSPECTOR.md).



> Offline-first health manager for The Sims 4 mods and custom content.

Sims Mod Health is a Windows desktop application that inventories a local Mods folder, identifies installed mods and CC, explains what they do, checks known versions and compatibility, detects duplicates and likely conflicts, surfaces dependencies, and recommends compatible alternatives or related mods.

The product is designed around one boundary: **local files stay local**. Raw `.package` and `.ts4script` files are parsed on-device; the cloud registry receives only the minimum metadata needed for identification and health resolution.

## Product status

**Stage:** Windows Beta 1 candidate  
**AppFactory preset:** `desktop / windows / tauri-react`  
**Repository:** private by default  
**Project automation:** zero-PAT GitHub Actions OIDC broker

## Product principles

- **Offline-first:** scanning and local inventory work without an account.
- **Evidence before confidence:** `Unknown` is never silently converted to `Broken`.
- **Safe inspection:** script mods are inspected, never executed.
- **Explain, do not alarm:** conflicts are described as potential unless evidence proves incompatibility.
- **Recoverable changes:** any future update or disable action must support backup and rollback.
- **Source-respectful:** use official APIs, creator manifests and explicitly permitted sources; no prohibited scraping.

## Target architecture

```mermaid
flowchart LR
    M[The Sims 4 Mods folder] --> D[Desktop App]
    D --> S[Scanner]
    S --> P[DBPF / TS4Script inspectors]
    P --> F[Fingerprint engine]
    F --> L[(Local SQLite)]
    F --> R[Registry API]
    R --> PG[(PostgreSQL)]
    R --> C[CurseForge adapter]
    R --> G[GitHub Releases adapter]
    R --> CM[Creator manifests]
    R --> H[Compatibility engine]
    H --> D
    R --> REC[Recommendation engine]
    REC --> D
```

The desktop app owns local files and diagnostics. The cloud owns the shared mod registry, source adapters, compatibility state and recommendations. See [Architecture](docs/ARCHITECTURE.md).

## Target UX

The application should feel like a **calm diagnostic utility**, not a game launcher: dense enough for power users, readable enough for someone who only remembers that `Random_Final_v2.package` “did something with relationships”.

Primary surfaces:

- Overview
- Library
- Updates
- Conflicts
- Diagnostics
- Discover
- Backups
- Settings

The detailed visual contract lives in [Design Target](docs/design/TARGET_UI.md).

## Delivery model

Planning is maintained as a PERT network with explicit dependencies and three-point estimates. The current reference path is documented in [PERT](docs/planning/PERT.md).

Work is not considered done because code exists. Each issue must satisfy the repository-wide [Proof of Done](docs/governance/PROOF_OF_DONE.md) and provide verifiable evidence in its PR.

## Security and privacy

The parser treats every mod file as untrusted input. It must enforce bounded reads, archive limits, path validation and non-execution of script contents. The threat model is maintained in [Threat Model](docs/security/THREAT_MODEL.md).

No raw mod file, save, household, screenshot or personal Sims data is uploaded by default.

## Development

Prerequisites:

- Node.js 24+
- Rust stable
- Windows WebView2 runtime

```bash
npm install
npm run tauri dev
```

Validation:

```bash
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo check --manifest-path src-tauri/Cargo.toml
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Architecture decisions](docs/adr/README.md)
- [Architecture baseline acceptance](docs/architecture/BASELINE_ACCEPTANCE.md)
- [Local SQLite database](docs/storage/LOCAL_DATABASE.md)
- [Windows Sims 4 discovery](docs/game-discovery/WINDOWS_DISCOVERY.md)
- [Read-only DBPF parser](docs/dbpf/READ_ONLY_PARSER.md)
- [Safe TS4Script archive inspector](docs/ts4script/SAFE_INSPECTOR.md)
- [Artifact fingerprints and exact duplicates](docs/fingerprints/ARTIFACT_IDENTITIES.md)
- [Incremental Mods scanner](docs/scanner/INCREMENTAL_SCANNER.md)
- [Design Target](docs/design/TARGET_UI.md)
- [PERT](docs/planning/PERT.md)
- [Proof of Done](docs/governance/PROOF_OF_DONE.md)
- [Threat Model](docs/security/THREAT_MODEL.md)
- [Source Policy](docs/governance/SOURCE_POLICY.md)
- [Windows Beta validation](docs/releases/WINDOWS_BETA_VALIDATION.md)
- [Beta 1 release notes](docs/releases/0.1.0-beta.1.md)

## License

Sims Mod Health is free and open-source software licensed under the **GNU General Public License v3.0 only (`GPL-3.0-only`)**. See [LICENSE](LICENSE) for the full license text and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party attributions.

All components in this repository are published exclusively under `GPL-3.0-only` without proprietary code or commercial dual-licensing.

## Disclaimer

Sims Mod Health is an unofficial community tool. It is not affiliated with or endorsed by Electronic Arts, Maxis, CurseForge or any mod creator. Product names and trademarks belong to their respective owners.
