import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useI18n, type TranslationKey } from "../../i18n/i18n";
import type { LibraryItem } from "./library.fixture";
import type { LocalLibrarySnapshot } from "./library.gateway";

type Role = "exclusive" | "shared" | "preserve";
type Member = { relativePath: string; sha256: string; role: Role; indexMatches: boolean };
type Manifest = { id: number; installationId: number; revision: number; name: string; members: Member[] };
type ReadyJob = { id: number; filename: string; state: string; inboxId: string | null; inspectionId: string | null };
type Rehearsal = { changedFiles: number; preservedFiles: number; copiedBytes: number; transactionId: string; sandboxRemoved: boolean };
type Action = "add" | "replace" | "remove" | "keep" | "blocked";
type InstallResult = { transactionId: string; changedFiles: number; rescanRequired: boolean };
type Plan = { reviewToken: string; items: { relativePath: string; action: Action; reason: string }[]; ignoredArchiveEntries: string[]; blocked: boolean; requiresLiveValidation: boolean };

const roleLabels: Record<Role, TranslationKey> = {
  exclusive: "Exclusive mod file",
  shared: "Shared dependency",
  preserve: "Preserve file"
};
const actionLabels: Record<Action, TranslationKey> = {
  add: "Add file",
  replace: "Replace file",
  remove: "Remove obsolete file",
  keep: "Keep file",
  blocked: "Blocked operation"
};
const reasonLabels: Record<string, TranslationKey> = {
  stale_old_member: "File changed since ownership review",
  protected_member: "Protected or shared file",
  same_content: "Identical content",
  case_or_path_alias: "Path alias requires review",
  exclusive_member: "Reviewed exclusive file",
  unowned_collision: "Collision with an unowned file",
  new_member: "New mod file",
  reviewed_complete_replacement: "Confirmed complete replacement",
  replacement_completeness_unconfirmed: "Completeness not confirmed",
  script_path_too_deep: "Script would be nested too deeply",
  file_directory_collision: "File and folder collision"
};

