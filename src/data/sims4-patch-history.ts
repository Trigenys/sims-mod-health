import history from "../../services/registry-api/app/data/game_patch_history.json";

export const patchHistory = history;
export type OfficialGameBuild = (typeof history.official_builds)[number];

export function lookupOfficialBuild(version: string | null | undefined, platform: "windows" | "mac"): OfficialGameBuild | null {
  return history.official_builds.find(build => build.version === version?.trim() && build.platform === platform) ?? null;
}

export function latestCatalogBuild(platform: "windows" | "mac"): OfficialGameBuild | null {
  return history.official_builds.filter(build => build.platform === platform)
    .sort((a, b) => b.released_on.localeCompare(a.released_on))[0] ?? null;
}
