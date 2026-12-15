# Beta.8 personal upgrade gate

The exact delivered beta.7 installer is the MSI from Windows qualification run
49500689825, artifact 16858889289. SHA-256:
`a5400844ad0abf3ffc73103687a0a6a21f5435ebcd5509d8206e5b4c2b47b03b`.

The workflow checks the digest before installation and must prove that MSI
ProductVersion 0.1.8 replaces 0.1.7 with the same UpgradeCode, changed
ProductCode, exactly one installed product, a changed executable, and preserved
schema-14 database rows and fixture Mods bytes. No manual uninstall is allowed
between versions. Both executables must launch on Windows.

The beta.6 baseline remains supported by the test script for schema 9 -> 14.
Beta.7 -> beta.8 has no schema change and does not claim a schema migration backup.

The referenced CI artifact expires 2026-12-22. This is a temporary personal
qualification baseline, not a permanent public release; replace it with an
immutable retained artifact before long-term CI use. No registry deployment,
public release, or signature is implied.
