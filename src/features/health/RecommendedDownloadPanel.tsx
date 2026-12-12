import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Offer = { artifactId: string; releaseId: string; modName: string; version: string; filename: string; sourceUrl: string; sha256: string };
type Snapshot = { installationId: number; patchVersion: string; recommendedMods: number; offers: Offer[] };
type Outcome = { artifactId: string; queued: boolean; error: string | null };

export function RecommendedDownloadPanel({ onQueued }: { onQueued: () => Promise<void> }) {
  const { t } = useI18n();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);

  async function load() {
    setBusy(true); setError(null); setSnapshot(null); setSelected([]); setOutcomes([]);
    try { setSnapshot(await invoke<Snapshot>("list_recommended_downloads")); }
    catch { setError("Recommended downloads unavailable — check registry connection"); }
    finally { setBusy(false); }
  }

  async function queue() {
    if (!snapshot) return;
    setBusy(true); setError(null); setOutcomes([]);
    try {
      const results = await invoke<Outcome[]>("enqueue_recommended_downloads", { request: {
        installationId: snapshot.installationId, patchVersion: snapshot.patchVersion,
        selections: snapshot.offers.filter(o => selected.includes(o.artifactId)).map(o => ({
          artifactId: o.artifactId, releaseId: o.releaseId, sha256: o.sha256
        }))
      } });
      setOutcomes(results);
      setSelected([]);
      if (results.some(r => !r.queued)) setError("Some offers changed — refresh before retrying");
      await onQueued();
    } catch { setError("Recommended downloads unavailable — check registry connection"); }
    finally { setBusy(false); }
  }

  return <Panel className="detail-section">
    <h2>{t("Recommended downloads")}</h2>
    <p>{t("Available public release files are not proof of complete replacement. Review the archive contents before installing.")}</p>
    <Button disabled={busy} onClick={() => void load()}>{t("Find recommended downloads")}</Button>
    {error && <p role="alert">{t(error)}</p>}
    {snapshot && <>
      <p>{t("Patch {{version}}", { version: snapshot.patchVersion })}</p>
      <p>{snapshot.recommendedMods} {t("Compatible recommendations")} · {snapshot.offers.length} {t("Download offers")}</p>
      {snapshot.offers.length === 0 && <p>{t("No verified download assets for the detected patch")}</p>}
      <Button disabled={busy || snapshot.offers.length === 0} onClick={() => setSelected(snapshot.offers.slice(0, 500).map(o => o.artifactId))}>{t("Select all offered files")}</Button>
      <ul className="file-list">{snapshot.offers.map(offer => <li key={offer.artifactId}>
        <label><input type="checkbox" checked={selected.includes(offer.artifactId)}
          disabled={busy || (!selected.includes(offer.artifactId) && selected.length >= 500)}
          onChange={event => setSelected(old => event.target.checked ? [...old, offer.artifactId] : old.filter(id => id !== offer.artifactId))} />
          {offer.modName} — {offer.version} — {offer.filename}
        </label>
        <code>{offer.sourceUrl}</code>
        <code>{offer.sha256}</code>
      </li>)}</ul>
      <Button variant="primary" disabled={busy || selected.length === 0} onClick={() => void queue()}>{t("Queue recommended files")} ({selected.length})</Button>
      {outcomes.length > 0 && <p role="status">{outcomes.filter(o => o.queued).length} / {outcomes.length} {t("Download offers queued")}</p>}
    </>}
  </Panel>;
}
