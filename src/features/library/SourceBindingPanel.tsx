import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";
import type { SourceBindingFile } from "./library.fixture";

export function SourceBindingPanel({ files }: { files: SourceBindingFile[] }) {
  const { t } = useI18n();
  const unique = [...new Map(files.map((file) => [file.sha256, file])).values()];
  return (
    <Panel className="detail-section">
      <span className="section-kicker">{t("Creator source")}</span>
      <h2>{t("Saved creator source")}</h2>
      <p>
        {t("A saved link is your own association, not proof of compatibility or permission to replace files.")}
      </p>
      {unique.length === 0 && (
        <p className="smh-notice">{t("No fingerprint available for this file. Scan the library again.")}</p>
      )}
      <div className="smh-form-stack">
        {unique.map((file) => (
          <SourceBindingEditor
            key={file.sha256}
            file={file}
            paths={files.filter((member) => member.sha256 === file.sha256).map((member) => member.relativePath)}
          />
        ))}
      </div>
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
          installationId: file.installationId,
          fileId: file.fileId,
          sha256: file.sha256,
          sourceUrl
        }
      });
      setSaved(sourceUrl ?? "");
      setUrl(sourceUrl ?? "");
      setMessage(sourceUrl ? "Source saved on this computer" : "Source removed");
    } catch (error) {
      setFailed(true);
      const code = String(error);
      setMessage(
        code.includes("invalid_source_url")
          ? "Enter a public HTTPS page without query parameters or fragments."
          : code.includes("source_binding_stale")
            ? "This file has changed. Return to the library and scan again."
            : "Could not save the source. Try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="smh-queue-item">
      <div className="smh-queue-item__main">
        {paths.map((path) => (
          <div key={path} className="smh-file-row__path">
            <LineIcon name={path.endsWith(".ts4script") ? "file-code" : "package"} />
            <code title={path}>{path}</code>
          </div>
        ))}
        <form
          className="smh-form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            void persist(url.trim());
          }}
        >
          <label className="smh-form-field">
            <span>{t("Source link")}</span>
            <input
              type="url"
              required
              maxLength={2048}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              disabled={busy}
            />
          </label>
          <div className="smh-action-row">
            <Button type="submit" variant="primary" disabled={busy || !url.trim()}>
              {t("Save source")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || !saved}
              onClick={() => void persist(null)}
            >
              {t("Forget source")}
            </Button>
          </div>
        </form>
        {message && (
          <p
            className={failed ? "smh-notice smh-notice--danger" : "smh-notice smh-notice--healthy"}
            role={failed ? "alert" : "status"}
          >
            {t(message)}
          </p>
        )}
      </div>
    </div>
  );
}
