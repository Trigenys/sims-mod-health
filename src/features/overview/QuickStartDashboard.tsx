import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useI18n } from "../../i18n/i18n";
import {
  localizeAttentionBadge,
  localizeAttentionCreator,
  localizeOverviewDetail
} from "./overview.i18n";
import type { OverviewSnapshot } from "./overview.types";

type Visit = "review" | "updates";
const key = (session: number | null, kind: Visit) => "smh.first-steps." + session + "." + kind;
export function recordFirstStepsVisit(session: number | null, kind: Visit) {
  if (session === null) return;
  try {
    localStorage.setItem(key(session, kind), "opened");
  } catch {
    /* optional UI preference */
  }
}
function visited(session: number | null, kind: Visit) {
  if (session === null) return false;
  try {
    return localStorage.getItem(key(session, kind)) === "opened";
  } catch {
    return false;
  }
}

export function QuickStartDashboard({
  data,
  gameVersion,
  attention,
  scanning,
  onSetup,
  onScan,
  onLibrary,
  onHealth
}: {
  data: OverviewSnapshot;
  gameVersion: string | null;
  attention: number;
  scanning: boolean;
  onSetup: () => void;
  onScan: () => void;
  onLibrary: () => void;
  onHealth: (tab: "all" | "updates") => void;
}) {
  const { t, locale } = useI18n();
  const number = (value: number) => value.toLocaleString(locale === "fr" ? "fr-FR" : "en-US");
  const [revision, setRevision] = useState(0);
  const session = data.scan.scanSessionId;
  const gameReady = Boolean(gameVersion);
  const scanReady =
    data.hasInstallation &&
    data.scan.status === "completed" &&
    !data.scan.stale &&
    !data.scan.partial;
  const needsSetup = !gameReady || !data.hasInstallation;
  const review = visited(session, "review");
  const updates = visited(session, "updates");

  const go = (tab: "all" | "updates") => {
    recordFirstStepsVisit(session, tab === "all" ? "review" : "updates");
    setRevision((n) => n + 1);
    onHealth(tab);
  };

  const steps = [
    { label: t("Detect The Sims 4"), done: gameReady, opened: false, action: onSetup, disabled: scanning },
    { label: t("Scan your library"), done: scanReady, opened: false, action: needsSetup ? onSetup : onScan, disabled: scanning },
    { label: t("Open health findings"), done: false, opened: review, action: () => go("all"), disabled: !data.hasInstallation || scanning },
    { label: t("Open update preparation"), done: false, opened: updates, action: () => go("updates"), disabled: !data.hasInstallation || scanning }
  ];
  const next = steps.findIndex((s) => !s.done && !s.opened);

  const topAttention = data.attention.slice(0, 5);

  return (
    <section
      className="guided-dashboard"
      aria-labelledby="guided-overview-title"
      data-visit-revision={revision}
    >
      <div className="guided-dashboard__heading">
        <div>
          <p className="eyebrow">
            <LineIcon name="house" />
            {t("LOCAL INVENTORY")}
          </p>
          <h1 id="guided-overview-title">{t("Overview")}</h1>
        </div>
        <div className="smh-action-row">
          {!needsSetup && (
            <Button
              variant="primary"
              disabled={scanning}
              onClick={scanReady ? () => go("updates") : onScan}
            >
              {scanReady ? t("Prepare updates") : t("Scan my mods")}
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => go("all")}
            disabled={!data.hasInstallation || scanning}
          >
            {t("Review findings")}
          </Button>
        </div>
      </div>

      <div className="guided-metrics">
        {[
          {
            label: t("Game version"),
            value: gameVersion ?? t("Not detected"),
            icon: "hard-drive",
            action: onSetup,
            disabled: scanning
          },
          {
            label: t("Indexed files"),
            value: number(data.indexedCount),
            icon: "layers",
            action: onLibrary,
            disabled: !data.hasInstallation
          },
          {
            label: t("Needs attention"),
            value: number(attention),
            icon: "alert-triangle",
            action: () => go("all"),
            disabled: !data.hasInstallation || scanning
          },
          {
            label: t("Updates"),
            value:
              data.registryState === "ready" && gameReady
                ? number(data.healthCounts.updates)
                : t("Not checked"),
            icon: "refresh-cw",
            action: () => go("updates"),
            disabled: !data.hasInstallation || scanning
          }
        ].map((m) => (
          <button
            key={m.label}
            type="button"
            className="guided-metric"
            aria-label={m.label + " " + m.value}
            disabled={m.disabled}
            onClick={m.action}
          >
            <span aria-hidden="true">
              <LineIcon name={m.icon} />
            </span>
            <div>
              <small>{m.label}</small>
              <strong>{m.value}</strong>
            </div>
          </button>
        ))}
      </div>

      <div className="smh-overview-grid">
        <div className="smh-overview-card">
          <div className="smh-overview-card__head">
            <h2>{needsSetup ? t("Connect your game to get started") : t("Priority items")}</h2>
            {!needsSetup && (
              <Button variant="text" onClick={() => go("all")} disabled={!data.hasInstallation}>
                {t("Open Health")}
              </Button>
            )}
          </div>

          {needsSetup ? (
            <div className="smh-form-stack">
              <p>
                {t(
                  "Your files remain available. Confirm the game and Mods locations to improve compatibility checks."
                )}
              </p>
              <div className="smh-action-row">
                <Button variant="primary" disabled={scanning} onClick={onSetup}>
                  {t("Review game folders")}
                </Button>
                <small className="guided-hint">
                  {t("Start here to connect your game and Mods.")}
                </small>
              </div>
            </div>
          ) : topAttention.length === 0 ? (
            <div className="smh-notice smh-notice--healthy">
              <strong>{t("Nothing urgent found")}</strong>
              <p>{t("We did not find anything that needs immediate action.")}</p>
            </div>
          ) : (
            <div className="smh-priority-list">
              {topAttention.map((item, idx) => (
                <button
                  key={item.name + "-" + idx}
                  type="button"
                  className="smh-priority-row"
                  onClick={() => go(item.tone === "update" ? "updates" : "all")}
                >
                  <span className="smh-priority-row__copy">
                    <strong>{item.name}</strong>
                    <small>
                      {localizeAttentionCreator(item.creator, t)} ·{" "}
                      {localizeOverviewDetail(item.detail, t)}
                    </small>
                  </span>
                  <StatusBadge tone={item.tone}>
                    {localizeAttentionBadge(item.badge, t)}
                  </StatusBadge>
                  <LineIcon name="chevron-right" size={16} />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="smh-form-stack" style={{ marginTop: 0 }}>
          <aside className="smh-overview-card" aria-label={t("System summary")}>
            <div className="smh-overview-card__head">
              <h2>{t("System summary")}</h2>
              <Button variant="text" onClick={onSetup} disabled={scanning}>
                {t("Manage folders")}
              </Button>
            </div>
            <dl className="smh-facts-compact">
              <div>
                <dt>{t("Scripts")}</dt>
                <dd>{number(data.installation.scriptMods)}</dd>
              </div>
              <div>
                <dt>{t("Packages")}</dt>
                <dd>{number(data.installation.packageFiles)}</dd>
              </div>
              <div>
                <dt>{t("Exact duplicate groups")}</dt>
                <dd>{number(data.installation.exactDuplicates)}</dd>
              </div>
              <div>
                <dt>{t("Unidentified")}</dt>
                <dd>
                  {data.installation.unidentified === null
                    ? "—"
                    : number(data.installation.unidentified)}
                </dd>
              </div>
            </dl>
            <p className="guided-online-status" role="status">
              {data.registryState === "ready"
                ? t("Online checks available")
                : t("Online checks incomplete — local results available.")}
            </p>
          </aside>

          <aside className="guided-checklist" aria-label={t("First steps")}>
            <h2>{t("First steps")}</h2>
            <ol>
              {steps.map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    className={i === next ? "guided-step guided-step--next" : "guided-step"}
                    aria-current={i === next ? "step" : undefined}
                    aria-label={
                      s.label +
                      " " +
                      (s.done
                        ? t("Completed")
                        : s.opened
                          ? t("Opened")
                          : i === next
                            ? t("Next step")
                            : t("Not completed"))
                    }
                    disabled={s.disabled}
                    onClick={s.action}
                  >
                    <span
                      className={
                        s.done
                          ? "guided-step-number guided-step-number--done"
                          : "guided-step-number"
                      }
                      aria-hidden="true"
                    >
                      {s.done ? <LineIcon name="check" size={14} /> : i + 1}
                    </span>
                    <span>
                      {s.label}
                      <small>
                        {s.done
                          ? t("Completed")
                          : s.opened
                            ? t("Opened")
                            : i === next
                              ? t("Next step")
                              : t("Not completed")}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </section>
  );
}
