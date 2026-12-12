import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Candidate = { filename: string; sizeBytes: number; modifiedMs: number };
type Entry = { id: string; filename: string; sizeBytes: number; sha256: string; integrity: string };
type Snapshot = { downloadsRoot: string | null; candidates: Candidate[]; staged: Entry[]; truncated: boolean };

export function DownloadInboxPanel() {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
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
    for (const candidate of snapshot.candidates.filter(file => selected.includes(file.filename))) {
      try {
        await invoke<Entry>("import_download_inbox", {
          filename: candidate.filename,
          sizeBytes: candidate.sizeBytes,
          modifiedMs: candidate.modifiedMs
        });
        results.push({ filename: candidate.filename, success: true });
      } catch {
        results.push({ filename: candidate.filename, success: false });
      }
      setOutcomes([...results]);
    }
    try {
      setSnapshot(await invoke<Snapshot>("list_download_inbox"));
      setSelected([]);
    } catch {
      setError("Could not read the download inbox");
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
          <ul className="file-list">
            {snapshot.staged.map(entry => (
              <li key={entry.id}>
                <span>{entry.filename}</span>
                <span>{t("Awaiting archive inspection")}</span>
              </li>
            ))}
          </ul>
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
