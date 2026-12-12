import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";
import type { LocalLibrarySnapshot } from "../library/library.gateway";

export function AssistedSourcesPanel() {
  const { t } = useI18n();
  const [sources, setSources] = useState<{ url: string; files: string[] }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);
  async function load() {
    setBusy(true); setMessage(null); setSources(null);
    try {
      const inventory = await invoke<LocalLibrarySnapshot>("get_local_library_snapshot");
      const grouped = new Map<string, string[]>();
      for (const file of inventory.items) {
        if (!file.sourceUrl) continue;
        grouped.set(file.sourceUrl, [...(grouped.get(file.sourceUrl) ?? []), file.relativePath]);
      }
      setSources([...grouped].map(([url, files]) => ({ url, files })));
    } catch { setMessage("Could not load update review — scan the library again"); }
    finally { setBusy(false); }
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); setMessage("Creator link copied"); }
    catch { setMessage("Could not copy link — select it manually"); }
  }
  return <Panel className="detail-section">
    <h2>{t("Assisted creator downloads")}</h2>
    <p>{t("Download from the creator in your browser, then import the file from Downloads. No sign-in or download restrictions are bypassed.")}</p>
    <Button disabled={busy} onClick={() => void load()}>{t("Find saved creator sources")}</Button>
    {message && <p role="status">{t(message)}</p>}
    {sources?.length === 0 && <p>{t("No saved creator sources")}</p>}
    {sources && <ul className="file-list">{sources.map(source => <li key={source.url}>
      <input aria-label={t("Source link")} readOnly value={source.url} onFocus={event => event.target.select()} />
      <Button onClick={() => void copy(source.url)}>{t("Copy creator link")}</Button>
      <ul>{source.files.map(file => <li key={file}><code>{file}</code></li>)}</ul>
    </li>)}</ul>}
  </Panel>;
}
