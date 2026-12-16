import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Topbar } from "../../components/layout/Topbar";
import { BrandLoader } from "../../components/ui/BrandLoader";
import { LineIcon } from "../../components/ui/LineIcon";
import { ModThumbnail } from "../../components/ui/ModThumbnail";
import { PaginationBar, type PageSize } from "../../components/ui/PaginationBar";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useToast } from "../../components/ui/Toast";
import { LibraryStateNotice, type LibraryRegistryState } from "./LibraryStateNotice";
import {
  libraryGateway,
  type LibraryGateway,
  type LibrarySnapshot
} from "./library.gateway";
import type {
  IdentificationConfidence,
  LibraryItem,
  LibraryStatus
} from "./library.fixture";
import {
  initialLibraryFilters,
  initialLibraryViewState,
  type LibraryFilters,
  type LibrarySortKey,
  type LibraryViewState
} from "./libraryViewState";
import { useI18n } from "../../i18n/i18n";

type LibraryPageProps = {
  onOpenItem: (item: LibraryItem) => void;
  registryState?: LibraryRegistryState;
  gateway?: LibraryGateway;
  viewState?: LibraryViewState;
  onViewStateChange?: (next: LibraryViewState) => void;
  onGlobalSearch?: (query: string) => void;
  onScan?: () => void | Promise<void>;
  scanning?: boolean;
};

const confidenceLabel: Record<IdentificationConfidence, string> = {
  exact: "Exact",
  high: "High confidence",
  medium: "Medium confidence",
  unresolved: "Not identified yet"
};

const statusRank: Record<LibraryStatus, number> = {
  Broken: 0,
  "Potential conflict": 1,
  "Update available": 2,
  Unknown: 3,
  Compatible: 4
};

