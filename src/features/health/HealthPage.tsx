import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { Topbar } from "../../components/layout/Topbar";
import { BrandLoader } from "../../components/ui/BrandLoader";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { PaginationBar, type PageSize } from "../../components/ui/PaginationBar";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge, type StatusTone } from "../../components/ui/StatusBadge";
import {
  formatPackDisplayName,
  inferPackCategoryFromCode,
  lookupSims4Pack,
  packCategoryLabelKey
} from "../../data/sims4-packs.catalog";
import { DiagnosticsPage } from "../diagnostics/DiagnosticsPage";
import { GameContentDrawer } from "../game-content/GameContentDrawer";
import {
  gameContentGateway,
  type GameContentGateway
} from "../game-content/gameContent.gateway";
import {
  gameContentBadge,
  gameContentTone,
  localizedGameContentReason,
  isActionableGameContent,
  isUpdateGameContent,
  packHealthSummary,
  gameContentMeasurement
} from "../game-content/gameContent.presenter";
import type {
  GameContentHealthFinding,
  GameContentHealthSnapshot,
  ProviderUpdateCapability,
  ProviderUpdateSession
} from "../game-content/gameContent.types";
import { overviewGateway, type OverviewGateway } from "../overview/overview.gateway";
import type {
  OverviewAttentionItem,
  OverviewSnapshot,
  PotentialConflictGroup
} from "../overview/overview.types";
import {
  localizeAttentionBadge,
  localizeAttentionCreator,
  localizeOverviewDetail
} from "../overview/overview.i18n";
import { useI18n, type Locale } from "../../i18n/i18n";
import { DownloadInboxPanel } from "./DownloadInboxPanel";
import { DuplicateDetailDrawer } from "./DuplicateDetailDrawer";
import type { LocalLibrarySnapshot } from "../library/library.gateway";

export type HealthTab =
  | "all"
  | "updates"
  | "conflicts"
  | "diagnostics"
  | "recovery";

type UpdateScope = "all" | "game" | "mods";

type HealthPageProps = {
  gateway?: OverviewGateway;
  contentGateway?: GameContentGateway;
  initialTab?: HealthTab;
  onOpenLibrary?: (query?: string) => void;
  onOpenSettings?: () => void;
  onOpenDiscover?: () => void;
  onGlobalSearch?: (query: string) => void;
  loadLocalSnapshot?: () => Promise<LocalLibrarySnapshot>;
};

type UnifiedFinding =
  | {
      id: string;
      kind: "mod";
      label: "Mod";
      name: string;
      code?: string;
      creator: string;
      detail: string;
      badge: string;
      tone: StatusTone;
      priority: number;
      mod: OverviewAttentionItem;
    }
  | {
      id: string;
      kind: "game" | "pack";
      label: "Game" | "Pack";
      name: string;
      code?: string;
      creator: string;
      detail: string;
      badge: string;
      tone: StatusTone;
      priority: number;
      content: GameContentHealthFinding;
    }
  | {
      id: string;
      kind: "conflictGroup";
      label: "Possible interaction";
      name: string;
      code?: string;
      creator: string;
      detail: string;
      badge: string;
      tone: StatusTone;
      priority: number;
      conflict: PotentialConflictGroup;
    };

const tabs: { value: HealthTab; label: "Everything to review" | "Updates" | "Conflicts" | "Diagnostics" | "Recovery" }[] = [
  { value: "all", label: "Everything to review" },
  { value: "updates", label: "Updates" },
  { value: "conflicts", label: "Conflicts" },
  { value: "diagnostics", label: "Diagnostics" },
  { value: "recovery", label: "Recovery" }
];

