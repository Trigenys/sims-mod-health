import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const APPFACTORY_RELEASE_SHA = "2856fc410ecd4b50b7ec5a58ac32d692dcd47170";

const [releaseWorkflow, validationWorkflow, configText, manifestText] =
  await Promise.all([
    readFile(".github/workflows/release.yml", "utf8"),
    readFile(".github/workflows/beta-windows.yml", "utf8"),
    readFile("release-please-config.json", "utf8"),
    readFile(".release-please-manifest.json", "utf8"),
  ]);

const config = JSON.parse(configText);
const manifest = JSON.parse(manifestText);
const root = config.packages?.["."];

const manifestVersion = String(manifest["."] ?? "");
const betaMatch = manifestVersion.match(
  /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)-beta\.(?<counter>\d+)$/
);

assert.ok(
  betaMatch?.groups,
  "Release manifest must remain on the numeric beta prerelease channel."
);

const betaCounter = Number(betaMatch.groups.counter);
assert.ok(
  Number.isSafeInteger(betaCounter) && betaCounter >= 1 && betaCounter <= 65534,
  "Release manifest beta counter must stay between 1 and 65534 for MSI packaging."
);

assert.equal(root?.["release-type"], "simple");
assert.equal(root?.versioning, "prerelease");
assert.equal(root?.prerelease, true);
assert.equal(root?.["prerelease-type"], "beta");

assert.ok(
  releaseWorkflow.includes(
    `EagleFox31/appfactory-project-automation/.github/workflows/release-tauri-desktop.yml@${APPFACTORY_RELEASE_SHA}`
  ),
  "Consumer release workflow must pin AppFactory to the reviewed immutable SHA."
);
assert.ok(releaseWorkflow.includes("product-name: Sims-Mod-Health"));
assert.ok(releaseWorkflow.includes("release-config-file: release-please-config.json"));
assert.ok(
  releaseWorkflow.includes(
    "release-manifest-file: .release-please-manifest.json"
  )
);
assert.ok(!releaseWorkflow.includes("@v1"), "Release execution must not use a mutable major alias.");

assert.ok(
  !validationWorkflow.includes("BETA_TAG:"),
  "PR installer validation must not own a hard-coded release tag."
);
assert.ok(
  !validationWorkflow.includes("publish-first-beta"),
  "PR installer validation must not publish GitHub Releases."
);
assert.ok(
  !validationWorkflow.includes("gh release create"),
  "PR installer validation must stay release-neutral."
);

assert.ok(validationWorkflow.includes('$msiVersion = "0.1.$next"'));
assert.ok(validationWorkflow.includes('$version = "0.1.0-beta.$next"'));
assert.ok(validationWorkflow.includes('Sims-Mod-Health-v$version-windows-x64.msi'));
assert.ok(validationWorkflow.includes('-ExpectedMsiVersion'));
const upgradeScript = await readFile("scripts/release/validate-beta-upgrade.ps1", "utf8");
assert.ok(!upgradeScript.includes("Invoke-Installer '/x' $old"));
assert.ok(upgradeScript.includes("BETA6_DIRECT_UPGRADE_OK"));
assert.ok(upgradeScript.includes("BETA10_DIRECT_UPGRADE_OK"));
assert.ok(upgradeScript.includes("75444f239e3f0dd95c59ad940d59d18018b11918cf6fa6a826d8070d80ddeafc"));
assert.ok(validationWorkflow.includes("run-id: 49548163443"));
assert.ok(validationWorkflow.includes("Sims-Mod-Health-v0.1.0-beta.10-windows-x64.msi"));
assert.ok(validationWorkflow.includes("$next = 11"));
assert.ok(validationWorkflow.includes("-PreviousMsi $previous"));
assert.ok(upgradeScript.includes("UpgradeCode"));
assert.ok(upgradeScript.includes("PSChildName"));

console.log("Release automation contract is valid.");