export function LibraryPage({
  onOpenItem,
  registryState = "ready",
  gateway = libraryGateway,
  viewState,
  onViewStateChange,
  onGlobalSearch,
  onScan,
  scanning = false
}: LibraryPageProps) {
  const { t, tx, locale } = useI18n();
  const { showToast } = useToast();
  const [snapshot, setSnapshot] = useState<LibrarySnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [localViewState, setLocalViewState] = useState<LibraryViewState>(
    viewState ?? initialLibraryViewState
  );
  const virtualParentRef = useRef<HTMLDivElement | null>(null);

  const state = viewState ?? localViewState;
  const setState = (updater: (current: LibraryViewState) => LibraryViewState) => {
    const next = updater(state);
    if (onViewStateChange) {
      onViewStateChange(next);
    } else {
      setLocalViewState(next);
    }
  };

  useEffect(() => {
    let active = true;

    gateway
      .load()
      .then((next) => {
        if (active) {
          setSnapshot(next);
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (active) {
          setSnapshot({
            hasInstallation: false,
            gameVersion: null,
            modsRoot: null,
            indexedCount: 0,
            items: []
          });
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      active = false;
    };
  }, [gateway]);

  // Restore window scroll position when returning from Mod Detail
  useEffect(() => {
    if (snapshot && state.scrollY > 0) {
      window.scrollTo(0, state.scrollY);
    }
  }, [snapshot]);

  const items = snapshot?.items ?? [];

  const facets = useMemo(
    () => ({
      statuses: [...new Set(items.map((item) => item.status))].sort(),
      categories: [...new Set(items.map((item) => item.category))].sort(),
      creators: [...new Set(items.map((item) => item.creator))].sort(),
      sources: [...new Set(items.map((item) => item.source))].sort()
    }),
    [items]
  );

  const visibleItems = useMemo(() => {
    const needle = state.query.trim().toLocaleLowerCase();
    const { filters, sort } = state;

    const filtered = items.filter((item) => {
      const searchable = [
        item.canonicalName,
        item.creator,
        ...item.filenameAliases
      ]
        .join(" ")
        .toLocaleLowerCase();

      if (needle && !searchable.includes(needle)) return false;
      if (filters.status !== "All" && item.status !== filters.status) return false;
      if (filters.category !== "All" && item.category !== filters.category) return false;
      if (filters.creator !== "All" && item.creator !== filters.creator) return false;
      if (filters.source !== "All" && item.source !== filters.source) return false;
      if (filters.kind !== "All" && item.kind !== filters.kind) return false;
      if (filters.identification === "Identified" && !item.identified) return false;
      if (filters.identification === "Unknown" && item.identified) return false;
      if (filters.enabled === "Enabled" && !item.enabled) return false;
      if (filters.enabled === "Disabled" && item.enabled) return false;
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((left, right) => {
      if (sort === "name_desc") {
        return right.canonicalName.localeCompare(left.canonicalName, locale);
      }
      if (sort === "status_priority") {
        return (
          statusRank[left.status] - statusRank[right.status] ||
          left.canonicalName.localeCompare(right.canonicalName, locale)
        );
      }
      if (sort === "creator_asc") {
        return (
          left.creator.localeCompare(right.creator, locale) ||
          left.canonicalName.localeCompare(right.canonicalName, locale)
        );
      }
      if (sort === "kind_script_first") {
        const leftScore = left.kind === "Script mod" ? 0 : 1;
        const rightScore = right.kind === "Script mod" ? 0 : 1;
        return leftScore - rightScore || left.canonicalName.localeCompare(right.canonicalName, locale);
      }
      return left.canonicalName.localeCompare(right.canonicalName, locale);
    });

    return sorted;
  }, [items, state.filters, state.query, state.sort, locale]);

  const totalPages = Math.max(1, Math.ceil(visibleItems.length / state.pageSize));
  const safePage = Math.min(Math.max(1, state.page), totalPages);
  const pagedItems = useMemo(() => {
    if (state.virtualized) return visibleItems;
    const start = (safePage - 1) * state.pageSize;
    return visibleItems.slice(start, start + state.pageSize);
  }, [visibleItems, safePage, state.pageSize, state.virtualized]);

  const rowVirtualizer = useVirtualizer({
    count: state.virtualized ? visibleItems.length : 0,
    getScrollElement: () => virtualParentRef.current,
    estimateSize: () => 64,
    overscan: 10
  });

  const updateFilter = (key: keyof LibraryFilters, value: string) => {
    setState((current) => ({
      ...current,
      page: 1,
      filters: { ...current.filters, [key]: value }
    }));
  };

  const resetFilters = () => {
    setState((current) => ({
      ...current,
      query: "",
      page: 1,
      filters: initialLibraryFilters
    }));
  };

  const handleOpenItem = (item: LibraryItem) => {
    setState((current) => ({ ...current, scrollY: window.scrollY }));
    onOpenItem(item);
  };

  const activeFilters = Object.values(state.filters).filter((value) => value !== "All").length;
  const formattedCount = visibleItems.length.toLocaleString(locale === "fr" ? "fr-FR" : "en-US");
  const copyPath = async () => {
    if (!snapshot?.modsRoot) return;
    try {
      await navigator.clipboard.writeText(snapshot.modsRoot);
      setCopyState("copied");
      showToast(t("Path copied"), "healthy");
    } catch {
      setCopyState("failed");
      showToast(t("Could not copy path"), "danger");
    }
  };
  const patchLabel = snapshot?.gameVersion
    ? t("Patch {{version}}", { version: snapshot.gameVersion })
    : t("Game version not detected yet");

  return (
    <>
      <Topbar
        gameVersion={patchLabel}
        platform="Windows"
        indexedCount={snapshot?.indexedCount ?? 0}
        searchValue={state.query}
        onSearchSubmit={(nextQuery) => {
          setState((current) => ({ ...current, query: nextQuery, page: 1 }));
          onGlobalSearch?.(nextQuery);
        }}
        onScan={onScan}
        scanning={scanning}
        scanDisabled={!snapshot?.hasInstallation}
      />

      <section className="library-heading" aria-labelledby="library-title">
        <div>
          <p className="eyebrow">
            <LineIcon name="folder" />
            {t("LOCAL INVENTORY")}
          </p>
          <h1 id="library-title">{t("Library")}</h1>
          {snapshot?.modsRoot && (
            <div className="library-path">
              <LineIcon name="folder" />
              <code title={snapshot.modsRoot}>{snapshot.modsRoot}</code>
              <button
                type="button"
                className="path-copy"
                onClick={() => void copyPath()}
                aria-label={t("Copy Mods path")}
                title={t("Copy Mods path")}
              >
                <LineIcon name={copyState === "copied" ? "check" : "copy"} />
              </button>
              <span className="sr-only" role="status">
                {copyState === "copied"
                  ? t("Path copied")
                  : copyState === "failed"
                    ? t("Could not copy path")
                    : ""}
              </span>
            </div>
          )}
          {copyState === "failed" && (
            <small className="path-copy-error">{t("Could not copy path")}</small>
          )}
        </div>
        <div
          className="library-summary"
          aria-label={t("{{count}} visible items", { count: visibleItems.length })}
        >
          <LineIcon name="layers" className="library-summary-icon line-icon" />
          <div>
            <strong>{formattedCount}</strong>
            <span>{t("visible items")}</span>
          </div>
        </div>
      </section>

      <LibraryStateNotice state={snapshot?.registryState ?? registryState} />

      {loadError && (
        <section className="library-empty" role="alert">
          <div className="library-empty__icon" aria-hidden="true">!</div>
          <h2>{t("Library could not be loaded")}</h2>
          <p>{loadError}</p>
        </section>
      )}

      {!snapshot ? (
        <BrandLoader
          compact
          label={t("Loading local inventory")}
          detail={t("Reading the latest scan from local storage.")}
        />
      ) : !snapshot.hasInstallation ? (
        <section className="library-empty">
          <div className="library-empty__icon" aria-hidden="true">
            <LineIcon name="folder" />
          </div>
          <h2>{t("No Mods folder scanned yet")}</h2>
          <p>
            {t("Go to Overview, choose your real Sims 4 Mods folder, and run the first scan. This page will not invent sample mods.")}
          </p>
        </section>
      ) : snapshot.items.length === 0 ? (
        <section className="library-empty">
          <div className="library-empty__icon" aria-hidden="true">0</div>
          <h2>{t("No supported mod files found")}</h2>
          <p>
            {t("The selected folder was scanned, but no .package or .ts4script files were indexed.")}
          </p>
        </section>
      ) : (
        <>
          <section className="library-toolbar" aria-label={t("Library search and filters")}>
            <div className="library-search-row">
              <label className="library-search">
                <LineIcon name="search" />
                <span className="sr-only">{t("Search local filename")}</span>
                <input
                  type="search"
                  aria-label={t("Search local filename")}
                  placeholder={t("Search filename or folder…")}
                  value={state.query}
                  onChange={(event) =>
                    setState((current) => ({ ...current, query: event.target.value, page: 1 }))
                  }
                />
              </label>

              <label className="library-sort">
                <LineIcon name="arrow-up-down" />
                <span>{t("Sort by")}</span>
                <select
                  aria-label={t("Sort library")}
                  value={state.sort}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      sort: event.target.value as LibrarySortKey,
                      page: 1
                    }))
                  }
                >
                  <option value="name_asc">{t("Name (A–Z)")}</option>
                  <option value="name_desc">{t("Name (Z–A)")}</option>
                  <option value="status_priority">{t("Status priority")}</option>
                  <option value="creator_asc">{t("Creator (A–Z)")}</option>
                  <option value="kind_script_first">{t("Type (Script first)")}</option>
                </select>
              </label>
            </div>

            <div className="smh-quick-chips" role="group" aria-label={t("Quick actions")}>
              <button
                type="button"
                className={
                  activeFilters === 0 && !state.query.trim()
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={resetFilters}
              >
                <span>{t("All")}</span>
                <span className="smh-chip__count">{items.length.toLocaleString(locale === "fr" ? "fr-FR" : "en-US")}</span>
              </button>
              <button
                type="button"
                className={
                  state.filters.kind === "Script mod"
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={() =>
                  updateFilter("kind", state.filters.kind === "Script mod" ? "All" : "Script mod")
                }
              >
                <LineIcon name="file-code" size={14} />
                <span>{t("Scripts")}</span>
              </button>
              <button
                type="button"
                className={
                  state.filters.status === "Update available"
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={() =>
                  updateFilter(
                    "status",
                    state.filters.status === "Update available" ? "All" : "Update available"
                  )
                }
              >
                <LineIcon name="arrow-up-circle" size={14} />
                <span>{t("Updates")}</span>
              </button>
              <button
                type="button"
                className={
                  state.filters.status === "Potential conflict"
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={() =>
                  updateFilter(
                    "status",
                    state.filters.status === "Potential conflict" ? "All" : "Potential conflict"
                  )
                }
              >
                <LineIcon name="alert-triangle" size={14} />
                <span>{t("Conflicts")}</span>
              </button>
              <button
                type="button"
                className={
                  state.filters.identification === "Unknown"
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={() =>
                  updateFilter(
                    "identification",
                    state.filters.identification === "Unknown" ? "All" : "Unknown"
                  )
                }
              >
                <LineIcon name="help-circle" size={14} />
                <span>{t("Unidentified")}</span>
              </button>
              <button
                type="button"
                className={
                  state.filters.enabled === "Disabled"
                    ? "smh-chip smh-chip--active"
                    : "smh-chip"
                }
                onClick={() =>
                  updateFilter("enabled", state.filters.enabled === "Disabled" ? "All" : "Disabled")
                }
              >
                <LineIcon name="eye-off" size={14} />
                <span>{t("Disabled")}</span>
              </button>
            </div>

            <div className="filter-strip">
              <Filter
                label={t("Status")}
                value={state.filters.status}
                onChange={(value) => updateFilter("status", value)}
              >
                {facets.statuses.map((value) => (
                  <option key={value} value={value}>
                    {tx(value)}
                  </option>
                ))}
              </Filter>
              <Filter
                label={t("Category")}
                value={state.filters.category}
                onChange={(value) => updateFilter("category", value)}
              >
                {facets.categories.map((value) => (
                  <option key={value} value={value}>
                    {tx(value)}
                  </option>
                ))}
              </Filter>
              <Filter
                label={t("Creator")}
                value={state.filters.creator}
                onChange={(value) => updateFilter("creator", value)}
              >
                {facets.creators.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Filter>
              <Filter
                label={t("Source")}
                value={state.filters.source}
                onChange={(value) => updateFilter("source", value)}
              >
                {facets.sources.map((value) => (
                  <option key={value} value={value}>
                    {tx(value)}
                  </option>
                ))}
              </Filter>
              <Filter
                label={t("Type")}
                value={state.filters.kind}
                onChange={(value) => updateFilter("kind", value)}
              >
                <option value="Script mod">{t("Script mod")}</option>
                <option value="Package only">{t("Package only")}</option>
              </Filter>
              <Filter
                label={t("Identification")}
                value={state.filters.identification}
                onChange={(value) => updateFilter("identification", value)}
              >
                <option value="Identified">{t("Identified")}</option>
                <option value="Unknown">{t("Unknown")}</option>
              </Filter>
              <Filter
                label={t("State")}
                value={state.filters.enabled}
                onChange={(value) => updateFilter("enabled", value)}
              >
                <option value="Enabled">{t("Enabled")}</option>
                <option value="Disabled">{t("Disabled")}</option>
              </Filter>
            </div>

            {(activeFilters > 0 || state.query.trim()) && visibleItems.length > 0 && (
              <div className="library-filter-actions">
                <button type="button" className="button button--text" onClick={resetFilters}>
                  {t("Clear filters")}
                </button>
              </div>
            )}
          </section>

          {visibleItems.length === 0 ? (
            <section className="library-empty" aria-live="polite">
              <div className="library-empty__icon" aria-hidden="true">
                <LineIcon name="search" />
              </div>
              <h2>{t("No matching items")}</h2>
              <p>{t("Try a filename or folder name, or clear the active filters.")}</p>
              <button type="button" className="button button--secondary" onClick={resetFilters}>
                {t("Clear filters")}
              </button>
            </section>
          ) : (
            <>
              <section className="library-table" aria-label={t("Installed library")}>
                <div className="library-table__header" aria-hidden="true">
                  <span>{t("Mod / CC")}</span>
                  <span>{t("Installed")}</span>
                  <span>{t("Status")}</span>
                  <span>{t("Source")}</span>
                  <span>{t("Identity")}</span>
                  <span />
                </div>

                {state.virtualized ? (
                  <div ref={virtualParentRef} className="library-virtual-viewport">
                    <div
                      style={{
                        height: rowVirtualizer.getTotalSize() + "px",
                        width: "100%",
                        position: "relative"
                      }}
                    >
                      {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                        const item = visibleItems[virtualRow.index];
                        return (
                          <div
                            key={item.id}
                            data-index={virtualRow.index}
                            ref={rowVirtualizer.measureElement}
                            style={{
                              position: "absolute",
                              top: 0,
                              left: 0,
                              width: "100%",
                              transform: `translateY(${virtualRow.start}px)`
                            }}
                          >
                            <LibraryRow item={item} onOpen={handleOpenItem} />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="library-table__body">
                    {pagedItems.map((item) => (
                      <LibraryRow key={item.id} item={item} onOpen={handleOpenItem} />
                    ))}
                  </div>
                )}
              </section>

              <PaginationBar
                totalItems={visibleItems.length}
                page={safePage}
                pageSize={state.pageSize}
                onPageChange={(nextPage) =>
                  setState((current) => ({ ...current, page: nextPage, scrollY: 0 }))
                }
                onPageSizeChange={(nextSize: PageSize) =>
                  setState((current) => ({ ...current, pageSize: nextSize, page: 1, scrollY: 0 }))
                }
                virtualized={state.virtualized}
                onToggleVirtualized={(enabled) =>
                  setState((current) => ({ ...current, virtualized: enabled, page: 1 }))
                }
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function LibraryRow({
  item,
  onOpen
}: {
  item: LibraryItem;
  onOpen: (item: LibraryItem) => void;
}) {
  const { t, tx } = useI18n();
  return (
    <button
      type="button"
      className={item.enabled ? "library-row" : "library-row library-row--disabled"}
      onClick={() => onOpen(item)}
      aria-label={t("Open {{name}}", { name: item.canonicalName })}
    >
      <span className="library-row__identity">
        <ModThumbnail
          relativePath={item.localFiles?.[0]}
          fallback={item.canonicalName.slice(0, 2).toUpperCase()}
          size="sm"
        />
        <span>
          <strong>{item.canonicalName}</strong>
          <small>
            {tx(item.creator)} · {tx(item.category)}
            {!item.enabled && " · " + t("Disabled")}
          </small>
          {!item.identified && (
            <em>
              {t("Local file")} · {item.filenameAliases[0]}
            </em>
          )}
        </span>
      </span>
      <span className="library-version">{item.installedVersion ?? "—"}</span>
      <span>
        <StatusBadge tone={item.tone}>{tx(item.status)}</StatusBadge>
      </span>
      <span className="library-source">{tx(item.source)}</span>
      <span>
        {item.confidence === "exact" ? (
          <span className="identity-exact">{t("Exact")}</span>
        ) : (
          <span className={"identity-confidence identity-confidence--" + item.confidence}>
            {tx(confidenceLabel[item.confidence])}
          </span>
        )}
      </span>
      <span className="row-arrow" aria-hidden="true">
        <LineIcon name="chevron-right" />
      </span>
    </button>
  );
}

type FilterProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
};

function Filter({ label, value, onChange, children }: FilterProps) {
  const { t } = useI18n();
  return (
    <label className={"filter-control" + (value !== "All" ? " filter-control--active" : "")}>
      <span>{label}</span>
      <select
        aria-label={t("Filter by {{label}}", { label: label.toLocaleLowerCase() })}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="All">{t("All")}</option>
        {children}
      </select>
    </label>
  );
}
