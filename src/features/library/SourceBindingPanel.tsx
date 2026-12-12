import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";
import type { SourceBindingFile } from "./library.fixture";

export function SourceBindingPanel({ files }: { files: SourceBindingFile[] }) {
  const { t } = useI18n();
  const unique = [...new Map(files.map(file => [file.sha256, file])).values()];
  return (
    <Panel className="detail-section">
      <h2>{t("Saved creator source")}</h2>
      <p>{t("A saved link is your own association, not proof of compatibility or permission to replace files.")}</p>
      {unique.length === 0 && <p>{t("No fingerprint available for this file. Scan the library again.")}</p>}
      {unique.map(file => (
        <SourceBindingEditor key={file.sha256} file={file}
          paths={files.filter(member => member.sha256 === file.sha256).map(member => member.relativePath)} />
      ))}
    </Panel>
  );
}

function SourceBindingEditor({ file, paths }: { file: SourceBindingFile; paths: string[] }) {
  const { t } = useI18n();
  const [saved, setSaved] = useState(file.sourceUrl ?? "");
  const [url, setUrl] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);
  const [failed, setFailed] = useState(false);

  async function persist(sourceUrl: string | null) {
    setBusy(true);
    setMessage(null);
    setFailed(false);
    try {
      await invoke("set_library_source_binding", {
        request: {
          installationId: file.installationId, fileId: file.fileId,
          sha256: file.sha256, sourceUrl
        }
      });
      setSaved(sourceUrl ?? "");
      setUrl(sourceUrl ?? "");
      setMessage(sourceUrl ? "Source saved on this computer" : "Source removed");
    } catch (error) {
      setFailed(true);
      const code = String(error);
      setMessage(code.includes("invalid_source_url")
        ? "Enter a public HTTPS page without query parameters or fragments."
        : code.includes("source_binding_stale")
          ? "This file has changed. Return to the library and scan again."
          : "Could not save the source. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="detail-section">
      {paths.map(path => <div key={path}><code>{path}</code></div>)}
      <form onSubmit={event => { event.preventDefault(); void persist(url.trim()); }}>
        <label>
          {t("Source link")}
          <input type="url" required maxLength={2048} value={url}
            onChange={event => setUrl(event.target.value)} disabled={busy} />
        </label>
        <div className="detail-actions">
          <Button type="submit" disabled={busy || !url.trim()}>{t("Save source")}</Button>
          <Button type="button" disabled={busy || !saved}
            onClick={() => void persist(null)}>{t("Forget source")}</Button>
        </div>
      </form>
      {message && <p role={failed ? "alert" : "status"}>{t(message)}</p>}
    </div>
  );
}
