import { invoke } from "@tauri-apps/api/core";
import type { LibraryRegistryState } from "./LibraryStateNotice";
import {
  findLibraryItem,
  libraryFixture,
  type LibraryItem
} from "./library.fixture";

export type LibrarySnapshot = {
  hasInstallation: boolean;
  gameVersion: string | null;
  modsRoot: string | null;
  indexedCount: number;
  items: LibraryItem[];
  registryState?: LibraryRegistryState;
};

export type LibraryGateway = {
  load: () => Promise<LibrarySnapshot>;
};

export type LocalLibraryItem = {
  id: number;
  relativePath: string;
  fileKind: string;
  enabled: boolean;
  parseStatus: string;
  sizeBytes: number | null;
  embeddedVersion: string | null;
  creatorHint: string | null;
  identityStatus?: string;
  sha256?: string | null;
  sourceUrl?: string | null;
  identity?: { artifact_id: string; mod_id: string; release_id: string; deterministic: boolean; confidence: string; mod_name?: string | null; creator_name?: string | null; release_version?: string | null } | null;
};

export type LocalLibrarySnapshot = {
  hasInstallation: boolean;
  installationId?: number | null;
  gameVersion: string | null;
  modsRoot: string | null;
  indexedCount: number;
  items: LocalLibraryItem[];
  registryState?: LibraryRegistryState;
};

function isVisualHarness() {
  const params = new URLSearchParams(window.location.search);
  const visual = params.get("visual");
  return visual === "library" || visual === "detail";
}

function visualSnapshot(): LibrarySnapshot {
  const items = libraryFixture.map((item) => ({
    ...item,
    gameVersion: "1.128.90",
    libraryCount: 324,
    modsRoot: "C:/Users/Player/Documents/Electronic Arts/The Sims 4/Mods"
  }));

  return {
    hasInstallation: true,
    gameVersion: "1.128.90",
    modsRoot: "C:/Users/Player/Documents/Electronic Arts/The Sims 4/Mods",
    indexedCount: 324,
    items
  };
}

function basename(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

function fileCategory(kind: string) {
  return kind === "ts4script" ? "Script mod" : "Package / CC";
}

function fileKind(kind: string): LibraryItem["kind"] {
  return kind === "ts4script" ? "Script mod" : "Package only";
}

function toLibraryItem(
  item: LocalLibraryItem,
  snapshot: Pick<LocalLibrarySnapshot, "gameVersion" | "modsRoot" | "indexedCount">
): LibraryItem {
  const filename = basename(item.relativePath);
  const parseNeedsReview = item.parseStatus === "malformed" || item.parseStatus === "error";

  return {
    id: "local-" + item.id,
    canonicalName: filename,
    filenameAliases: [item.relativePath, filename],
    creator: item.creatorHint?.trim() || "Unknown creator",
    category: fileCategory(item.fileKind),
    installedVersion: item.embeddedVersion,
    latestVersion: null,
    status: "Unknown",
    tone: parseNeedsReview ? "warning" : "muted",
    source: "Local only",
    kind: fileKind(item.fileKind),
    identified: false,
    confidence: "unresolved",
    enabled: item.enabled,
    dependencyCount: 0,
    whatItDoes:
      "This is a real file from the scanned Mods folder. Sims Mod Health has not resolved a canonical mod identity for it yet.",
    dependencies: [],
    localFiles: [item.relativePath],
    evidence: [
      {
        type: "fact",
        title: "Scanned local file",
        detail:
          "The desktop scanner indexed this file from your selected Mods folder. Parse state: " +
          item.parseStatus +
          "."
      }
    ],
    relatedMods: [],
    gameVersion: snapshot.gameVersion,
    libraryCount: snapshot.indexedCount,
    modsRoot: snapshot.modsRoot
  };
}

// Group exact selected artifact identities with the same release and
// enabled state. Mixed releases remain visible separately; inferred candidates
// never authorize grouping or filesystem mutation.
export function groupLibraryItems(snapshot: LocalLibrarySnapshot): LibraryItem[] {
  const groups = new Map<string, LibraryItem>();
  for (const file of snapshot.items) {
    const item = toLibraryItem(file, snapshot);
    if (snapshot.installationId != null) item.sourceBindingFiles = [];
    if (snapshot.installationId != null && file.sha256 && /^[a-f0-9]{64}$/.test(file.sha256)) {
      item.sourceBindingFiles = [{
        installationId: snapshot.installationId,
        fileId: file.id,
        relativePath: file.relativePath,
        sha256: file.sha256,
        sourceUrl: file.sourceUrl ?? null
      }];
    }
    const match = file.identity;
    if (match && file.identityStatus === "exact" && match.deterministic && match.confidence === "exact" && match.mod_id && match.release_id) {
      const key = "registry-" + match.mod_id + "-" + match.release_id + "-" + file.enabled;
      const previous = groups.get(key);
      if (previous) {
        previous.localFiles.push(file.relativePath);
        previous.sourceBindingFiles = [...(previous.sourceBindingFiles ?? []), ...(item.sourceBindingFiles ?? [])];
        previous.filenameAliases.push(...item.filenameAliases);
        if (file.fileKind === "ts4script") previous.kind = "Script mod";
        if (item.tone === "warning") previous.tone = "warning";
        continue;
      }
      item.id = key;
      item.canonicalName = match.mod_name || item.canonicalName;
      item.creator = match.creator_name || item.creator;
      item.installedVersion = match.release_version ?? null;
      item.identified = true;
      item.confidence = "exact";
      item.whatItDoes = "Installed files match a registry release. Compatibility and complete file ownership are not yet established.";
      item.evidence = [{ type: "fact", title: "Exact artifact identity", detail: "The registry matched the installed file fingerprint to a canonical release." }];
      groups.set(key, item);
    } else {
      if (match && file.identityStatus === "probable") {
        item.evidence.push({ type: "inference", title: "Likely canonical identity", detail: match.mod_name || match.mod_id });
      }
      if (file.identityStatus === "ambiguous") {
        item.evidence.push({ type: "inference", title: "Ambiguous", detail: "Multiple registry candidates remain plausible." });
      }
      groups.set(item.id, item);
    }
  }
  return [...groups.values()];
}

export const libraryGateway: LibraryGateway = {
  async load() {
    if (isVisualHarness()) {
      return visualSnapshot();
    }

    const snapshot = await invoke<LocalLibrarySnapshot>("get_library_snapshot");
    return {
      hasInstallation: snapshot.hasInstallation,
      gameVersion: snapshot.gameVersion,
      modsRoot: snapshot.modsRoot,
      indexedCount: snapshot.indexedCount,
      registryState: snapshot.registryState,
      items: groupLibraryItems(snapshot)
    };
  }
};

export const libraryVisualGateway: LibraryGateway = {
  async load() {
    return visualSnapshot();
  }
};

export { findLibraryItem };