export function UpdateReviewPanel({ item }: { item: LibraryItem }) {
  const { t } = useI18n();
  const [inventory, setInventory] = useState<LocalLibrarySnapshot | null>(null);
  const [manifests, setManifests] = useState<Manifest[]>([]);
  const [jobs, setJobs] = useState<ReadyJob[]>([]);
  const [selected, setSelected] = useState<Record<number, Role>>({});
  const [manifestId, setManifestId] = useState<number | null>(null);
  const [name, setName] = useState(item.canonicalName);
  const [query, setQuery] = useState("");
  const [jobId, setJobId] = useState("");
  const [prefix, setPrefix] = useState("");
  const [complete, setComplete] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [rehearsal, setRehearsal] = useState<Rehearsal | null>(null);
  const [sourceConfirmed, setSourceConfirmed] = useState(false);
  const [closedConfirmed, setClosedConfirmed] = useState(false);
  const [installed, setInstalled] = useState<InstallResult | null>(null);
  const [rescanState, setRescanState] = useState<"running" | "completed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);
  const [failed, setFailed] = useState(false);

  const current = manifests.find((m) => m.id === manifestId);
  const installationId = inventory?.installationId;
  const eligible = (inventory?.items ?? []).filter(
    (f) => f.enabled && ["package", "ts4script"].includes(f.fileKind) && /^[a-f0-9]{64}$/.test(f.sha256 ?? "")
  );
  const chosen = eligible.filter((f) => selected[f.id]);
  const chosenIds = new Set(chosen.map((f) => f.id));
  const staleMembers =
    current?.members.filter(
      (m) => !eligible.some((f) => f.relativePath === m.relativePath && f.sha256 === m.sha256)
    ) ?? [];
  const visible = [
    ...chosen,
    ...eligible
      .filter(
        (f) =>
          !chosenIds.has(f.id) &&
          query.trim() !== "" &&
          f.relativePath.toLowerCase().includes(query.trim().toLowerCase())
      )
      .slice(0, 300)
  ];

  function invalidate() {
    setPlan(null);
    setRehearsal(null);
    setConfirmed(false);
    setSourceConfirmed(false);
    setClosedConfirmed(false);
  }
  function report(error: TranslationKey) {
    setFailed(true);
    setMessage(error);
  }

  async function load() {
    setBusy(true);
    setMessage(null);
    setFailed(false);
    invalidate();
    try {
      const local = await invoke<LocalLibrarySnapshot>("get_local_library_snapshot");
      if (
        local.installationId == null ||
        !item.sourceBindingFiles?.length ||
        item.sourceBindingFiles.some((f) => f.installationId !== local.installationId)
      ) {
        throw new Error("installation_changed");
      }
      const [existing, queue] = await Promise.all([
        invoke<Manifest[]>("list_ownership_manifests", { installationId: local.installationId }),
        invoke<ReadyJob[]>("list_bulk_preparation")
      ]);
      setInventory(local);
      setManifests(existing);
      setJobs(queue.filter((j) => j.state === "ready_for_review" && j.inboxId && j.inspectionId));
      setManifestId(null);
      setSelected({});
      setName(item.canonicalName);
      setJobId("");
      setComplete(false);
      setQuery("");
    } catch {
      setInventory(null);
      setManifests([]);
      setJobs([]);
      report("Could not load update review — scan the library again");
    } finally {
      setBusy(false);
    }
  }

  function selectManifest(value: string) {
    invalidate();
    const m = manifests.find((entry) => String(entry.id) === value);
    setManifestId(m?.id ?? null);
    setName(m?.name ?? item.canonicalName);
    setSelected(
      Object.fromEntries(
        eligible.flatMap((f): [number, Role][] => {
          const member = m?.members.find(
            (entry) => entry.relativePath === f.relativePath && entry.sha256 === f.sha256
          );
          return member ? [[f.id, member.role]] : [];
        })
      )
    );
  }

  async function save() {
    if (installationId == null || !confirmed || chosen.length === 0 || staleMembers.length > 0) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setPlan(null);
    setRehearsal(null);
    try {
      const id = await invoke<number>("save_ownership_manifest", {
        request: {
          installationId,
          manifestId,
          expectedRevision: current?.revision ?? null,
          name: name.trim(),
          members: chosen.map((f) => ({
            fileId: f.id,
            relativePath: f.relativePath,
            sha256: f.sha256,
            role: selected[f.id]
          }))
        }
      });
      const next = await invoke<Manifest[]>("list_ownership_manifests", { installationId });
      setManifests(next);
      setManifestId(id);
      setConfirmed(false);
      setMessage("File ownership saved");
    } catch {
      report("Ownership could not be saved — review conflicts and rescan");
    } finally {
      setBusy(false);
    }
  }

  async function preview() {
    const job = jobs.find((j) => String(j.id) === jobId);
    if (!current || !job?.inboxId || !job.inspectionId || installationId == null) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setPlan(null);
    setRehearsal(null);
    setSourceConfirmed(false);
    setClosedConfirmed(false);
    try {
      setPlan(
        await invoke<Plan>("preview_installation_plan", {
          request: {
            installationId,
            manifestId: current.id,
            expectedRevision: current.revision,
            inboxId: job.inboxId,
            inspectionId: job.inspectionId,
            targetPrefix: prefix.trim(),
            completeReplacement: complete
          }
        })
      );
    } catch (error) {
      report(
        String(error).includes("target_patch_not_installed")
          ? "Target patch not installed — update the game and rescan first"
          : "Plan could not be created — refresh the inventory and archive"
      );
    } finally {
      setBusy(false);
    }
  }

  async function rehearse() {
    const job = jobs.find((j) => String(j.id) === jobId);
    if (!current || !job?.inboxId || !job.inspectionId || installationId == null || !plan || plan.blocked) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setRehearsal(null);
    try {
      setRehearsal(
        await invoke<Rehearsal>("rehearse_installation_plan", {
          request: {
            installationId,
            manifestId: current.id,
            expectedRevision: current.revision,
            inboxId: job.inboxId,
            inspectionId: job.inspectionId,
            targetPrefix: prefix.trim(),
            completeReplacement: complete
          }
        })
      );
    } catch {
      report("Installation rehearsal failed — no active Mods files were changed");
    } finally {
      setBusy(false);
    }
  }

  async function installReviewed() {
    const job = jobs.find((j) => String(j.id) === jobId);
    if (
      !current ||
      !job?.inboxId ||
      !job.inspectionId ||
      installationId == null ||
      !plan?.reviewToken ||
      plan.blocked ||
      !rehearsal ||
      !sourceConfirmed ||
      !closedConfirmed
    ) {
      return;
    }
    setBusy(true);
    setMessage(null);
    setFailed(false);
    try {
      const result = await invoke<InstallResult>("install_reviewed_mod", {
        request: {
          plan: {
            installationId,
            manifestId: current.id,
            expectedRevision: current.revision,
            inboxId: job.inboxId,
            inspectionId: job.inspectionId,
            targetPrefix: prefix.trim(),
            completeReplacement: complete
          },
          reviewToken: plan.reviewToken,
          confirmedSourceAndDependencies: sourceConfirmed,
          confirmedGameClosed: closedConfirmed
        }
      });
      setInstalled(result);
      invalidate();
      setInventory(null);
      setManifests([]);
      setJobs([]);
      setRescanState("running");
      try {
        const scan = await invoke<{ status: string }>("rescan_updated_installation", { installationId });
        setRescanState(scan.status === "completed" ? "completed" : "failed");
      } catch {
        setRescanState("failed");
      }
    } catch (error) {
      invalidate();
      const code = String(error);
      report(
        code.includes("game_running")
          ? "Game is running — close it before installation"
          : code.includes("game_status_unknown")
            ? "Game process status unknown"
            : code.includes("recovery_required") || code.includes("pending_recovery")
              ? "Installation stopped — check recovery"
              : "Installation not completed — review again"
      );
    } finally {
      setBusy(false);
    }
  }

  const savedMatches =
    !!current &&
    current.name === name.trim() &&
    current.members.length === chosen.length &&
    current.members.every((m) =>
      chosen.some(
        (f) => f.relativePath === m.relativePath && f.sha256 === m.sha256 && selected[f.id] === m.role
      )
    );

  return (
    <Panel className="detail-section">
      <div className="panel-header">
        <div>
          <span className="section-kicker">{t("Update & review")}</span>
          <h2>{t("Review replacement files")}</h2>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void load()}>
          {t("Load local update review")}
        </Button>
      </div>
      <p>
        {t("Choose the installed files belonging to this mod, then associate a prepared archive. Preview only — no Mods files are changed.")}
      </p>

      {message && (
        <p className={failed ? "smh-notice smh-notice--danger" : "smh-notice smh-notice--healthy"} role={failed ? "alert" : "status"}>
          {t(message)}
        </p>
      )}

      {installed && (
        <div className="smh-notice smh-notice--healthy" role="status">
          <p>{t("Files installed — rescan before the next update")}</p>
          <code>{installed.transactionId}</code>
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
        </div>
      )}

      {inventory && (
        <div className="smh-form-stack">
          <label className="smh-form-field">
            <span>{t("Saved file ownership")}</span>
            <select
              value={manifestId ?? ""}
              disabled={busy}
              onChange={(event) => selectManifest(event.target.value)}
            >
              <option value="">{t("New ownership manifest")}</option>
              {manifests.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="smh-form-field">
            <span>{t("Mod name")}</span>
            <input
              type="text"
              value={name}
              maxLength={160}
              disabled={busy}
              onChange={(e) => {
                setName(e.target.value);
                invalidate();
              }}
            />
          </label>

          <div className="smh-action-row">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setSelected((old) => ({
                  ...old,
                  ...Object.fromEntries(
                    eligible
                      .filter((f) => item.localFiles.includes(f.relativePath))
                      .map((f) => [f.id, old[f.id] ?? "preserve"])
                  )
                }));
                invalidate();
              }}
            >
              {t("Select files from this library item")}
            </Button>
          </div>

          <label className="smh-form-field">
            <span>{t("Find other installed files")}</span>
            <input
              type="search"
              value={query}
              disabled={busy}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <p>{t("{{count}} files selected", { count: chosen.length })}</p>

          <ul className="smh-stack-list">
            {visible.map((file) => (
              <li key={file.id} className="smh-queue-item">
                <label className="smh-check-row smh-queue-item__main">
                  <input
                    type="checkbox"
                    checked={!!selected[file.id]}
                    disabled={busy}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelected((old) => {
                        const next = { ...old };
                        if (checked) next[file.id] = "preserve";
                        else delete next[file.id];
                        return next;
                      });
                      invalidate();
                    }}
                  />
                  <code>{file.relativePath}</code>
                </label>
                {selected[file.id] && (
                  <select
                    aria-label={t("File ownership role")}
                    value={selected[file.id]}
                    disabled={busy}
                    onChange={(e) => {
                      setSelected((old) => ({ ...old, [file.id]: e.target.value as Role }));
                      invalidate();
                    }}
                  >
                    {Object.entries(roleLabels).map(([role, label]) => (
                      <option key={role} value={role}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>

          {staleMembers.length > 0 && (
            <p className="smh-notice smh-notice--danger" role="alert">
              {t("Saved ownership contains stale files. Do not overwrite it; review the inventory first.")}
            </p>
          )}

          <label className="smh-check-row">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>{t("I reviewed these ownership assignments")}</span>
          </label>

          <div className="smh-action-row">
            <Button
              variant="secondary"
              disabled={busy || !confirmed || !name.trim() || chosen.length === 0 || staleMembers.length > 0}
              onClick={() => void save()}
            >
              {t("Save file ownership")}
            </Button>
          </div>

          <h3>{t("Prepared replacement archive")}</h3>

          <label className="smh-form-field">
            <span>{t("Prepared replacement archive")}</span>
            <select
              aria-label={t("Prepared replacement archive")}
              value={jobId}
              disabled={busy}
              onChange={(e) => {
                setJobId(e.target.value);
                setPlan(null);
                setRehearsal(null);
                setSourceConfirmed(false);
                setClosedConfirmed(false);
              }}
            >
              <option value="">{t("Choose a prepared archive")}</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.filename}
                </option>
              ))}
            </select>
          </label>

          <label className="smh-form-field">
            <span>{t("Destination subfolder (optional)")}</span>
            <input
              type="text"
              value={prefix}
              disabled={busy}
              onChange={(e) => {
                setPrefix(e.target.value);
                setPlan(null);
                setRehearsal(null);
                setSourceConfirmed(false);
                setClosedConfirmed(false);
              }}
            />
          </label>

          <label className="smh-check-row">
            <input
              type="checkbox"
              checked={complete}
              disabled={busy}
              onChange={(e) => {
                setComplete(e.target.checked);
                setPlan(null);
                setRehearsal(null);
                setSourceConfirmed(false);
                setClosedConfirmed(false);
              }}
            />
            <span>{t("I verified this archive is a complete replacement for the selected mod")}</span>
          </label>

          <div className="smh-action-row">
            <Button variant="primary" disabled={busy || !savedMatches || !jobId} onClick={() => void preview()}>
              {t("Preview file operations")}
            </Button>
          </div>

          {plan && (
            <div className="smh-form-stack">
              <h3>{t("Proposed file operations")}</h3>
              <p className={plan.blocked ? "smh-notice smh-notice--danger" : "smh-notice"} role="status">
                {t(plan.blocked ? "Plan contains blocked operations" : "Plan prepared — live validation still required")}
              </p>

              <ul className="smh-stack-list">
                {plan.items.map((entry) => (
                  <li key={entry.relativePath} className="smh-queue-item">
                    <div className="smh-queue-item__main">
                      <code>{entry.relativePath}</code>
                      <small>{t(reasonLabels[entry.reason] ?? "Unknown")}</small>
                    </div>
                    <StatusBadge
                      tone={
                        entry.action === "blocked"
                          ? "danger"
                          : entry.action === "remove"
                            ? "warning"
                            : entry.action === "keep"
                              ? "muted"
                              : "update"
                      }
                    >
                      {t(actionLabels[entry.action])}
                    </StatusBadge>
                  </li>
                ))}
              </ul>

              {plan.ignoredArchiveEntries.length > 0 && (
                <p>
                  {t("Ignored archive entries")}: {plan.ignoredArchiveEntries.join(", ")}
                </p>
              )}

              <div className="smh-action-row">
                <Button variant="secondary" disabled={busy || plan.blocked || !savedMatches} onClick={() => void rehearse()}>
                  {t("Test installation on isolated copies")}
                </Button>
              </div>

              {rehearsal && (
                <div className="smh-notice smh-notice--healthy" role="status">
                  <p>{t("Rehearsal passed — active Mods unchanged")}</p>
                  <p>{t("{{count}} files changed in the test copy", { count: rehearsal.changedFiles })}</p>
                  {!rehearsal.sandboxRemoved && <p>{t("Test copies could not be cleaned up")}</p>}
                </div>
              )}

              {rehearsal && !plan.blocked && (
                <div className="smh-form-stack">
                  <p className="smh-notice smh-notice--warning">
                    {t("Manual installation: compatibility and dependencies are your responsibility. Do not start the game during the operation.")}
                  </p>
                  <label className="smh-check-row">
                    <input
                      type="checkbox"
                      checked={sourceConfirmed}
                      disabled={busy}
                      onChange={(e) => setSourceConfirmed(e.target.checked)}
                    />
                    <span>{t("I verified the source, version and required dependencies")}</span>
                  </label>
                  <label className="smh-check-row">
                    <input
                      type="checkbox"
                      checked={closedConfirmed}
                      disabled={busy}
                      onChange={(e) => setClosedConfirmed(e.target.checked)}
                    />
                    <span>{t("The game is closed and will remain closed")}</span>
                  </label>
                  <div className="smh-action-row">
                    <Button
                      variant="primary"
                      disabled={busy || !savedMatches || !sourceConfirmed || !closedConfirmed || !plan.reviewToken}
                      onClick={() => void installReviewed()}
                    >
                      {t("Install reviewed replacement")}
                    </Button>
                  </div>
                </div>
              )}

              {!rehearsal && <p>{t("Test the plan before installing")}</p>}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
