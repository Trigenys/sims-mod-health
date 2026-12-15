import { useEffect, useRef } from "react";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { StatusBadge } from "../../components/ui/StatusBadge";
import {
  formatPackDisplayName,
  formatPackSummary,
  inferPackCategoryFromCode,
  lookupSims4Pack,
  packCategoryLabelKey
} from "../../data/sims4-packs.catalog";
import {
  formatProvider,
  gameContentBadge,
  gameContentTone,
  isUpdateGameContent,
  localizedEvidenceDetail,
  localizedGameContentReason,
  providerActionLabel,
  providerCapabilityDetail
} from "./gameContent.presenter";
import type {
  GameContentHealthFinding,
  ProviderUpdateCapability,
  ProviderUpdateSession
} from "./gameContent.types";
import { useI18n } from "../../i18n/i18n";

export function GameContentDrawer({
  finding,
  capability,
  session,
  busy,
  error,
  onClose,
  onUpdate,
  onVerify
}: {
  finding: GameContentHealthFinding;
  capability: ProviderUpdateCapability | null;
  session: ProviderUpdateSession | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onUpdate: () => void;
  onVerify: () => void;
}) {
  const { t, tx, locale } = useI18n();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, [finding.targetId]);

  const isPack = finding.kind === "pack";
  const packMeta = isPack ? lookupSims4Pack(finding.targetId) : null;
  const packCategory = isPack
    ? packMeta?.category ?? inferPackCategoryFromCode(finding.targetId)
    : null;
  const displayName = isPack
    ? formatPackDisplayName(finding.targetId, locale)
    : "The Sims 4";
  const packSummary = isPack ? formatPackSummary(finding.targetId, locale) : null;

  const updateEligible = isUpdateGameContent(finding);
  const sessionWaiting =
    session?.targetId === finding.targetId && session.state === "awaiting_rescan";

  return (
    <aside
      className="game-content-drawer"
      role="dialog"
      aria-modal="false"
      aria-labelledby="game-content-detail-title"
    >
      <div className="game-content-drawer__header">
        <div>
          <span className="section-kicker">
            {isPack ? t(packCategoryLabelKey(packCategory)) : t("GAME STATUS")}
          </span>
          <h2 id="game-content-detail-title">
            {displayName}
            {isPack && packMeta && <span className="smh-pack-code">{finding.targetId}</span>}
          </h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          className="game-content-drawer__close"
          aria-label={t("Close game content details")}
          onClick={onClose}
        >
          <LineIcon name="x" />
        </button>
      </div>

      <StatusBadge tone={gameContentTone(finding.state)}>
        {tx(gameContentBadge(finding.state))}
      </StatusBadge>

      <p className="game-content-drawer__reason">{localizedGameContentReason(finding, t)}</p>

      {isPack && packSummary && (
        <section className="game-content-evidence" aria-label={t("Catalog info")}>
          <span className="section-kicker">
            {t("Catalog info")}
            {packMeta ? " · " + t("Released {{year}}", { year: packMeta.releaseYear }) : ""}
          </span>
          <p>{packSummary}</p>
          <small>
            {t("Catalog metadata is descriptive only and does not prove integrity or patch compatibility.")}
          </small>
        </section>
      )}

      <dl className="game-content-drawer__facts">
        {isPack && (
          <>
            <div>
              <dt>{t("Local presence")}</dt>
              <dd>{t("Installed locally")}</dd>
            </div>
            <div>
              <dt>{t("Integrity")}</dt>
              <dd>
                {finding.state === "local_integrity_uncertain"
                  ? t("Needs check")
                  : t("Verified")}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>{t("Installed build")}</dt>
          <dd>{finding.currentVersion ?? t("Unknown")}</dd>
        </div>
        <div>
          <dt>{finding.kind === "game" ? t("Latest known build") : t("Minimum game build")}</dt>
          <dd>{finding.requiredVersion ?? t("Not declared")}</dd>
        </div>
        <div>
          <dt>{t("Check status")}</dt>
          <dd>
            {finding.disputed
              ? t("Sources disagree")
              : finding.manifestStale
                ? t("Info may be outdated")
                : finding.state === "unknown"
                  ? t("Not verified online")
                  : t("Current")}
          </dd>
        </div>
      </dl>

      <section className="game-content-evidence" aria-label={t("Compatibility evidence")}>
        <span className="section-kicker">{t("WHY YOU ARE SEEING THIS")}</span>
        {finding.evidence.length === 0 ? (
          <p>{t("We do not have enough reliable compatibility information for this yet.")}</p>
        ) : (
          <ul>
            {finding.evidence.map((item, index) => (
              <li key={item.source + "-" + index}>
                <strong>{item.source}</strong>
                <span>{localizedEvidenceDetail(item.detail, t)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {updateEligible && (
        <section className="game-content-provider-action">
          <span className="section-kicker">{t("UPDATE WITH")}</span>
          <strong>{formatProvider(capability?.provider ?? "unknown")}</strong>
          <p>
            {capability
              ? providerCapabilityDetail(capability.provider, capability.supported, t)
              : t("Checking which app should handle the update…")}
          </p>

          {sessionWaiting ? (
            <Button onClick={onVerify} disabled={busy}>
              {busy ? t("Verifying…") : t("I updated it — verify now")}
            </Button>
          ) : (
            <Button
              onClick={onUpdate}
              disabled={busy || capability === null || !capability.supported}
            >
              {busy
                ? t("Opening…")
                : capability
                  ? providerActionLabel(capability.provider, t)
                  : t("Find update app")}
            </Button>
          )}

          {session && session.targetId === finding.targetId && (
            <small role="status">{tx(session.detail)}</small>
          )}
          {error && <small className="game-content-provider-action__error">{error}</small>}
        </section>
      )}
    </aside>
  );
}