export function HealthPage({
  gateway = overviewGateway,
  contentGateway = gameContentGateway,
  initialTab = "all",
  onOpenLibrary,
  onGlobalSearch,
  loadLocalSnapshot
}: HealthPageProps) {
  const { t, tx, locale } = useI18n();
  const [snapshot, setSnapshot] = useState<OverviewSnapshot | null>(null);
  const [contentHealth, setContentHealth] = useState<GameContentHealthSnapshot | null>(null);
  const [capability, setCapability] = useState<ProviderUpdateCapability | null>(null);
  const [selectedContent, setSelectedContent] = useState<GameContentHealthFinding | null>(null);
  const [selectedConflict, setSelectedConflict] = useState<PotentialConflictGroup | null>(null);
  const [selectedDuplicate, setSelectedDuplicate] = useState<{ name: string; detail: string } | null>(null);
  const [providerSession, setProviderSession] = useState<ProviderUpdateSession | null>(null);
  const [providerBusy, setProviderBusy] = useState(false);
  const [providerError, setProviderError] = useState<string | null>(null);
  const [tab, setTab] = useState<HealthTab>(initialTab);
  const [updateScope, setUpdateScope] = useState<UpdateScope>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"priority" | "name" | "type">("priority");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(25);
  const [expandUnknownPacks, setExpandUnknownPacks] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanFailed, setScanFailed] = useState(false);

  useEffect(() => {
    let active = true;

    Promise.all([
      gateway.load(),
      contentGateway.loadHealth(),
      contentGateway.loadCapability()
    ]).then(([overview, content, providerCapability]) => {
      if (!active) return;
      setSnapshot(overview);
      setContentHealth(content);
      setCapability(providerCapability);

      const visual = new URLSearchParams(window.location.search).get("visual");
      if (visual === "health-pack") {
        setTab("updates");
        setSelectedContent(
          content.packs.find((finding) => isActionableGameContent(finding)) ??
            content.packs[0] ??
            null
        );
      }
    });

    return () => {
      active = false;
    };
  }, [gateway, contentGateway]);

  const allFindings = useMemo(
    () => buildUnifiedFindings(snapshot?.attention ?? [], contentHealth, t, locale),
    [snapshot, contentHealth, t, locale]
  );

  const potentialConflicts = useMemo(
    () =>
      buildPotentialConflictFindings(
        snapshot?.conflictAggregation.potentialConflictGroups ?? [],
        t
      ),
    [snapshot, t]
  );

  const tabFindings = useMemo(
    () => filterFindings(allFindings, tab, updateScope, potentialConflicts),
    [allFindings, tab, updateScope, potentialConflicts]
  );

  // Separate unknown packs when there are 3+ so they don't flood the "all" table
  const { primaryFindings, groupedUnknownPacks } = useMemo(() => {
    if (tab !== "all" || query.trim() !== "") {
      return { primaryFindings: tabFindings, groupedUnknownPacks: [] as UnifiedFinding[] };
    }
    const unknownPacks = tabFindings.filter(
      (row) => row.kind === "pack" && row.content.state === "unknown"
    );
    if (unknownPacks.length < 3) {
      return { primaryFindings: tabFindings, groupedUnknownPacks: [] as UnifiedFinding[] };
    }
    const rest = tabFindings.filter(
      (row) => !(row.kind === "pack" && row.content.state === "unknown")
    );
    return { primaryFindings: rest, groupedUnknownPacks: unknownPacks };
  }, [tabFindings, tab, query]);

  const findings = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase(locale);
    const source = expandUnknownPacks ? [...primaryFindings, ...groupedUnknownPacks] : primaryFindings;
    const rows = source.filter((row) =>
      [row.name, row.code ?? "", row.creator, tx(row.label), tx(row.badge), tx(row.detail)].some(
        (value) => value.toLocaleLowerCase(locale).includes(needle)
      )
    );
    if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name, locale));
    if (sort === "type") {
      rows.sort(
        (a, b) => tx(a.label).localeCompare(tx(b.label), locale) || a.name.localeCompare(b.name, locale)
      );
    }
    return rows;
  }, [primaryFindings, groupedUnknownPacks, expandUnknownPacks, query, sort, locale, tx]);

  const totalPages = Math.max(1, Math.ceil(findings.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const pagedFindings = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return findings.slice(start, start + pageSize);
  }, [findings, safePage, pageSize]);

  if (!snapshot) {
    return <BrandLoader label={t("Loading current health evidence…")} />;
  }

  const packs = packHealthSummary(contentHealth);
  const updateCount = allFindings.filter(isUnifiedUpdate).length;
  const combinedAttention =
    snapshot.attentionCount +
    (gameContentMeasurement(contentHealth, snapshot.gameVersion).attentionCount ?? 0);

  const selectTab = (next: HealthTab) => {
    setTab(next);
    setQuery("");
    setPage(1);
    setSelectedContent(null);
    setSelectedConflict(null);
    setSelectedDuplicate(null);
    setProviderError(null);
  };

  const runScan = async () => {
    setScanning(true);
    setScanFailed(false);
    try {
      await gateway.scanCurrent();
      const [next, content] = await Promise.all([gateway.load(), contentGateway.loadHealth()]);
      setSnapshot(next);
      setContentHealth(content);
      setSelectedContent(null);
      setSelectedConflict(null);
    } catch {
      setScanFailed(true);
    } finally {
      setScanning(false);
    }
  };

  const groupedConflictCount =
    snapshot.healthCounts.conflicts + snapshot.conflictAggregation.potentialConflictGroupCount;
  const potentialConflictFilesCount = snapshot.conflictAggregation.potentialConflictGroups.reduce(
    (sum, group) => sum + group.relativePaths.length,
    0
  );

  const startProviderUpdate = async (finding: GameContentHealthFinding) => {
    setProviderBusy(true);
    setProviderError(null);
    try {
      const session = await contentGateway.startProviderUpdate(finding.kind, finding.targetId);
      setProviderSession(session);
    } catch (error) {
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setProviderBusy(false);
    }
  };

  const verifyProviderUpdate = async () => {
    if (!providerSession) return;
    setProviderBusy(true);
    setProviderError(null);
    try {
      const result = await contentGateway.verifyProviderUpdate(providerSession.id);
      setProviderSession(result.session);
      setContentHealth(result.gameContentHealth);
      setSnapshot(await gateway.load());
      if (selectedContent) {
        const refreshed = [
          result.gameContentHealth.game,
          ...result.gameContentHealth.packs
        ].find(
          (finding) =>
            finding?.kind === selectedContent.kind && finding.targetId === selectedContent.targetId
        );
        setSelectedContent(refreshed ?? selectedContent);
      }
    } catch (error) {
      setProviderError(error instanceof Error ? error.message : String(error));
    } finally {
      setProviderBusy(false);
    }
  };

  const findingsBlock = (
    <div
      className={
        selectedContent || selectedConflict || selectedDuplicate
          ? "health-layout health-layout--drawer"
          : "health-layout"
      }
    >
      <section className="health-findings" aria-label={tx(tabLabel(tab))}>
        <div className="health-section-heading">
          <div>
            <h2>{tx(tabLabel(tab))}</h2>
          </div>
          <span>{t("{{count}} items shown", { count: findings.length })}</span>
        </div>

        <div className="health-table-toolbar">
          <input
            type="search"
            aria-label={t("Search findings")}
            placeholder={t("Search findings")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
          <label>
            {t("Sort by")}{" "}
            <select
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as typeof sort);
                setPage(1);
              }}
            >
              <option value="priority">{t("Priority")}</option>
              <option value="name">{t("Name")}</option>
              <option value="type">{t("Type")}</option>
            </select>
          </label>
        </div>

        {snapshot.attentionCount > snapshot.attention.length && tab === "all" && (
          <p className="health-preview-note">
            {t("This is a preview of local findings. Open Library or Diagnostics for more detail.")}
          </p>
        )}

        {findings.length === 0 ? (
          <Panel className="health-empty">
            <div className="health-empty__icon" aria-hidden="true">
              <LineIcon name="check" />
            </div>
            <div>
              <h3>{query.trim() ? t("No matching findings") : tx(emptyTitle(tab))}</h3>
              {!query.trim() && <p>{tx(emptyCopy(tab, snapshot))}</p>}
            </div>
          </Panel>
        ) : (
          <>
            <div className="health-table-wrap">
              <table className="health-table" aria-label={t("Health findings")}>
                <thead>
                  <tr>
                    <th scope="col">{t("Name")}</th>
                    <th scope="col">{t("Type")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col">{t("Details")}</th>
                    <th scope="col">{t("Action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedFindings.map((finding) => (
                    <FindingRow
                      finding={finding}
                      key={finding.id}
                      onReview={() => {
                        if (finding.kind === "mod" && isDuplicateFinding(finding)) {
                          setSelectedContent(null);
                          setSelectedConflict(null);
                          setSelectedDuplicate({ name: finding.name, detail: finding.detail });
                          return;
                        }
                        if (finding.kind === "mod") {
                          onOpenLibrary?.(finding.name);
                          return;
                        }
                        if (finding.kind === "conflictGroup") {
                          setSelectedContent(null);
                          setSelectedDuplicate(null);
                          setSelectedConflict(finding.conflict);
                          return;
                        }
                        setSelectedConflict(null);
                        setSelectedDuplicate(null);
                        setSelectedContent(finding.content);
                        setProviderError(null);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {findings.length > 25 && (
              <PaginationBar
                totalItems={findings.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            )}
          </>
        )}

        {groupedUnknownPacks.length > 0 && (
          <div className="smh-pack-group-banner">
            <div className="smh-pack-group-banner__header">
              <div>
                <strong>
                  {t("{{count}} installed packs without online compatibility data", {
                    count: groupedUnknownPacks.length
                  })}
                </strong>
                <p>
                  {t("Catalog metadata is descriptive only and does not prove integrity or patch compatibility.")}
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => setExpandUnknownPacks((open) => !open)}
              >
                {expandUnknownPacks
                  ? t("Hide packs")
                  : t("Show all {{count}} packs", { count: groupedUnknownPacks.length })}
              </Button>
            </div>
          </div>
        )}
      </section>

      {selectedContent ? (
        <GameContentDrawer
          finding={selectedContent}
          capability={capability}
          session={providerSession}
          busy={providerBusy}
          error={providerError}
          onClose={() => setSelectedContent(null)}
          onUpdate={() => void startProviderUpdate(selectedContent)}
          onVerify={() => void verifyProviderUpdate()}
        />
      ) : selectedConflict ? (
        <ConflictEvidenceDrawer
          group={selectedConflict}
          onClose={() => setSelectedConflict(null)}
        />
      ) : selectedDuplicate ? (
        <DuplicateDetailDrawer
          fileName={selectedDuplicate.name}
          detailText={selectedDuplicate.detail}
          onClose={() => setSelectedDuplicate(null)}
          onOpenLibrary={onOpenLibrary}
          onQuarantined={() => {
            void Promise.all([gateway.load(), contentGateway.loadHealth()]).then(
              ([next, content]) => {
                setSnapshot(next);
                setContentHealth(content);
              }
            );
          }}
          loadLocalSnapshot={loadLocalSnapshot}
        />
      ) : null}
    </div>
  );

  return (
    <>
      <Topbar
        gameVersion={
          contentHealth?.game?.currentVersion
            ? t("Patch {{version}}", { version: contentHealth.game.currentVersion })
            : snapshot.gameVersion
              ? t("Patch {{version}}", { version: snapshot.gameVersion })
              : t("Game version not detected yet")
        }
        platform={formatPlatform(snapshot.platform)}
        indexedCount={snapshot.indexedCount}
        onScan={runScan}
        scanning={scanning}
        scanDisabled={!snapshot.hasInstallation}
        onSearchSubmit={onGlobalSearch}
      />
      {scanFailed && (
        <p className="smh-notice smh-notice--danger" role="alert">
          {t("Scan stopped before finishing")}
        </p>
      )}

      <section className="health-hero" aria-labelledby="health-title">
        <div>
          <p className="eyebrow">
            <LineIcon name="heart-pulse" />
            {t("GAME & MOD HEALTH")}
          </p>
          <h1 id="health-title">{t("Health")}</h1>
        </div>
        <Button variant="primary" onClick={() => selectTab("updates")}>
          {t("Review updates")}
        </Button>
      </section>

      <section className="health-metrics" aria-label={t("Game, packs and mods summary")}>
        <Metric label={t("Needs attention")} value={combinedAttention} tone="danger" />
        <Metric
          label={t("Updates")}
          value={updateCount || (snapshot.registryState === "ready" ? 0 : t("Not checked"))}
          tone="update"
        />
        <Metric label={t("Conflicts")} value={snapshot.healthCounts.conflicts} tone="warning" />
        <Metric
          label={t("Not identified yet")}
          value={snapshot.installation.unidentified ?? t("Not checked")}
          tone="muted"
        />
        <Metric
          label={t("Healthy packs")}
          value={
            gameContentMeasurement(contentHealth, snapshot.gameVersion).compatibilityReady
              ? packs.current
              : t("Not checked")
          }
          tone="healthy"
        />
      </section>

      <nav className="health-tabs" aria-label={t("Health views")}>
        {tabs.map((item) => {
          const active = tab === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-current={active ? "page" : undefined}
              className={active ? "health-tab health-tab--active" : "health-tab"}
              onClick={() => selectTab(item.value)}
            >
              {t(item.label)}
              {item.value === "updates" && updateCount > 0 && <span>{updateCount}</span>}
              {item.value === "conflicts" && groupedConflictCount > 0 && (
                <span>{groupedConflictCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      {tab === "diagnostics" ? (
        <section className="health-diagnostics" aria-label={t("DIAGNOSTIC EVIDENCE")}>
          <DiagnosticsPage embedded />
        </section>
      ) : tab === "recovery" ? (
        <RecoveryPanel />
      ) : tab === "updates" ? (
        <DownloadInboxPanel updateCount={updateCount}>
          <div className="health-update-toolbar">
            <div className="health-update-scopes" aria-label={t("Update types")}>
              {(
                [
                  ["all", t("All")],
                  ["game", t("Game & packs")],
                  ["mods", t("Mods")]
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={
                    updateScope === value
                      ? "health-update-scope health-update-scope--active"
                      : "health-update-scope"
                  }
                  aria-pressed={updateScope === value}
                  onClick={() => {
                    setUpdateScope(value);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {packs.total > 0 && (
              <div className="healthy-pack-summary" role="status">
                <LineIcon name="check" />
                <strong>{t("{{count}} packs current", { count: packs.current })}</strong>
                {packs.attention > 0 && (
                  <span>{t("{{count}} need review", { count: packs.attention })}</span>
                )}
              </div>
            )}
          </div>
          {findingsBlock}
        </DownloadInboxPanel>
      ) : (
        <>
          {tab === "conflicts" && (
            <div className="smh-conflict-summary" aria-label={t("Conflicts")}>
              <div className="smh-conflict-pill">
                <span>{t("Confirmed conflicts")}</span>
                <strong>{snapshot.healthCounts.conflicts}</strong>
              </div>
              <div className="smh-conflict-pill">
                <span>{t("Exact duplicate groups")}</span>
                <strong>{snapshot.conflictAggregation.exactDuplicateGroupCount}</strong>
              </div>
              <div className="smh-conflict-pill">
                <span>{t("Possible interaction groups")}</span>
                <strong>
                  {t("{{groups}} groups · {{files}} files", {
                    groups: snapshot.conflictAggregation.potentialConflictGroupCount,
                    files: potentialConflictFilesCount
                  })}
                </strong>
              </div>
            </div>
          )}
          {findingsBlock}
        </>
      )}
    </>
  );
}

function FindingRow({ finding, onReview }: { finding: UnifiedFinding; onReview: () => void }) {
  const { t, tx } = useI18n();
  return (
    <tr>
      <th scope="row">
        <strong>
          {finding.name}
          {finding.code && <span className="smh-pack-code">{finding.code}</span>}
        </strong>
        <small>{tx(finding.creator)}</small>
      </th>
      <td>{tx(finding.label)}</td>
      <td>
        <StatusBadge tone={finding.tone}>{tx(finding.badge)}</StatusBadge>
      </td>
      <td className="health-table-detail">{tx(finding.detail)}</td>
      <td>
        <button type="button" className="health-table-action" onClick={onReview}>
          {finding.kind === "mod" && isDuplicateFinding(finding)
            ? t("View copies")
            : finding.kind === "mod"
              ? t("Review in Library")
              : finding.kind === "conflictGroup"
                ? t("Review evidence")
                : t("Review details")}
        </button>
      </td>
    </tr>
  );
}

function buildUnifiedFindings(
  modFindings: OverviewAttentionItem[],
  content: GameContentHealthSnapshot | null,
  t: ReturnType<typeof useI18n>["t"],
  locale: Locale
): UnifiedFinding[] {
  const mods: UnifiedFinding[] = modFindings.map((finding, index) => ({
    id: "mod-" + finding.name + "-" + index,
    kind: "mod",
    label: "Mod",
    name: finding.name,
    creator: localizeAttentionCreator(finding.creator, t),
    detail: localizeOverviewDetail(finding.detail, t),
    badge: localizeAttentionBadge(finding.badge, t),
    tone: finding.tone,
    priority: modPriority(finding),
    mod: finding
  }));

  const gameContent = [content?.game ?? null, ...(content?.packs ?? [])]
    .filter((finding): finding is GameContentHealthFinding => finding !== null)
    .filter(isActionableGameContent)
    .map<UnifiedFinding>((finding) => {
      const isPack = finding.kind === "pack";
      const packMeta = isPack ? lookupSims4Pack(finding.targetId) : null;
      const packCategory = isPack
        ? packMeta?.category ?? inferPackCategoryFromCode(finding.targetId)
        : null;
      const displayName = isPack
        ? formatPackDisplayName(finding.targetId, locale)
        : "The Sims 4";
      const subtitle = finding.disputed
        ? t("Compatibility sources disagree")
        : isPack && packMeta
          ? t(packCategoryLabelKey(packCategory)) + " · " + packMeta.releaseYear
          : t("Game and pack check");

      return {
        id: finding.kind + "-" + finding.targetId,
        kind: finding.kind,
        label: finding.kind === "game" ? "Game" : "Pack",
        name: displayName,
        code: isPack && packMeta ? finding.targetId : undefined,
        creator: subtitle,
        detail: localizedGameContentReason(finding, t),
        badge: gameContentBadge(finding.state),
        tone: gameContentTone(finding.state),
        priority: contentPriority(finding),
        content: finding
      };
    });

  return [...gameContent, ...mods].sort(
    (left, right) => right.priority - left.priority || left.name.localeCompare(right.name)
  );
}

function buildPotentialConflictFindings(
  groups: PotentialConflictGroup[],
  t: ReturnType<typeof useI18n>["t"]
): UnifiedFinding[] {
  return groups.map((group, index) => ({
    id: "conflict-group-" + index,
    kind: "conflictGroup" as const,
    label: "Possible interaction" as const,
    name: t("Possible interaction across {{count}} files", {
      count: group.relativePaths.length
    }),
    creator: t("Needs more evidence"),
    detail: t(
      "{{files}} files may affect some of the same game content. We grouped {{pairs}} file-pair observations into one item instead of showing each pair separately.",
      {
        files: group.relativePaths.length,
        pairs: group.overlapPairCount
      }
    ),
    badge: t("Low confidence"),
    tone: "muted" as StatusTone,
    priority: 20,
    conflict: group
  }));
}

function filterFindings(
  findings: UnifiedFinding[],
  tab: HealthTab,
  scope: UpdateScope,
  potentialConflicts: UnifiedFinding[]
): UnifiedFinding[] {
  if (tab === "updates") {
    return findings.filter((finding) => {
      if (!isUnifiedUpdate(finding)) return false;
      if (scope === "game") return finding.kind !== "mod";
      if (scope === "mods") return finding.kind === "mod";
      return true;
    });
  }

  if (tab === "conflicts") {
    const actionable = findings.filter((finding) => {
      if (finding.kind !== "mod") return false;
      const badge = finding.badge.toLocaleLowerCase();
      const detail = finding.detail.toLocaleLowerCase();
      return (
        finding.tone === "warning" ||
        finding.tone === "danger" ||
        badge.includes("conflict") ||
        badge.includes("duplicate") ||
        badge.includes("dependency") ||
        detail.includes("incompatib") ||
        detail.includes("duplicate")
      );
    });
    return [...actionable, ...potentialConflicts];
  }

  return findings;
}

function isDuplicateFinding(finding: UnifiedFinding) {
  if (finding.kind !== "mod") return false;
  const rawBadge = finding.mod.badge.toLocaleLowerCase();
  const localizedBadge = finding.badge.toLocaleLowerCase();
  const rawDetail = finding.mod.detail.toLocaleLowerCase();
  return (
    rawBadge.includes("duplicate") ||
    rawBadge.includes("doublon") ||
    localizedBadge.includes("duplicate") ||
    localizedBadge.includes("doublon") ||
    rawDetail.includes("exact copies")
  );
}

function isUnifiedUpdate(finding: UnifiedFinding) {
  if (finding.kind === "mod") {
    return finding.tone === "update" || finding.badge.toLocaleLowerCase().includes("update");
  }
  if (finding.kind === "conflictGroup") {
    return false;
  }
  return isUpdateGameContent(finding.content);
}

function contentPriority(finding: GameContentHealthFinding) {
  if (finding.state === "game_update_required") return 100;
  if (finding.state === "update_available") return 95;
  if (finding.state === "local_integrity_uncertain") return 85;
  if (finding.disputed) return 80;
  if (finding.state === "metadata_stale") return 45;
  return 35;
}

function modPriority(finding: OverviewAttentionItem) {
  if (finding.tone === "danger") return 90;
  if (finding.tone === "update") return 75;
  if (finding.tone === "warning") return 65;
  return 30;
}

function ConflictEvidenceDrawer({
  group,
  onClose
}: {
  group: PotentialConflictGroup;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const visibleFiles = group.relativePaths.slice(0, 8);
  const remainingFiles = Math.max(0, group.relativePaths.length - visibleFiles.length);

  return (
    <Panel
      as="aside"
      className="conflict-evidence-drawer"
      role="dialog"
      aria-label={t("Possible interaction evidence")}
    >
      <div className="conflict-evidence-drawer__header">
        <div>
          <span className="section-kicker">{t("WHY THESE FILES WERE GROUPED")}</span>
          <h2>
            {t("Possible interaction across {{count}} files", {
              count: group.relativePaths.length
            })}
          </h2>
        </div>
        <button type="button" onClick={onClose} aria-label={t("Close evidence")}>
          <LineIcon name="x" />
        </button>
      </div>

      <StatusBadge tone="muted">{t("Low confidence")}</StatusBadge>
      <p className="conflict-evidence-drawer__intro">
        {t(
          "These files may change some of the same game content. That can be intentional, so this group does not increase Needs attention unless stronger evidence appears."
        )}
      </p>

      <dl className="conflict-evidence-facts">
        <div>
          <dt>{t("Files in group")}</dt>
          <dd>{group.relativePaths.length}</dd>
        </div>
        <div>
          <dt>{t("File-pair observations")}</dt>
          <dd>{group.overlapPairCount}</dd>
        </div>
        <div>
          <dt>{t("Shared game resources")}</dt>
          <dd>{group.sharedResourceCount}</dd>
        </div>
      </dl>

      <section className="conflict-evidence-section">
        <h3>{t("Files")}</h3>
        <ul>
          {visibleFiles.map((path) => (
            <li key={path}>{path}</li>
          ))}
        </ul>
        {remainingFiles > 0 && (
          <p>{t("+{{count}} more files in this group", { count: remainingFiles })}</p>
        )}
      </section>

      <section className="conflict-evidence-section">
        <h3>{t("Sample evidence")}</h3>
        {group.sampleOverlapPairs.length === 0 ? (
          <p>{t("No file-pair sample is available in this preview.")}</p>
        ) : (
          <ul>
            {group.sampleOverlapPairs.map((pair, index) => (
              <li key={pair.leftFileId + "-" + pair.rightFileId + "-" + index}>
                <strong>{pair.leftRelativePath}</strong>
                <span>↔</span>
                <strong>{pair.rightRelativePath}</strong>
                <small>
                  {t("{{count}} shared game resources", { count: pair.sharedResourceCount })}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="conflict-evidence-drawer__footnote">
        {t(
          "The app keeps the underlying file-pair evidence, but this view groups it so one cluster does not look like dozens or thousands of separate broken mods."
        )}
      </p>
    </Panel>
  );
}

function RecoveryPanel() {
  const { t } = useI18n();
  const [pending, setPending] = useState<{ id: string; installationId: number; state: string }[] | null>(
    null
  );
  const [gameState, setGameState] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);

  async function refreshRecovery() {
    setChecking(true);
    setRecoveryError(false);
    try {
      const [rows, status] = await Promise.all([
        invoke<{ id: string; installationId: number; state: string }[]>(
          "list_pending_mod_install_transactions"
        ),
        invoke<string>("check_game_process")
      ]);
      setPending(rows);
      setGameState(status);
    } catch {
      setRecoveryError(true);
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    if (isTauri()) {
      void refreshRecovery();
    }
  }, []);

  async function restorePending(id: string) {
    if (!recoveryConfirmed || gameState !== "not_detected") return;
    setChecking(true);
    setRecoveryError(false);
    try {
      await invoke("recover_reviewed_mod", { transactionId: id, confirmedGameClosed: true });
      setRecoveryConfirmed(false);
      await refreshRecovery();
    } catch {
      setRecoveryError(true);
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="smh-recovery-console">
      <div className="smh-recovery-status-bar">
        <div className="smh-recovery-indicators">
          <div className="smh-recovery-indicator">
            <span>{t("Operational status")}</span>
            <strong>{t("Restore points are created only when needed.")}</strong>
          </div>
          <div className="smh-recovery-indicator">
            <span>{t("Game process")}</span>
            <strong>
              {gameState === "running"
                ? t("Game is running — close it before installation")
                : gameState === "not_detected"
                  ? t("Game process not detected — not an exclusive lock")
                  : gameState
                    ? t("Game process status unknown")
                    : t("Not checked")}
            </strong>
          </div>
          <div className="smh-recovery-indicator">
            <span>{t("Pending transactions")}</span>
            <strong>{pending === null ? t("Not checked") : pending.length}</strong>
          </div>
        </div>
        <Button variant="primary" disabled={checking} onClick={() => void refreshRecovery()}>
          {checking ? t("Checking…") : t("Check pending recovery")}
        </Button>
      </div>

      <Panel className="detail-section">
        <span className="section-kicker">{t("Pending transactions")}</span>
        <h2>{t("Pending installation recovery")}</h2>
        {recoveryError && (
          <p className="smh-notice smh-notice--danger" role="alert">
            {t("Recovery status unavailable")}
          </p>
        )}
        {pending?.length === 0 && (
          <p className="smh-notice smh-notice--healthy">{t("No pending multifile transactions")}</p>
        )}
        {pending && pending.length > 0 && (
          <div className="smh-form-stack">
            <label className="smh-check-row">
              <input
                type="checkbox"
                checked={recoveryConfirmed}
                disabled={checking}
                onChange={(e) => setRecoveryConfirmed(e.target.checked)}
              />
              <span>{t("The game is closed and will remain closed")}</span>
            </label>
            <ul className="smh-stack-list">
              {pending.map((row) => (
                <li key={row.id} className="smh-queue-item">
                  <div className="smh-queue-item__main">
                    <code>{row.id}</code>
                    <small>
                      {t(
                        row.state === "prepared"
                          ? "Prepared transaction"
                          : row.state === "rolling_back"
                            ? "Rolling back"
                            : row.state === "applying"
                              ? "Applying transaction"
                              : "Recovery required"
                      )}
                    </small>
                  </div>
                  <div className="smh-queue-item__actions">
                    <Button
                      variant="primary"
                      disabled={checking || !recoveryConfirmed || gameState !== "not_detected"}
                      onClick={() => void restorePending(row.id)}
                    >
                      {t("Restore original files")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      <details className="smh-recovery-accordion">
        <summary>{t("Protections and recovery guarantees")}</summary>
        <p>
          {t(
            "Before supported mod updates, Sims Mod Health keeps a verified copy. Game and pack updates happen in EA app or Steam and are checked again when you return."
          )}
        </p>
        <div className="smh-recovery-guarantees">
          <div>
            <span className="section-kicker">{t("BEFORE A MOD CHANGE")}</span>
            <h3>{t("Verified restore copy")}</h3>
            <p>
              {t("The original file is copied and verified before any supported mod update changes it.")}
            </p>
          </div>
          <div>
            <span className="section-kicker">{t("GAME UPDATE")}</span>
            <h3>{t("Verify after return")}</h3>
            <p>
              {t("Opening EA app or Steam is not enough. We check the installed game and packs again when you return.")}
            </p>
          </div>
          <div>
            <span className="section-kicker">{t("UNDO")}</span>
            <h3>{t("Do not overwrite newer changes")}</h3>
            <p>
              {t("Undo stops if the target file changed after the update, so newer changes are not overwritten.")}
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}

function Metric({
  label,
  value,
  tone
}: {
  label: string;
  value: number | string;
  tone: StatusTone;
}) {
  const { locale } = useI18n();
  return (
    <article className={"health-metric health-metric--" + tone}>
      <span className="health-metric-label">{label}</span>
      <strong>
        {typeof value === "number"
          ? value.toLocaleString(locale === "fr" ? "fr-FR" : "en-US")
          : value}
      </strong>
    </article>
  );
}

function tabLabel(tab: HealthTab) {
  if (tab === "updates") return "Updates";
  if (tab === "conflicts") return "Conflicts";
  if (tab === "diagnostics") return "Diagnostics";
  if (tab === "recovery") return "Recovery";
  return "Everything to review";
}

function emptyTitle(tab: HealthTab) {
  if (tab === "updates") return "No updates need your attention";
  if (tab === "conflicts") return "No conflicts need your attention";
  return "Nothing needs immediate action";
}

function emptyCopy(tab: HealthTab, snapshot: OverviewSnapshot) {
  if (!snapshot.hasInstallation) {
    return "Run a scan first so we can check your game and mods.";
  }
  if (snapshot.registryState === "offline") {
    return "Your local scan is still available, but online compatibility checks are temporarily unavailable.";
  }
  if (tab === "updates") {
    return "We did not find any game, pack or mod update that needs action.";
  }
  if (tab === "conflicts") {
    return "We did not find a duplicate or conflict that needs your attention.";
  }
  return "We did not find anything that needs your attention right now.";
}

function formatPlatform(platform: string) {
  return platform.charAt(0).toUpperCase() + platform.slice(1);
}
