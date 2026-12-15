import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { useI18n, type TranslationKey } from "../../i18n/i18n";
import type { LocalLibrarySnapshot } from "../library/library.gateway";

export function AssistedSourcesPanel() {
  const { t } = useI18n();
  const [sources, setSources] = useState<{ url: string; files: string[] }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);

  async function load() {
    setBusy(true);
    setMessage(null);
    setSources(null);
    try {
      const inventory = await invoke<LocalLibrarySnapshot>("get_local_library_snapshot");
      const grouped = new Map<string, string[]>();
      for (const file of inventory.items) {
        if (!file.sourceUrl) continue;
        grouped.set(file.sourceUrl, [...(grouped.get(file.sourceUrl) ?? []), file.relativePath]);
      }
      setSources([...grouped].map(([url, files]) => ({ url, files })));
    } catch {
      setMessage("Could not load update review — scan the library again");
    } finally {
      setBusy(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Creator link copied");
    } catch {
      setMessage("Could not copy link — select it manually");
    }
  }

  return (
    <section className="smh-form-stack" aria-label={t("Assisted creator downloads")}>
      <div className="panel-header">
        <div>
          <h3>{t("Assisted creator downloads")}</h3>
          <p>
            {t("Download from the creator in your browser, then import the file from Downloads. No sign-in or download restrictions are bypassed.")}
          </p>
        </div>
        <Button variant="secondary" disabled={busy} onClick={() => void load()}>
          {t("Find saved creator sources")}
        </Button>
      </div>

      {message && (
        <p className="smh-notice" role="status">
          {t(message)}
        </p>
      )}
      {sources?.length === 0 && <p>{t("No saved creator sources")}</p>}
      {sources && sources.length > 0 && (
        <ul className="smh-stack-list">
          {sources.map((source) => (
            <li key={source.url} className="smh-queue-item">
              <div className="smh-queue-item__main">
                <label className="smh-form-field">
                  <span className="sr-only">{t("Source link")}</span>
                  <input
                    type="text"
                    aria-label={t("Source link")}
                    readOnly
                    value={source.url}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
                <small>
                  {source.files.length} {t("Files")}: {source.files.slice(0, 3).join(", ")}
                  {source.files.length > 3 ? "…" : ""}
                </small>
              </div>
              <div className="smh-queue-item__actions">
                <Button variant="secondary" onClick={() => void copy(source.url)}>
                  {t("Copy creator link")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
