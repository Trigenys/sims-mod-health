import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import brandLogo from "../../assets/brand-logo.svg";
import { Button } from "../../components/ui/Button";
import { useI18n } from "../../i18n/i18n";
import { overviewGateway, type OverviewGateway } from "../overview/overview.gateway";
import type { OverviewSnapshot, ScanProgress } from "../overview/overview.types";
import { SimsSetupPanel } from "./SimsSetupPanel";
import { setupGateway, type SetupGateway } from "./setup.gateway";

export const onboardingKey = "smh.onboarding.v1";
export function onboardingSeen() {
  try { return localStorage.getItem(onboardingKey) === "seen"; } catch { return false; }
}
export function markOnboardingSeen() {
  try { localStorage.setItem(onboardingKey, "seen"); } catch { /* optional UI preference */ }
}

export type DurableOnboardingState = { seen: boolean; configured: boolean; needsRepair: boolean };
export async function loadDurableOnboarding(): Promise<DurableOnboardingState> {
  return invoke<DurableOnboardingState>("get_onboarding_state");
}
export function initialGuideStep(state: DurableOnboardingState, legacySeen = false): 1 | 2 | null {
  if (state.needsRepair) return 2;
  return state.seen || state.configured || legacySeen ? null : 1;
}
export async function persistOnboardingSeen() {
  if (isTauri()) await invoke("mark_onboarding_seen");
  markOnboardingSeen();
}

export function Onboarding({ onClose, onFinish, gateway = overviewGateway, setup = setupGateway, initialStep = 1 }: {
  onClose: () => void;
  onFinish: (destination: "Overview" | "Health" | "Updates") => void;
  gateway?: OverviewGateway;
  setup?: SetupGateway;
  initialStep?: 1 | 2;
}) {
  const { t, locale } = useI18n();
  const number = (value: number) => value.toLocaleString(locale === "fr" ? "fr-FR" : "en-US");
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<number>(initialStep);
  const [snapshot, setSnapshot] = useState<OverviewSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [setupBusy, setSetupBusy] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  useEffect(() => {
    if (step !== 2) return;
    let active = true;
    let stop: (() => void) | undefined;
    gateway.subscribeProgress(p => { if (active) setProgress(p); }).then(fn => { if (active) stop = fn; else fn(); }).catch(() => undefined);
    return () => { active = false; stop?.(); };
  }, [step, gateway]);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);
  const start = async () => {
    setBusy(true); setError(false);
    try {
      const current = await gateway.load();
      setSnapshot(current);
      // A completed, versioned inventory does not need to be scanned again just for a tour.
      setStep(current.hasInstallation && current.gameVersion && current.scan.status === "completed" && !current.scan.stale && !current.scan.partial ? 3 : 2);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const scanned = async () => {
    const current = await gateway.load();
    if (!current.hasInstallation || current.scan.status !== "completed") {
      throw new Error(t("The scan has not completed yet."));
    }
    setSnapshot(current);
    setSetupBusy(false);
    setStep(3);
  };
  return (
    <dialog ref={dialog} className="onboarding-dialog" aria-labelledby="onboarding-title"
      onCancel={(event) => { event.preventDefault(); if (!busy && (step !== 2 || !setupBusy)) onClose(); }}>
      <header className="onboarding-header">
        <strong>{t("Step {{step}} of 4", { step })}</strong>
        <div className="onboarding-dots" aria-hidden="true">{[1,2,3,4].map(n => <span key={n} className={n <= step ? "done" : ""} />)}</div>
        <Button variant="text" disabled={busy || (step === 2 && setupBusy)} aria-label={t("Close guide")} onClick={onClose}>×</Button>
      </header>
      {step === 1 && <div className="onboarding-welcome">
        <div className="onboarding-art" aria-hidden="true"><img src={brandLogo} alt="" /><svg className="onboarding-folder" viewBox="0 0 160 110" aria-hidden="true"><path d="M12 20Q12 10 22 10H60L75 24H138Q148 24 148 34V93Q148 103 138 103H22Q12 103 12 93Z" fill="#70c8a4"/><path d="M20 34H143Q154 34 150 45L138 96Q136 103 126 103H22Q12 103 14 92L20 34Z" fill="#b3ebd5"/><path d="M81 47L95 67L81 86L67 67Z" fill="#37ad83"/><path d="M81 47L81 67L67 67Z" fill="#8bd9b7"/></svg></div>
        <div>
          <h1 id="onboarding-title">{t("Welcome to Sims Mod Health")}</h1>
          <p>{t("Connect your game, scan your files and prepare mod updates.")}</p>
          <ul className="onboarding-benefits">
            <li><span aria-hidden="true">⌂</span>{t("Detect The Sims 4")}</li>
            <li><span aria-hidden="true">▦</span>{t("Scan your library")}</li>
            <li><span aria-hidden="true">↻</span>{t("Prepare updates")}</li>
          </ul>
          {error && <p role="alert">{t("Could not load your library. Try again.")}</p>}
          <div className="onboarding-actions"><Button variant="primary" disabled={busy} onClick={() => void start()}>{busy ? t("Detecting…") : t("Get started")}</Button><Button disabled={busy} onClick={onClose}>{t("Skip for now")}</Button></div>
        </div>
      </div>}
      {step === 2 && <div>
        <h1 id="onboarding-title">{t("Connect and scan")}</h1>
        <SimsSetupPanel compact gateway={setup} onScanComplete={scanned} onBusyChange={setSetupBusy} />
        {setupBusy && progress && <p className="onboarding-scan-progress" role="status">{t("{{seen}} seen · {{hashed}} hashed · {{skipped}} unchanged", { seen: progress.filesSeen, hashed: progress.filesHashed, skipped: progress.filesSkipped })}</p>}
        <Button variant="text" disabled={setupBusy} onClick={onClose}>{t("Skip for now")}</Button>
      </div>}
      {step === 3 && snapshot && <div>
        <h1 id="onboarding-title">{t("Your library is ready to review")}</h1>
        <div className="onboarding-metrics">
          <div><small>{t("Indexed files")}</small><strong>{number(snapshot.indexedCount)}</strong></div>
          <div><small>{t("Needs attention")}</small><strong>{number(snapshot.attentionCount)}</strong></div>
          <div><small>{t("Game version")}</small><strong>{snapshot.gameVersion ?? t("Not detected")}</strong></div>
        </div>
        <p>{snapshot.registryState === "ready" ? t("Review the findings before changing any files.") : t("Online checks are incomplete. Your local results are still available.")}</p>
        <div className="onboarding-actions"><Button variant="primary" onClick={() => setStep(4)}>{t("Continue guide")}</Button><Button onClick={() => onFinish("Health")}>{t("Review findings")}</Button></div>
      </div>}
      {step === 4 && <div>
        <h1 id="onboarding-title">{t("Choose your next action")}</h1>
        <p>{t("Review problems or prepare compatible updates. Nothing is replaced without your confirmation.")}</p>
        <div className="onboarding-next">
          <Button variant="primary" onClick={() => onFinish("Updates")}>{t("Prepare updates")}</Button>
          <Button onClick={() => onFinish("Health")}>{t("Review findings")}</Button>
          <Button variant="text" onClick={() => onFinish("Overview")}>{t("Back to overview")}</Button>
        </div>
      </div>}
    </dialog>
  );
}
