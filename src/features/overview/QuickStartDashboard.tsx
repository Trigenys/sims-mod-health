import { useState } from "react";
import brandLogo from "../../assets/brand-logo.svg";
import { Button } from "../../components/ui/Button";
import { useI18n } from "../../i18n/i18n";
import type { OverviewSnapshot } from "./overview.types";

type Visit = "review" | "updates";
const key = (session: number | null, kind: Visit) => "smh.first-steps." + session + "." + kind;
export function recordFirstStepsVisit(session: number | null, kind: Visit) {
  if (session === null) return;
  try { localStorage.setItem(key(session, kind), "opened"); } catch { /* optional UI preference */ }
}
function visited(session: number | null, kind: Visit) {
  if (session === null) return false;
  try { return localStorage.getItem(key(session, kind)) === "opened"; } catch { return false; }
}

export function QuickStartDashboard({ data, gameVersion, attention, scanning, onSetup, onScan, onLibrary, onHealth }: {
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
  const scanReady = data.hasInstallation && data.scan.status === "completed" && !data.scan.stale && !data.scan.partial;
  const needsSetup = !gameReady || !data.hasInstallation;
  const review = visited(session, "review");
  const updates = visited(session, "updates");
  const go = (tab: "all" | "updates") => {
    recordFirstStepsVisit(session, tab === "all" ? "review" : "updates");
    setRevision(n => n + 1);
    onHealth(tab);
  };
  const steps = [
    { label: t("Detect The Sims 4"), done: gameReady, opened: false, action: onSetup, disabled: scanning },
    { label: t("Scan your library"), done: scanReady, opened: false, action: needsSetup ? onSetup : onScan, disabled: scanning },
    { label: t("Open health findings"), done: false, opened: review, action: () => go("all"), disabled: !data.hasInstallation || scanning },
    { label: t("Open update preparation"), done: false, opened: updates, action: () => go("updates"), disabled: !data.hasInstallation || scanning }
  ];
  const next = steps.findIndex(s => !s.done && !s.opened);
  return (
    <section className="guided-dashboard" aria-labelledby="guided-overview-title" data-visit-revision={revision}>
      <div className="guided-dashboard__heading">
        <h1 id="guided-overview-title">{t("Overview")}</h1>
        <p>{t("Scan your library and prepare updates.")}</p>
      </div>
      <div className="guided-metrics">
        {[
          { label: t("Game version"), value: gameVersion ?? t("Not detected"), icon: "⌂", action: onSetup, disabled: scanning },
          { label: t("Indexed files"), value: number(data.indexedCount), icon: "▦", action: onLibrary, disabled: !data.hasInstallation },
          { label: t("Needs attention"), value: number(attention), icon: "!", action: () => go("all"), disabled: !data.hasInstallation || scanning },
          { label: t("Updates"), value: data.registryState === "ready" && gameReady ? number(data.healthCounts.updates) : t("Not checked"), icon: "↻", action: () => go("updates"), disabled: !data.hasInstallation || scanning }
        ].map(m => <button key={m.label} type="button" className="guided-metric" aria-label={m.label + " " + m.value} disabled={m.disabled} onClick={m.action}><span aria-hidden="true">{m.icon}</span><div><small>{m.label}</small><strong>{m.value}</strong></div><b aria-hidden="true">›</b></button>)}
      </div>
      <div className="guided-main">
        <div className="guided-hero">
          <div>
            <h2>{needsSetup ? t("Connect your game to get started") : t("Your next step")}</h2>
            <p>{needsSetup ? t("Your files remain available. Confirm the game and Mods locations to improve compatibility checks.") : scanReady ? t("Review findings and prepare compatible updates.") : t("Run a fresh scan to check your current files.")}</p>
            <div className="guided-cta">
              <Button variant="primary" className={next === 0 || next === 1 ? "guided-highlight" : ""} disabled={scanning} onClick={needsSetup ? onSetup : scanReady ? () => go("updates") : onScan}>
                {needsSetup ? t("Review game folders") : scanReady ? t("Prepare updates") : t("Scan my mods")}
              </Button>
              {needsSetup && <small className="guided-hint">{t("Start here to connect your game and Mods.")}</small>}
            </div>
          </div>
          <img src={brandLogo} alt="" aria-hidden="true" />
        </div>
        <aside className="guided-checklist" aria-label={t("First steps")}>
          <h2>{t("First steps")}</h2>
          <ol>{steps.map((s,i) => <li key={i}><button type="button" className={i === next ? "guided-step guided-step--next" : "guided-step"} aria-current={i === next ? "step" : undefined} aria-label={s.label + " " + (s.done ? t("Completed") : s.opened ? t("Opened") : i === next ? t("Next step") : t("Not completed"))} disabled={s.disabled} onClick={s.action}>
            <span className={s.done ? "guided-step-number guided-step-number--done" : "guided-step-number"} aria-hidden="true">{s.done ? "✓" : i+1}</span><span>{s.label}<small>{s.done ? t("Completed") : s.opened ? t("Opened") : i === next ? t("Next step") : t("Not completed")}</small></span>
          </button></li>)}</ol>
        </aside>
      </div>
      <div className="guided-quick-actions" aria-label={t("Quick actions")}>
        <Button onClick={needsSetup ? onSetup : onScan} disabled={scanning}>{t("Scan your library")}</Button>
        <Button onClick={() => go("all")} disabled={!data.hasInstallation || scanning}>{t("Review findings")}</Button>
        <Button onClick={() => go("updates")} disabled={!data.hasInstallation || scanning}>{t("Prepare updates")}</Button>
        <Button variant="text" onClick={onSetup} disabled={scanning}>{t("Restart setup guide")}</Button>
      </div>
      <p className="guided-online-status" role="status">{data.registryState === "ready" ? t("Online checks available") : t("Online checks are incomplete. Your local results are still available.")}</p>
    </section>
  );
}
