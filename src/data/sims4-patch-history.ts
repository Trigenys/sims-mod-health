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

export type PatchHistoryMatch = { status: "official" | "community_reported" | "disputed"; dates: string[]; sourceUrls: string[] };

// A historical identification is descriptive evidence only. Never use it to
// assert mod compatibility, installation integrity or safe update eligibility.
export function lookupHistoricalBuild(version: string | null | undefined, platform: "windows" | "mac"): PatchHistoryMatch | null {
  const normalized = version?.trim();
  if (!normalized || !/^\d+\.\d+\.\d+\.\d+$/.test(normalized)) return null;
  const official = history.official_builds.filter(row => row.platform === platform && row.version === normalized);
  const community = [...history.community_builds, ...history.numbered_builds].filter(row => row.platform === platform && row.version === normalized);
  const disputes = history.publisher_disputes.flatMap(({ previous, observed }) => [previous, observed]).filter(row => row.platform === platform && row.version === normalized);
  const matches = [...official, ...community, ...disputes];
  if (matches.length === 0) return null;
  const dates = [...new Set(matches.map(row => row.released_on))].sort();
  const sourceUrls = [...new Set(matches.map(row => row.source_url))];
  const publisherConflict = history.official_builds.some(row => row.platform === platform && dates.includes(row.released_on) && row.version !== normalized);
  const recordedPublisherDispute = disputes.length > 0;
  return { status: dates.length > 1 || publisherConflict || recordedPublisherDispute ? "disputed" : official.length ? "official" : "community_reported", dates, sourceUrls };
}
