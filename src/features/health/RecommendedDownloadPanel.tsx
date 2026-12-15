import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Offer = {
  artifactId: string;
  releaseId: string;
  modName: string;
  version: string;
  filename: string;
  sourceUrl: string;
  sha256: string;
};
type Snapshot = {
  installationId: number;
  patchVersion: string;
  installedPatch?: string | null;
  recommendedMods: number;
  offers: Offer[];
};
type Outcome = { artifactId: string; queued: boolean; error: string | null };

export function RecommendedDownloadPanel({ onQueued }: { onQueued: () => Promise<void> }) {
  const { t } = useI18n();
  const [targetPatch, setTargetPatch] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);

  async function load() {
    setBusy(true);
    setError(null);
    setSnapshot(null);
    setSelected([]);
    setOutcomes([]);
    try {
      setSnapshot(
        await invoke<Snapshot>("list_recommended_downloads", {
          targetPatch: targetPatch.trim() || null
        })
      );
    } catch {
      setError("Recommended downloads unavailable — check registry connection");
    } finally {
      setBusy(false);
    }
  }

  async function queue() {
    if (!snapshot) return;
    setBusy(true);
    setError(null);
    setOutcomes([]);
    try {
      const results = await invoke<Outcome[]>("enqueue_recommended_downloads", {
        request: {
          installationId: snapshot.installationId,
          patchVersion: snapshot.patchVersion,
          targetPatch: targetPatch.trim() || null,
          selections: snapshot.offers
            .filter((o) => selected.includes(o.artifactId))
            .map((o) => ({
              artifactId: o.artifactId,
              releaseId: o.releaseId,
              sha256: o.sha256
            }))
        }
      });
      setOutcomes(results);
      setSelected([]);
      if (results.some((r) => !r.queued)) setError("Some offers changed — refresh before retrying");
      await onQueued();
    } catch {
      setError("Recommended downloads unavailable — check registry connection");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="smh-form-stack" aria-label={t("Recommended downloads")}>
      <div className="panel-header">
        <div>
          <h3>{t("Recommended downloads")}</h3>
          <p>
            {t("Available public release files are not proof of complete replacement. Review the archive contents before installing.")}
          </p>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void load()}>
          {t("Find recommended downloads")}
        </Button>
      </div>

      <label className="smh-form-field">
        <span>{t("Target game patch (optional)")}</span>
        <input
          type="text"
          value={targetPatch}
          maxLength={48}
          placeholder="1.128.90.1030"
          disabled={busy}
          onChange={(event) => {
            setTargetPatch(event.target.value);
            setSnapshot(null);
            setSelected([]);
            setOutcomes([]);
          }}
        />
      </label>
      <p>
        {t("Leave empty to use the installed patch. Future-patch downloads can be prepared but not installed until the game is updated and rescanned.")}
      </p>

      {error && (
        <p className="smh-notice smh-notice--danger" role="alert">
          {t(error)}
        </p>
      )}

      {snapshot && (
        <div className="smh-form-stack">
          <div className="smh-notice">
            <strong>
              {t("Target patch")}: {snapshot.patchVersion} · {t("Installed patch")}:{" "}
              {snapshot.installedPatch ?? t("Unknown")}
            </strong>
            <p>
              {snapshot.recommendedMods} {t("Compatible recommendations")} · {snapshot.offers.length}{" "}
              {t("Download offers")}
            </p>
          </div>

          {snapshot.offers.length === 0 ? (
            <p>{t("No verified download assets for the detected patch")}</p>
          ) : (
            <>
              <div className="smh-action-row">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setSelected(snapshot.offers.slice(0, 500).map((o) => o.artifactId))}
                >
                  {t("Select all offered files")}
                </Button>
                <Button
                  variant="primary"
                  disabled={busy || selected.length === 0}
                  onClick={() => void queue()}
                >
                  {t("Queue recommended files")} ({selected.length})
                </Button>
              </div>

              <ul className="smh-stack-list">
                {snapshot.offers.map((offer) => (
                  <li key={offer.artifactId} className="smh-queue-item">
                    <div className="smh-queue-item__main">
                      <label className="smh-check-row">
                        <input
                          type="checkbox"
                          checked={selected.includes(offer.artifactId)}
                          disabled={
                            busy || (!selected.includes(offer.artifactId) && selected.length >= 500)
                          }
                          onChange={(event) =>
                            setSelected((old) =>
                              event.target.checked
                                ? [...old, offer.artifactId]
                                : old.filter((id) => id !== offer.artifactId)
                            )
                          }
                        />
                        <span>
                          <strong>{offer.modName}</strong> — {offer.version} — {offer.filename}
                        </span>
                      </label>
                      <details>
                        <summary>{t("Inspect details")}</summary>
                        <div>
                          <small>{offer.sourceUrl}</small>
                        </div>
                        <div>
                          <code>{offer.sha256}</code>
                        </div>
                      </details>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}

          {outcomes.length > 0 && (
            <p className="smh-notice smh-notice--healthy" role="status">
              {outcomes.filter((o) => o.queued).length} / {outcomes.length}{" "}
              {t("Download offers queued")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
