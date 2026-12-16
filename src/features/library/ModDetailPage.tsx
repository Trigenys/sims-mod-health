import { invoke, isTauri } from "@tauri-apps/api/core";
import { useState } from "react";
import { Topbar } from "../../components/layout/Topbar";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { ModThumbnail } from "../../components/ui/ModThumbnail";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useToast } from "../../components/ui/Toast";
import type { LibraryItem } from "./library.fixture";
import { SourceBindingPanel } from "./SourceBindingPanel";
import { UpdateReviewPanel } from "./UpdateReviewPanel";
import { useI18n } from "../../i18n/i18n";
import { localizeLibraryGeneratedCopy } from "./library.i18n";

type DetailTab = "summary" | "update" | "source";

type ModDetailPageProps = {
  item: LibraryItem;
  onBack: () => void;
  backLabel?: string;
  onSelectRelated?: (name: string) => void;
  onGlobalSearch?: (query: string) => void;
  onScan?: () => void | Promise<void>;
  scanning?: boolean;
};

const evidenceLabel = {
  fact: "Confirmed",
  inference: "Best match",
  community: "Community report"
} as const;

export function ModDetailPage({
  item,
  onBack,
  backLabel,
  onSelectRelated,
  onGlobalSearch,
  onScan,
  scanning = false
}: ModDetailPageProps) {
  const { t, tx } = useI18n();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<DetailTab>("summary");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [isEnabled, setIsEnabled] = useState(item.enabled);
  const [primaryPath, setPrimaryPath] = useState(item.localFiles?.[0] ?? null);
  const [toggling, setToggling] = useState(false);
  const health = item.health;

  const identityLabel =
    item.confidence === "exact"
      ? t("Exact fingerprint")
      : item.confidence === "unresolved"
        ? t("Not identified yet")
        : tx(item.confidence.charAt(0).toUpperCase() + item.confidence.slice(1) + " confidence");

  const identityTier =
    item.identified && (item.confidence === "exact" || item.confidence === "high")
      ? "identified"
      : item.identified
        ? "partial"
        : "unknown";

  const canReviewUpdate = Boolean(
    (item.liveInventory && item.sourceBindingFiles?.length) ||
      item.recommendedVersion ||
      (!item.liveInventory && item.latestVersion && item.latestVersion !== item.installedVersion)
  );

  const hasSourceBinding = item.sourceBindingFiles !== undefined;

  const copyFile = async (path: string) => {
    try {
      await navigator.clipboard.writeText(path);
      setCopiedPath(path);
      showToast(t("File path copied"), "healthy");
      window.setTimeout(() => setCopiedPath((current) => (current === path ? null : current)), 2000);
    } catch {
      showToast(t("Could not copy path"), "danger");
    }
  };

  const revealFile = async (relativePath: string) => {
    try {
      await invoke("reveal_mod_file", { relativePath });
      showToast(t("Opened folder in Explorer"), "healthy");
    } catch {
      showToast(t("Could not open folder in Explorer"), "warning");
    }
  };

  const toggleEnabled = async () => {
    if (!primaryPath || toggling) return;
    setToggling(true);
    try {
      const next = await invoke<{ relativePath: string; enabled: boolean }>("toggle_mod_enabled", {
        relativePath: primaryPath,
        enabled: !isEnabled
      });
      setIsEnabled(next.enabled);
      setPrimaryPath(next.relativePath);
      showToast(next.enabled ? t("Mod enabled") : t("Mod disabled (.disabled)"), "healthy");
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showToast(
        msg.includes("game_is_running")
          ? t("Close The Sims 4 before changing mod files")
          : t("Could not toggle mod state"),
        "warning"
      );
    } finally {
      setToggling(false);
    }
  };

  const openUpdateTab = () => {
    setReviewOpen(true);
    if (item.liveInventory) {
      setActiveTab("update");
    }
  };

  return (
    <>
      <Topbar
        gameVersion={
          item.gameVersion
            ? t("Patch {{version}}", { version: item.gameVersion })
            : t("Game version not detected yet")
        }
        platform="Windows"
        indexedCount={item.libraryCount ?? 0}
        onSearchSubmit={onGlobalSearch}
        onScan={onScan}
        scanning={scanning}
      />

      <div className="smh-detail-topbar-row">
        <button type="button" className="detail-back" onClick={onBack}>
          <LineIcon name="arrow-left" />
          <span>{backLabel ?? t("Back to Library")}</span>
        </button>
      </div>

      <section className="detail-hero" aria-labelledby="mod-detail-title">
        <div className="detail-hero__identity">
          <ModThumbnail
            relativePath={primaryPath}
            fallback={item.canonicalName.slice(0, 2).toUpperCase()}
            size="lg"
          />
          <div>
            <p className="eyebrow">
              <LineIcon name={item.kind === "Script mod" ? "file-code" : "package"} />
              {identityTier === "identified"
                ? t("Identified mod")
                : identityTier === "partial"
                  ? t("Partially identified")
                  : t("Local file only")}
            </p>
            <h1 id="mod-detail-title">{item.canonicalName}</h1>
            <p className="detail-hero__meta">
              {tx(item.creator)} · {tx(item.category)} · {tx(item.kind)} ·{" "}
              {isEnabled ? t("Enabled") : t("Disabled")}
            </p>
            {item.whatItDoes && (
              <p className="detail-hero__purpose">
                {localizeLibraryGeneratedCopy(item.whatItDoes, t)}
              </p>
            )}
          </div>
        </div>

        <div className="detail-hero__status">
          <StatusBadge tone={item.tone}>{tx(item.status)}</StatusBadge>
          <div className="smh-action-row">
            {primaryPath && (item.liveInventory || isTauri()) && (
              <Button
                variant="secondary"
                disabled={toggling}
                onClick={() => void toggleEnabled()}
              >
                {toggling
                  ? t("Updating…")
                  : isEnabled
                    ? t("Disable mod")
                    : t("Enable mod")}
              </Button>
            )}
            {canReviewUpdate && (
              <Button variant="primary" onClick={openUpdateTab}>
                {t("Review update")}
              </Button>
            )}
            {hasSourceBinding && activeTab !== "source" && (
              <Button variant="secondary" onClick={() => setActiveTab("source")}>
                {t("Creator source")}
              </Button>
            )}
          </div>
        </div>
      </section>

      <section className="detail-facts" aria-label={t("Version and identity facts")}>
        <Fact label={t("Installed")} value={item.installedVersion ?? t("Unknown")} />
        <Fact
          label={item.recommendedVersion ? t("Recommended version") : t("Latest")}
          value={item.recommendedVersion ?? item.latestVersion ?? t("Unknown")}
        />
        <Fact label={t("Patch")} value={item.gameVersion ?? t("Unknown")} />
        <Fact label={t("Identity")} value={identityLabel} />
      </section>

      {(item.liveInventory || hasSourceBinding) && (
        <nav className="smh-detail-tabs" aria-label={t("Mod detail sections")}>
          <button
            type="button"
            className={activeTab === "summary" ? "smh-detail-tab smh-detail-tab--active" : "smh-detail-tab"}
            aria-current={activeTab === "summary" ? "page" : undefined}
            onClick={() => setActiveTab("summary")}
          >
            <LineIcon name="info" />
            <span>{t("Summary")}</span>
          </button>

          {item.liveInventory && (
            <button
              type="button"
              className={activeTab === "update" ? "smh-detail-tab smh-detail-tab--active" : "smh-detail-tab"}
              aria-current={activeTab === "update" ? "page" : undefined}
              onClick={() => {
                setReviewOpen(true);
                setActiveTab("update");
              }}
            >
              <LineIcon name="download" />
              <span>{t("Update & review")}</span>
            </button>
          )}

          {hasSourceBinding && (
            <button
              type="button"
              className={activeTab === "source" ? "smh-detail-tab smh-detail-tab--active" : "smh-detail-tab"}
              aria-current={activeTab === "source" ? "page" : undefined}
              onClick={() => setActiveTab("source")}
            >
              <LineIcon name="link" />
              <span>{t("Creator source")}</span>
              <span className="smh-detail-tab__count">{item.sourceBindingFiles?.length ?? 0}</span>
            </button>
          )}
        </nav>
      )}

      {activeTab === "update" && item.liveInventory ? (
        <div className="smh-form-stack">
          <div className="smh-notice" role="status">
            {t("Installation requires verified files and dependencies. No files have been changed.")}
          </div>
          <UpdateReviewPanel key={item.id} item={item} />
        </div>
      ) : activeTab === "source" && hasSourceBinding ? (
        <SourceBindingPanel key={item.id} files={item.sourceBindingFiles ?? []} />
      ) : (
        <section className="detail-layout">
          <div className="detail-main">
            {identityTier === "unknown" && (
              <div className="smh-notice smh-notice--warning" role="status">
                {t(
                  "This file is tracked locally. Link a creator page or run online checks when available to identify updates and compatibility."
                )}
              </div>
            )}

            {item.liveInventory && (
              <Panel className="detail-section">
                <span className="section-kicker">{t("Installed patch compatibility")}</span>
                <h2>
                  {health
                    ? tx(
                        health.disputed
                          ? "Unknown"
                          : health.compatibility_state === "compatible"
                            ? "Compatible"
                            : health.compatibility_state === "broken" ||
                                health.compatibility_state === "abandoned"
                              ? "Broken"
                              : health.compatibility_state === "potential_conflict"
                                ? "Potential conflict"
                                : "Unknown"
                      )
                    : t("Unknown")}
                </h2>
                {health?.disputed && (
                  <p className="smh-notice smh-notice--warning">{t("Compatibility evidence is disputed")}</p>
                )}
                {item.mixedReleases && (
                  <p className="smh-notice smh-notice--warning" role="status">
                    {t("Multiple installed releases require review")}
                  </p>
                )}
                {health?.update.available && !item.recommendedVersion && (
                  <p>{t("No confirmed compatible replacement")}</p>
                )}
                {reviewOpen && (
                  <p role="status">
                    {t("Installation requires verified files and dependencies. No files have been changed.")}
                  </p>
                )}
              </Panel>
            )}

            <Panel className="detail-section">
              <div className="panel-header">
                <div>
                  <span className="section-kicker">{t("How we know")}</span>
                  <h2>{t("Why this status appears")}</h2>
                </div>
                <span className="evidence-count">
                  {t("{{count}} signals", { count: item.evidence.length })}
                </span>
              </div>

              <div className="evidence-list">
                {item.evidence.map((evidence) => (
                  <article
                    className={"evidence-card evidence-card--" + evidence.type}
                    key={evidence.type + "-" + evidence.title}
                  >
                    <div className="evidence-card__label">
                      <LineIcon
                        name={
                          evidence.type === "fact"
                            ? "circle-check"
                            : evidence.type === "inference"
                              ? "sparkles"
                              : "message-square"
                        }
                        size={14}
                      />
                      {tx(evidenceLabel[evidence.type])}
                    </div>
                    <strong>{tx(evidence.title)}</strong>
                    <p>{localizeLibraryGeneratedCopy(evidence.detail, t)}</p>
                    {evidence.source && (
                      <small>{t("Source: {{source}}", { source: evidence.source })}</small>
                    )}
                  </article>
                ))}
              </div>
            </Panel>

            <Panel className="detail-section">
              <div className="panel-header">
                <div>
                  <span className="section-kicker">{t("Files on this computer")}</span>
                  <h2>{t("Installed files")}</h2>
                </div>
                <span className="evidence-count">
                  {t("{{count}} files", { count: item.localFiles.length })}
                </span>
              </div>

              <ul className="smh-stack-list">
                {item.localFiles.map((file) => (
                  <li key={file} className="smh-file-row">
                    <span className="smh-file-row__path">
                      <LineIcon name={file.endsWith(".ts4script") ? "file-code" : "package"} />
                      <code title={file}>{file}</code>
                    </span>
                    <span className="smh-file-row__meta">
                      <span>{item.enabled ? t("Enabled") : t("Disabled")}</span>
                      {isTauri() && (
                        <button
                          type="button"
                          className="path-copy"
                          onClick={() => void revealFile(file)}
                          aria-label={t("Open in Explorer")}
                          title={t("Open in Explorer")}
                        >
                          <LineIcon name="folder-open" size={15} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="path-copy"
                        onClick={() => void copyFile(file)}
                        aria-label={t("Copy file path")}
                        title={t("Copy file path")}
                      >
                        <LineIcon name={copiedPath === file ? "check" : "copy"} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <aside className="detail-side">
            <Panel className="detail-section">
              <span className="section-kicker">{t("Required mods")}</span>
              <h2>
                {item.dependencies.length === 0
                  ? item.liveInventory
                    ? t("Dependencies not checked")
                    : t("No extra mods required")
                  : t("{{count}} required mods", { count: item.dependencies.length })}
              </h2>
              {item.dependencies.length > 0 && (
                <ul className="dependency-list">
                  {item.dependencies.map((dependency) => (
                    <li key={dependency.name}>
                      <span>
                        <strong>{dependency.name}</strong>
                        <small>{tx(dependency.state)}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel className="detail-section">
              <span className="section-kicker">{t("About this mod")}</span>
              <h2>{tx(item.source)}</h2>
              <dl className="detail-source">
                <div>
                  <dt>{t("Creator")}</dt>
                  <dd>{tx(item.creator)}</dd>
                </div>
                <div>
                  <dt>{t("Category")}</dt>
                  <dd>{tx(item.category)}</dd>
                </div>
                <div>
                  <dt>{t("File type")}</dt>
                  <dd>{tx(item.kind)}</dd>
                </div>
                <div>
                  <dt>{t("State")}</dt>
                  <dd>{item.enabled ? t("Enabled") : t("Disabled")}</dd>
                </div>
              </dl>
            </Panel>

            <Panel className="detail-section">
              <span className="section-kicker">{t("Related mods")}</span>
              <h2>{t("Related items in your library")}</h2>
              {item.relatedMods.length === 0 ? (
                <p className="detail-muted">{t("No related mods found yet.")}</p>
              ) : (
                <div className="related-list">
                  {item.relatedMods.map((name) =>
                    onSelectRelated ? (
                      <button type="button" key={name} onClick={() => onSelectRelated(name)}>
                        <span>{name}</span>
                        <LineIcon name="chevron-right" />
                      </button>
                    ) : (
                      <div key={name} className="smh-file-row">
                        <span>{name}</span>
                      </div>
                    )
                  )}
                </div>
              )}
            </Panel>
          </aside>
        </section>
      )}
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
