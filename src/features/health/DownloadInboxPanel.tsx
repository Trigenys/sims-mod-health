import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Candidate = { filename: string; sizeBytes: number; modifiedMs: number };
type Entry = { id: string; filename: string; sizeBytes: number; sha256: string; integrity: string };
type InspectionOutcome = { inboxId: string; inspection: { members: { relativePath: string; sha256: string; sizeBytes: number }[]; ignored: string[] } | null; error: string | null };
type Snapshot = { downloadsRoot: string | null; candidates: Candidate[]; staged: Entry[]; truncated: boolean };

export function DownloadInboxPanel() {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [inspections, setInspections] = useState<InspectionOutcome[]>([]);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [outcomes, setOutcomes] = useState<{ filename: string; success: boolean }[]>([]);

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

  async function importSelected() {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    setOutcomes([]);
    const results: { filename: string; success: boolean }[] = [];
    const requests = snapshot.candidates.filter(file => selected.includes(file.filename));
    try {
      const completed = await invoke<{ filename: string; entry: Entry | null; error: string | null }[]>("import_download_batch", { requests });
      for (const result of completed) results.push({ filename: result.filename, success: result.entry !== null });
    } catch {
      for (const file of requests) results.push({ filename: file.filename, success: false });
    }
    setOutcomes(results);
    try {
      setSnapshot(await invoke<Snapshot>("list_download_inbox"));
      setSelected([]);
    } catch {
      setError("Could not read the download inbox");
    } finally {
      setBusy(false);
    }
  }

  async function inspectPrepared() {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    try {
      setInspections(await invoke<InspectionOutcome[]>("inspect_download_batch", {
        inboxIds: snapshot.staged.map(entry => entry.id)
      }));
    } catch {
      setError("Archive inspection failed");
    } finally {
      setBusy(false);
    }
  }

  return (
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
                    <span>{(file.sizeBytes / 1048576).toFixed(2)} MiB</span>
                  </li>
                ))}
              </ul>
              <Button variant="primary" disabled={busy || selected.length === 0}
                onClick={() => void importSelected()}>{t("Prepare selected downloads")} ({selected.length})</Button>
            </>
          )}
          <h3>{t("Prepared downloads")}</h3>
          <Button disabled={busy || snapshot.staged.length === 0 || snapshot.staged.length > 500} onClick={() => void inspectPrepared()}>{t("Inspect prepared downloads")}</Button>
          <ul className="file-list">
            {snapshot.staged.map(entry => (
              <li key={entry.id}>
                <span>{entry.filename}</span>
                <span>{t(inspections.some(result => result.inboxId === entry.id && result.inspection) ? "Archive inspected" : inspections.some(result => result.inboxId === entry.id && result.error) ? "Archive inspection failed" : "Awaiting archive inspection")}</span>
              </li>
            ))}
          </ul>
          {inspections.map(result => result.inspection && (
            <details key={result.inboxId}>
              <summary>{snapshot.staged.find(entry => entry.id === result.inboxId)?.filename} — {result.inspection.members.length} {t("Mod files")}</summary>
              <ul>{result.inspection.members.map(member => <li key={member.relativePath}>{member.relativePath}</li>)}</ul>
              {result.inspection.ignored.length > 0 && <p>{t("Ignored archive entries")}: {result.inspection.ignored.join(", ")}</p>}
            </details>
          ))}
        </>
      )}
      <div role="status" aria-live="polite">
        {outcomes.map(result => (
          <p key={result.filename}>{result.filename}: {t(result.success ? "Download prepared" : "Preparation failed — refresh and retry")}</p>
        ))}
      </div>
    </Panel>
  );
}
