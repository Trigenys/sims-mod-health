import { useEffect, useState } from "react";
import { AssistedSourcesPanel } from "./AssistedSourcesPanel";
import { RecommendedDownloadPanel } from "./RecommendedDownloadPanel";
import { BulkReplacementPanel } from "./BulkReplacementPanel";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Candidate = { filename: string; sizeBytes: number; modifiedMs: number };
type Entry = { id: string; filename: string; sizeBytes: number; sha256: string; integrity: string };
type PreparedInspection = { members: { relativePath: string }[]; ignored: string[] };
type QueueJob = { id: number; filename: string; sourceKind: string; state: string; attempts: number; inboxId: string | null; inspectionId: string | null; error: string | null; targetPatch?: string | null };
const stateLabels: Record<string, TranslationKey> = {
  queued: "Queued", running: "Preparing", ready_for_review: "Ready for review — not installed",
  failed: "Preparation failed", paused: "Paused"
};
type Snapshot = { downloadsRoot: string | null; candidates: Candidate[]; staged: Entry[]; truncated: boolean };

export function DownloadInboxPanel() {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const [error, setError] = useState<TranslationKey | null>(null);
  const [jobs, setJobs] = useState<QueueJob[]>([]);
  const [running, setRunning] = useState(false);
  const [queueError, setQueueError] = useState(false);
  const [details, setDetails] = useState<Record<number, PreparedInspection>>({});

  async function refresh() {
    setBusy(true);
    setError(null);
    try {
      setSnapshot(await invoke<Snapshot>("list_download_inbox"));
      setSelected([]);
    } catch {
      setError("Could not read the download inbox");
    } finally {
      setBusy(false);
    }
  }

  async function readQueue() {
    try {
      setJobs(await invoke<QueueJob[]>("list_bulk_preparation"));
      setQueueError(false);
    } catch {
      setQueueError(true);
    }
  }

  useEffect(() => {
    void readQueue();
    const timer = window.setInterval(() => { void readQueue(); }, 2000);
    return () => window.clearInterval(timer);
  }, []);

  async function runQueue() {
    setRunning(true);
    setError(null);
    try {
      await invoke("run_bulk_preparation");
    } catch {
      setError("Queue execution unavailable — refresh and retry");
    } finally {
      setRunning(false);
      await readQueue();
    }
  }

  async function showInspection(jobId: number) {
    try {
      const result = await invoke<PreparedInspection>("get_bulk_preparation_inspection", { jobId });
      setDetails(old => ({ ...old, [jobId]: result }));
    } catch {
      setError("Archive inspection failed");
    }
  }

  async function changeJob(jobId: number, action: "pause" | "resume" | "retry") {
    try {
      await invoke("change_bulk_preparation", { jobId, action });
      await readQueue();
    } catch {
      setError("Queue execution unavailable — refresh and retry");
    }
  }

  async function importSelected() {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("enqueue_bulk_manual", {
        requests: snapshot.candidates.filter(file => selected.includes(file.filename))
      });
      setSelected([]);
      await readQueue();
    } catch {
      setError("Could not prepare the selected downloads");
    } finally {
      setBusy(false);
    }
  }

  async function inspectPrepared() {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("enqueue_bulk_staged", { inboxIds: snapshot.staged.map(entry => entry.id) });
      await readQueue();
    } catch {
      setError("Archive inspection failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <Panel className="detail-section">
      <h2>{t("Download inbox")}</h2>
      <p>{t("Find completed mod downloads and prepare copies. Nothing is installed or deleted yet.")}</p>
      <Button disabled={busy} onClick={() => void refresh()}>{t("Find downloads")}</Button>
      {error && <p role="alert">{t(error)}</p>}
      {snapshot && (
        <>
          <p>{snapshot.downloadsRoot ?? t("Downloads folder unavailable")}</p>
          {snapshot.truncated && <p role="status">{t("Inbox scan limit reached")}</p>}
          {snapshot.candidates.length === 0 && <p>{t("No supported downloads found")}</p>}
          {snapshot.candidates.length > 0 && (
            <>
              <label>
                <input type="checkbox" disabled={busy}
                  checked={selected.length === snapshot.candidates.length}
                  onChange={event => setSelected(event.target.checked ? snapshot.candidates.map(file => file.filename) : [])} />
                {t("Select all downloads")}
              </label>
              <ul className="file-list">
                {snapshot.candidates.map(file => (
                  <li key={file.filename}>
                    <label>
                      <input type="checkbox" disabled={busy} checked={selected.includes(file.filename)}
                        onChange={event => setSelected(old => event.target.checked ? [...old, file.filename] : old.filter(name => name !== file.filename))} />
                      {file.filename}
                    </label>
                    <span>{(file.sizeBytes / 1048576).toFixed(2)} {t("MiB")}</span>
                  </li>
                ))}
              </ul>
              <Button variant="primary" disabled={busy || selected.length === 0 || selected.length > 500}
                onClick={() => void importSelected()}>{t("Queue selected downloads")} ({selected.length})</Button>
            </>
          )}
          <h3>{t("Prepared downloads")}</h3>
          <Button disabled={busy || snapshot.staged.length === 0 || snapshot.staged.length > 500} onClick={() => void inspectPrepared()}>{t("Queue prepared downloads for inspection")}</Button>
          <ul className="file-list">
            {snapshot.staged.map(entry => (
              <li key={entry.id}>
                <span>{entry.filename}</span>
                <span>{t(stateLabels[jobs.find(job => job.inboxId === entry.id)?.state ?? ""] ?? "Awaiting archive inspection")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>{t("Preparation queue")}</h3>
      {queueError && <p role="alert">{t("Could not read the preparation queue")}</p>}
      <Button disabled={running || queueError || jobs.some(job => job.state === "running") || !jobs.some(job => job.state === "queued")} onClick={() => void runQueue()}>{t("Run preparation queue")}</Button>
      <p role="status" aria-live="polite">{jobs.filter(job => job.state === "ready_for_review").length} / {jobs.length} {t("Ready for review — not installed")}</p>
      <ul className="file-list">
        {jobs.map(job => (
          <li key={job.id}>
            <span>{job.filename}</span>
            {job.targetPatch && <small>{t("Target patch")}: {job.targetPatch}</small>}
            <span>{t(stateLabels[job.state] ?? "Unknown")}</span>
            {job.error && <code>{job.error}</code>}
            {job.state === "queued" && <Button onClick={() => void changeJob(job.id, "pause")}>{t("Pause")}</Button>}
            {job.state === "paused" && <Button onClick={() => void changeJob(job.id, "resume")}>{t("Resume")}</Button>}
            {job.state === "failed" && <Button onClick={() => void changeJob(job.id, "retry")}>{t("Retry")}</Button>}
            {job.state === "ready_for_review" && <Button onClick={() => void showInspection(job.id)}>{t("Review inspected files")}</Button>}
            {details[job.id] && (
              <details open>
                <summary>{details[job.id].members.length} {t("Mod files")}</summary>
                <ul>{details[job.id].members.map(member => <li key={member.relativePath}>{member.relativePath}</li>)}</ul>
                {details[job.id].ignored.length > 0 && <p>{t("Ignored archive entries")}: {details[job.id].ignored.join(", ")}</p>}
              </details>
            )}
          </li>
        ))}
      </ul>

    </Panel>
    <RecommendedDownloadPanel onQueued={readQueue} />
    <AssistedSourcesPanel />
    <BulkReplacementPanel jobs={jobs} />
    </>
  );
}
