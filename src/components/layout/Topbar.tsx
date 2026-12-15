import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/i18n";
import { Button } from "../ui/Button";
import { SearchField } from "../ui/SearchField";

type TopbarProps = {
  gameVersion: string;
  platform: string;
  indexedCount: number;
  onScan?: () => void | Promise<void>;
  scanning?: boolean;
  scanDisabled?: boolean;
  searchValue?: string;
  onSearchSubmit?: (query: string) => void;
};

export function Topbar({
  gameVersion,
  platform,
  indexedCount,
  onScan,
  scanning = false,
  scanDisabled = false,
  searchValue,
  onSearchSubmit
}: TopbarProps) {
  const { t } = useI18n();
  const [localQuery, setLocalQuery] = useState(searchValue ?? "");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchValue !== undefined) {
      setLocalQuery(searchValue);
    }
  }, [searchValue]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSubmit = (nextValue: string) => {
    setLocalQuery(nextValue);
    onSearchSubmit?.(nextValue);
  };

  return (
    <header className="topbar">
      <div className="topbar-context">
        <span className="context-label">THE SIMS 4</span>
        <div className="version-row">
          <strong>{gameVersion}</strong>
          <span>{platform}</span>
        </div>
      </div>

      <div className="topbar-actions">
        <SearchField
          inputRef={inputRef}
          label={t("Search library")}
          placeholder={t("Search {{count}} mods & CC", { count: indexedCount })}
          value={localQuery}
          onChange={(event) => setLocalQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              handleSubmit(localQuery);
            } else if (event.key === "Escape" && localQuery) {
              event.preventDefault();
              handleSubmit("");
            }
          }}
          onClear={localQuery ? () => handleSubmit("") : undefined}
          clearLabel={t("Clear search")}
        />
        <Button
          variant="primary"
          onClick={onScan}
          disabled={scanDisabled || scanning || !onScan}
        >
          {scanning ? t("Scanning…") : t("Scan now")}
        </Button>
      </div>
    </header>
  );
}
