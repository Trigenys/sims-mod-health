import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AssistedSourcesPanel } from "./AssistedSourcesPanel";
import { RecommendedDownloadPanel } from "./RecommendedDownloadPanel";
import { BulkReplacementPanel } from "./BulkReplacementPanel";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Candidate = { filename: string; sizeBytes: number; modifiedMs: number };
type Entry = { id: string; filename: string; sizeBytes: number; sha256: string; integrity: string };
type PreparedInspection = { members: { relativePath: string }[]; ignored: string[] };
type QueueJob = {
  id: number;
  filename: string;
  sourceKind: string;
  state: string;
  attempts: number;
  inboxId: string | null;
  inspectionId: string | null;
  error: string | null;
  targetPatch?: string | null;
};
type Snapshot = {
  downloadsRoot: string | null;
  candidates: Candidate[];
  staged: Entry[];
  truncated: boolean;
};

type PipelineStage = "needs_update" | "downloads" | "prepare" | "install";

const stateLabels: Record<string, TranslationKey> = {
  queued: "Queued",
  running: "Preparing",
  ready_for_review: "Ready for review — not installed",
  failed: "Preparation failed",
  paused: "Paused"
};

export function DownloadInboxPanel({
  updateCount = 0,
  children
}: {
  updateCount?: number;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const [stage, setStage] = useState<PipelineStage>("needs_update");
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
    const timer = window.setInterval(() => {
      void readQueue();
    }, 2500);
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
      setDetails((old) => ({ ...old, [jobId]: result }));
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
        requests: snapshot.candidates.filter((file) => selected.includes(file.filename))
      });
      setSelected([]);
      await readQueue();
      setStage("prepare");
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
      await invoke("enqueue_bulk_staged", { inboxIds: snapshot.staged.map((entry) => entry.id) });
      await readQueue();
    } catch {
      setError("Archive inspection failed");
    } finally {
      setBusy(false);
    }
  }

  const readyCount = jobs.filter((job) => job.state === "ready_for_review").length;
  const activePrepareCount = jobs.filter(
    (job) => job.state === "queued" || job.state === "running" || job.state === "paused"
  ).length;

  return (
    <section className="smh-updates-pipeline" aria-label={t("Update workflow")}>
      <nav className="smh-stepper" aria-label={t("Update workflow")}>
        <button
          type="button"
          className={stage === "needs_update" ? "smh-step-btn smh-step-btn--active" : "smh-step-btn"}
          aria-pressed={stage === "needs_update"}
          onClick={() => setStage("needs_update")}
        >
          <span>{t("1. Needs update")}</span>
          {updateCount > 0 && <span className="smh-step-btn__badge">{updateCount}</span>}
        </button>

        <button
          type="button"
          className={stage === "downloads" ? "smh-step-btn smh-step-btn--active" : "smh-step-btn"}
          aria-pressed={stage === "downloads"}
          onClick={() => setStage("downloads")}
        >
          <span>{t("2. Downloads & inbox")}</span>
          {snapshot && snapshot.candidates.length > 0 && (
            <span className="smh-step-btn__badge">{snapshot.candidates.length}</span>
          )}
        </button>

        <button
          type="button"
          className={stage === "prepare" ? "smh-step-btn smh-step-btn--active" : "smh-step-btn"}
          aria-pressed={stage === "prepare"}
          onClick={() => setStage("prepare")}
        >
          <span>{t("3. Prepare & inspect")}</span>
          {activePrepareCount > 0 && <span className="smh-step-btn__badge">{activePrepareCount}</span>}
        </button>

        <button
          type="button"
          className={stage === "install" ? "smh-step-btn smh-step-btn--active" : "smh-step-btn"}
          aria-pressed={stage === "install"}
          onClick={() => setStage("install")}
        >
          <span>{t("4. Ready to install")}</span>
          {readyCount > 0 && <span className="smh-step-btn__badge">{readyCount}</span>}
        </button>
      </nav>

      <div className="smh-pipeline-body">
        {stage === "needs_update" && children}

        {stage === "downloads" && (
          <div className="smh-form-stack">
            <div className="panel-header">
              <div>
                <h3>{t("Download inbox")}</h3>
                <p>
                  {t("Find completed mod downloads and prepare copies. Nothing is installed or deleted yet.")}
                </p>
              </div>
              <Button variant="secondary" disabled={busy} onClick={() => void refresh()}>
                {t("Find downloads")}
              </Button>
            </div>

            {error && (
              <p className="smh-notice smh-notice--danger" role="alert">
                {t(error)}
              </p>
            )}

            {snapshot && (
              <div className="smh-form-stack">
                <p>
                  <code>{snapshot.downloadsRoot ?? t("Downloads folder unavailable")}</code>
                </p>
                {snapshot.truncated && (
                  <p className="smh-notice" role="status">
                    {t("Inbox scan limit reached")}
                  </p>
                )}
                {snapshot.candidates.length === 0 ? (
                  <p>{t("No supported downloads found")}</p>
                ) : (
                  <>
                    <div className="smh-action-row">
                      <label className="smh-check-row">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={selected.length === snapshot.candidates.length}
                          onChange={(event) =>
                            setSelected(
                              event.target.checked ? snapshot.candidates.map((file) => file.filename) : []
                            )
                          }
                        />
                        <span>{t("Select all downloads")}</span>
                      </label>
                      <Button
                        variant="primary"
                        disabled={busy || selected.length === 0 || selected.length > 500}
                        onClick={() => void importSelected()}
                      >
                        {t("Queue selected downloads")} ({selected.length})
                      </Button>
                    </div>
                    <ul className="smh-stack-list">
                      {snapshot.candidates.map((file) => (
                        <li key={file.filename} className="smh-queue-item">
                          <label className="smh-check-row smh-queue-item__main">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={selected.includes(file.filename)}
                              onChange={(event) =>
                                setSelected((old) =>
                                  event.target.checked
                                    ? [...old, file.filename]
                                    : old.filter((name) => name !== file.filename)
                                )
                              }
                            />
                            <strong>{file.filename}</strong>
                          </label>
                          <span className="smh-file-row__meta">
                            {(file.sizeBytes / 1048576).toFixed(2)} {t("MiB")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            <hr />
            <RecommendedDownloadPanel onQueued={readQueue} />
            <hr />
            <AssistedSourcesPanel />
          </div>
        )}

        {stage === "prepare" && (
          <div className="smh-form-stack">
            <div className="panel-header">
              <div>
                <h3>{t("Preparation queue")}</h3>
                <p role="status" aria-live="polite">
                  {readyCount} / {jobs.length} {t("Ready for review — not installed")}
                </p>
              </div>
              <div className="smh-action-row">
                {snapshot && snapshot.staged.length > 0 && (
                  <Button
                    variant="secondary"
                    disabled={busy || snapshot.staged.length > 500}
                    onClick={() => void inspectPrepared()}
                  >
                    {t("Queue prepared downloads for inspection")}
                  </Button>
                )}
                <Button
                  variant="primary"
                  disabled={
                    running ||
                    queueError ||
                    jobs.some((job) => job.state === "running") ||
                    !jobs.some((job) => job.state === "queued")
                  }
                  onClick={() => void runQueue()}
                >
                  {t("Run preparation queue")}
                </Button>
              </div>
            </div>

            {queueError && (
              <p className="smh-notice smh-notice--danger" role="alert">
                {t("Could not read the preparation queue")}
              </p>
            )}

            <ul className="smh-stack-list">
              {jobs.map((job) => (
                <li key={job.id} className="smh-queue-item">
                  <div className="smh-queue-item__main">
                    <strong>{job.filename}</strong>
                    {job.targetPatch && (
                      <small>
                        {t("Target patch")}: {job.targetPatch}
                      </small>
                    )}
                    {job.error && <code>{job.error}</code>}
                    {details[job.id] && (
                      <details open>
                        <summary>
                          {details[job.id].members.length} {t("Mod files")}
                        </summary>
                        <ul>
                          {details[job.id].members.map((member) => (
                            <li key={member.relativePath}>{member.relativePath}</li>
                          ))}
                        </ul>
                        {details[job.id].ignored.length > 0 && (
                          <p>
                            {t("Ignored archive entries")}: {details[job.id].ignored.join(", ")}
                          </p>
                        )}
                      </details>
                    )}
                  </div>
                  <div className="smh-queue-item__actions">
                    <StatusBadge
                      tone={
                        job.state === "failed"
                          ? "danger"
                          : job.state === "ready_for_review"
                            ? "healthy"
                            : "update"
                      }
                    >
                      {t(stateLabels[job.state] ?? "Unknown")}
                    </StatusBadge>
                    {job.state === "queued" && (
                      <Button variant="secondary" onClick={() => void changeJob(job.id, "pause")}>
                        {t("Pause")}
                      </Button>
                    )}
                    {job.state === "paused" && (
                      <Button variant="secondary" onClick={() => void changeJob(job.id, "resume")}>
                        {t("Resume")}
                      </Button>
                    )}
                    {job.state === "failed" && (
                      <Button variant="secondary" onClick={() => void changeJob(job.id, "retry")}>
                        {t("Retry")}
                      </Button>
                    )}
                    {job.state === "ready_for_review" && (
                      <Button variant="secondary" onClick={() => void showInspection(job.id)}>
                        {t("Review inspected files")}
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {stage === "install" && <BulkReplacementPanel jobs={jobs} />}
      </div>
    </section>
  );
}
