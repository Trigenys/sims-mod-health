import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Job = { id: number; filename: string; state: string };
type Request = {
  installationId: number;
  manifestId: number;
  expectedRevision: number;
  inboxId: string;
  inspectionId: string;
  targetPrefix: string;
  completeReplacement: boolean;
};
type Suggestion = {
  jobId: number;
  request: Request | null;
  manifestName: string | null;
  reason: string;
};
type Plan = {
  reviewToken: string;
  blocked: boolean;
  items: { relativePath: string; action: string; reason: string }[];
  ignoredArchiveEntries: string[];
};
type Preview = { index: number; plan: Plan | null; error: string | null };
type Outcome = {
  manifestId: number;
  state: string;
  result: { transactionId: string; changedFiles: number } | null;
  error: string | null;
};

const actions: Record<string, TranslationKey> = {
  add: "Add file",
  replace: "Replace file",
  remove: "Remove obsolete file",
  keep: "Keep file",
  blocked: "Blocked operation"
};

export function BulkReplacementPanel({ jobs }: { jobs: Job[] }) {
  const { t } = useI18n();
  const ready = jobs.filter((j) => j.state === "ready_for_review");
  const [picked, setPicked] = useState<number[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [complete, setComplete] = useState<number[]>([]);
  const [reviewed, setReviewed] = useState<{ request: Request; plan: Plan }[]>([]);
  const [previewErrors, setPreviewErrors] = useState<{ jobId: number; error: string }[]>([]);
  const [sourceConfirmed, setSourceConfirmed] = useState(false);
  const [gameClosed, setGameClosed] = useState(false);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [rescanState, setRescanState] = useState<"running" | "completed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);

  const validPicked = picked.filter((id) => ready.some((j) => j.id === id));
  const filename = (id: number) => jobs.find((j) => j.id === id)?.filename ?? String(id);

  function invalidate() {
    setReviewed([]);
    setPreviewErrors([]);
    setSourceConfirmed(false);
    setGameClosed(false);
    setOutcomes([]);
  }

  async function match() {
    setBusy(true);
    setMessage(null);
    invalidate();
    setSuggestions([]);
    setSelected([]);
    setComplete([]);
    try {
      const inventory = await invoke<{ installationId: number | null }>("get_local_library_snapshot");
      if (inventory.installationId == null) throw new Error("no installation");
      setSuggestions(
        await invoke<Suggestion[]>("suggest_bulk_replacements", {
          installationId: inventory.installationId,
          jobIds: validPicked
        })
      );
    } catch {
      setMessage("Bulk matching unavailable — refresh and retry");
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    const rows = suggestions.filter((s) => s.request && selected.includes(s.jobId));
    const requests = rows.map((s) => ({
      ...s.request!,
      completeReplacement: complete.includes(s.jobId)
    }));
    setBusy(true);
    setMessage(null);
    invalidate();
    try {
      const results = await invoke<Preview[]>("preview_bulk_replacements", { requests });
      const accepted: { request: Request; plan: Plan }[] = [];
      const errors: { jobId: number; error: string }[] = [];
      for (const result of results) {
        const row = rows[result.index];
        if (!row) throw new Error("invalid preview index");
        if (result.plan) accepted.push({ request: requests[result.index], plan: result.plan });
        else errors.push({ jobId: row.jobId, error: result.error ?? "unknown" });
      }
      if (
        results.length !== requests.length ||
        new Set(results.map((r) => r.index)).size !== requests.length
      ) {
        throw new Error("invalid preview count");
      }
      setReviewed(accepted);
      setPreviewErrors(errors);
    } catch {
      setMessage("Bulk preview unavailable — review selected associations");
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    if (
      !sourceConfirmed ||
      !gameClosed ||
      reviewed.length !== selected.length ||
      reviewed.some((r) => r.plan.blocked)
    ) {
      return;
    }
    setBusy(true);
    setMessage(null);
    setOutcomes([]);
    try {
      setRescanState(null);
      const results = await invoke<Outcome[]>("install_bulk_replacements", {
        requests: reviewed.map((r) => ({
          plan: r.request,
          reviewToken: r.plan.reviewToken,
          confirmedSourceAndDependencies: true,
          confirmedGameClosed: true
        }))
      });
      setOutcomes(results);
      if (results.some((result) => result.state === "installed")) {
        setRescanState("running");
        try {
          const scan = await invoke<{ status: string }>("rescan_updated_installation", {
            installationId: reviewed[0].request.installationId
          });
          setRescanState(scan.status === "completed" ? "completed" : "failed");
        } catch {
          setRescanState("failed");
        }
      }
    } catch {
      setMessage("Bulk installation stopped — review plans and recovery");
    } finally {
      setReviewed([]);
      setSuggestions([]);
      setSelected([]);
      setComplete([]);
      setPicked([]);
      setSourceConfirmed(false);
      setGameClosed(false);
      setBusy(false);
    }
  }

  const canInstall =
    reviewed.length > 0 &&
    reviewed.length === selected.length &&
    previewErrors.length === 0 &&
    !reviewed.some((r) => r.plan.blocked) &&
    sourceConfirmed &&
    gameClosed;

  return (
    <section className="smh-form-stack" aria-label={t("Review multiple replacements")}>
      <div className="panel-header">
        <div>
          <h3>{t("Review multiple replacements")}</h3>
          <p>
            {t("Suggestions use saved ownership and matching paths, not proof of compatibility. Confirm each association.")}
          </p>
        </div>
        <Button
          variant="secondary"
          disabled={busy || ready.length === 0}
          onClick={() => {
            setPicked(ready.slice(0, 100).map((j) => j.id));
            setSuggestions([]);
            setSelected([]);
            invalidate();
          }}
        >
          {t("Select up to 100 prepared archives")}
        </Button>
      </div>

      {message && (
        <p className="smh-notice smh-notice--danger" role="alert">
          {t(message)}
        </p>
      )}

      {ready.length > 0 && (
        <ul className="smh-stack-list">
          {ready.map((job) => (
            <li key={job.id} className="smh-queue-item">
              <label className="smh-check-row smh-queue-item__main">
                <input
                  type="checkbox"
                  checked={picked.includes(job.id)}
                  disabled={busy || (!picked.includes(job.id) && picked.length >= 100)}
                  onChange={(event) => {
                    setPicked((old) =>
                      event.target.checked ? [...old, job.id] : old.filter((id) => id !== job.id)
                    );
                    setSuggestions([]);
                    setSelected([]);
                    invalidate();
                  }}
                />
                <strong>{job.filename}</strong>
              </label>
              <StatusBadge tone="update">{t("Ready for review — not installed")}</StatusBadge>
            </li>
          ))}
        </ul>
      )}

      <div className="smh-action-row">
        <Button variant="secondary" disabled={busy || validPicked.length === 0} onClick={() => void match()}>
          {t("Suggest matching mods")}
        </Button>
        {suggestions.length > 0 && (
          <Button variant="primary" disabled={busy || selected.length === 0} onClick={() => void preview()}>
            {t("Preview selected replacements")}
          </Button>
        )}
      </div>

      {suggestions.length > 0 && (
        <ul className="smh-stack-list">
          {suggestions.map((s) => (
            <li key={s.jobId} className="smh-queue-item">
              <div className="smh-queue-item__main">
                <strong>{filename(s.jobId)}</strong>
                {s.request ? (
                  <>
                    <label className="smh-check-row">
                      <input
                        type="checkbox"
                        checked={selected.includes(s.jobId)}
                        disabled={busy}
                        onChange={(e) => {
                          setSelected((old) =>
                            e.target.checked ? [...old, s.jobId] : old.filter((id) => id !== s.jobId)
                          );
                          invalidate();
                        }}
                      />
                      <span>{s.manifestName}</span>
                    </label>
                    {s.request.targetPrefix && <code>{s.request.targetPrefix}</code>}
                    <label className="smh-check-row">
                      <input
                        type="checkbox"
                        disabled={busy || !selected.includes(s.jobId)}
                        checked={complete.includes(s.jobId)}
                        onChange={(e) => {
                          setComplete((old) =>
                            e.target.checked ? [...old, s.jobId] : old.filter((id) => id !== s.jobId)
                          );
                          invalidate();
                        }}
                      />
                      <span>{t("I verified this archive is a complete replacement for the selected mod")}</span>
                    </label>
                  </>
                ) : (
                  <small>
                    {t(
                      s.reason === "inspection_unavailable"
                        ? "Archive inspection failed"
                        : "No unique ownership match — review individually"
                    )}
                  </small>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {previewErrors.map((e) => (
        <p className="smh-notice smh-notice--danger" role="alert" key={e.jobId}>
          {filename(e.jobId)}: <code>{e.error}</code>
        </p>
      ))}

      {reviewed.map(({ request, plan }) => (
        <details key={request.manifestId} className="smh-recovery-accordion">
          <summary>
            {suggestions.find((s) => s.request?.manifestId === request.manifestId)?.manifestName} —{" "}
            {t(plan.blocked ? "Plan contains blocked operations" : "Plan prepared — live validation still required")}
          </summary>
          <ul className="smh-stack-list">
            {plan.items.map((i) => (
              <li key={i.relativePath} className="smh-queue-item">
                <div className="smh-queue-item__main">
                  <code>{i.relativePath}</code>
                  <small>{i.reason}</small>
                </div>
                <StatusBadge tone={i.action === "blocked" ? "danger" : "update"}>
                  {t(actions[i.action] ?? "Unknown")}
                </StatusBadge>
              </li>
            ))}
          </ul>
          {plan.ignoredArchiveEntries.length > 0 && (
            <p>
              {t("Ignored archive entries")}: {plan.ignoredArchiveEntries.join(", ")}
            </p>
          )}
        </details>
      ))}

      {reviewed.length > 0 && (
        <div className="smh-form-stack">
          <label className="smh-check-row">
            <input
              type="checkbox"
              checked={sourceConfirmed}
              disabled={busy}
              onChange={(e) => setSourceConfirmed(e.target.checked)}
            />
            <span>{t("I reviewed all selected plans, sources, versions and dependencies")}</span>
          </label>
          <label className="smh-check-row">
            <input
              type="checkbox"
              checked={gameClosed}
              disabled={busy}
              onChange={(e) => setGameClosed(e.target.checked)}
            />
            <span>{t("The game is closed and will remain closed")}</span>
          </label>
          <div className="smh-action-row">
            <Button variant="primary" disabled={busy || !canInstall} onClick={() => void install()}>
              {t("Install reviewed replacements")} ({reviewed.length})
            </Button>
          </div>
        </div>
      )}

      {outcomes.length > 0 && (
        <div className="smh-notice smh-notice--healthy" role="status">
          {rescanState && (
            <p>
              {t(
                rescanState === "completed"
                  ? "Inventory refreshed"
                  : rescanState === "running"
                    ? "Refreshing inventory"
                    : "Files installed — inventory refresh failed, rescan manually"
              )}
            </p>
          )}
          <p>
            {outcomes.filter((o) => o.state === "installed").length} / {outcomes.length}{" "}
            {t("Files installed — rescan before the next update")}
          </p>
          <ul className="smh-stack-list">
            {outcomes.map((o) => (
              <li key={o.manifestId} className="smh-queue-item">
                <code>{o.manifestId}</code>
                <span>
                  {t(
                    o.state === "installed"
                      ? "Installed"
                      : o.state === "not_attempted"
                        ? "Not attempted"
                        : "Installation not completed — review again"
                  )}
                </span>
                {o.result && <code>{o.result.transactionId}</code>}
                {o.error && <code>{o.error}</code>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
