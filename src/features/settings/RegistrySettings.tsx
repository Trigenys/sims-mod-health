import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "../../components/ui/Button";
import { Panel } from "../../components/ui/Panel";
import { useI18n, type TranslationKey } from "../../i18n/i18n";

type Config = { baseUrl: string; environmentOverride: boolean };

export function RegistrySettings() {
  const { t } = useI18n();
  const [config, setConfig] = useState<Config | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);
  const [error, setError] = useState(false);

  async function load() {
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      const current = await invoke<Config>("get_registry_configuration");
      setConfig(current);
      setUrl(current.baseUrl);
    } catch {
      setError(true);
      setMessage("Registry settings could not be loaded");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function run(action: "save" | "test") {
    setBusy(true);
    setError(false);
    setMessage(null);
    try {
      if (action === "save") {
        const saved = await invoke<Config>("set_registry_configuration", { baseUrl: url.trim() });
        setConfig(saved);
        setUrl(saved.baseUrl);
        setMessage("Registry settings saved");
      } else {
        await invoke("check_registry_connection");
        setMessage("Registry database is reachable");
      }
    } catch {
      setError(true);
      setMessage(action === "save" ? "Registry settings could not be saved" : "Registry connection failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="settings-card">
      <h2>{t("Registry connection")}</h2>
      <p>{t("Leave blank to work offline. Only use a trusted registry: online checks send file fingerprints and names.")}</p>
      <label>
        {t("Registry endpoint")}
        <input type="url" maxLength={2048} value={url}
          disabled={!config || busy || config.environmentOverride}
          onChange={event => setUrl(event.target.value)} />
      </label>
      {config?.environmentOverride && <p>{t("Endpoint controlled by environment")}</p>}
      <Button disabled={!config || busy || config.environmentOverride} onClick={() => void run("save")}>
        {t("Save registry settings")}
      </Button>
      <Button disabled={!config?.baseUrl || busy || url !== config.baseUrl} onClick={() => void run("test")}>
        {t("Test connection")}
      </Button>
      {!config && !busy && <Button onClick={() => void load()}>{t("Retry")}</Button>}
      {message && <p role={error ? "alert" : "status"}>{t(message)}</p>}
    </Panel>
  );
}
