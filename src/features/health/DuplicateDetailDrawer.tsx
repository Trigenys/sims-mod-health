import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useToast } from "../../components/ui/Toast";
import type { LocalLibraryItem, LocalLibrarySnapshot } from "../library/library.gateway";
import { useI18n } from "../../i18n/i18n";

type DuplicateDetailDrawerProps = {
  fileName: string;
  detailText: string;
  onClose: () => void;
  onOpenLibrary?: (query?: string) => void;
  onQuarantined?: () => void;
  loadLocalSnapshot?: () => Promise<LocalLibrarySnapshot>;
};

function defaultLoadLocalSnapshot(): Promise<LocalLibrarySnapshot> {
  return invoke<LocalLibrarySnapshot>("get_local_library_snapshot");
}

function stripExtension(name: string): string {
  return name.replace(/\.(package|ts4script)$/i, "").trim().toLocaleLowerCase();
}

function baseName(relativePath: string): string {
  const parts = relativePath.split(/[\\/]/);
  return parts[parts.length - 1] ?? relativePath;
}

function findMatchingCopies(items: LocalLibraryItem[], fileName: string): LocalLibraryItem[] {
  const targetNorm = stripExtension(fileName);
  const directMatches = items.filter((item) => {
    const fileBase = stripExtension(baseName(item.relativePath));
    return (
      fileBase === targetNorm ||
      baseName(item.relativePath).toLocaleLowerCase() === fileName.toLocaleLowerCase() ||
      item.relativePath.toLocaleLowerCase().includes(targetNorm)
    );
  });

  const shaSet = new Set(
    directMatches
      .map((item) => item.sha256)
      .filter((sha): sha is string => Boolean(sha && sha.length >= 16))
  );

  if (shaSet.size > 0) {
    const byHash = items.filter((item) => item.sha256 && shaSet.has(item.sha256));
    if (byHash.length >= 2) {
      return byHash.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    }
  }

  return directMatches.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function formatSize(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes >= 1024 * 1024) {
    return (bytes / (1024 * 1024)).toFixed(2) + " Mo";
  }
  return Math.max(1, Math.round(bytes / 1024)) + " Ko";
}

export function DuplicateDetailDrawer({
  fileName,
  detailText,
  onClose,
  onOpenLibrary,
  onQuarantined,
  loadLocalSnapshot
}: DuplicateDetailDrawerProps) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copies, setCopies] = useState<LocalLibraryItem[] | null>(null);
  const [modsRoot, setModsRoot] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [keepPath, setKeepPath] = useState<string | null>(null);
  const [quarantining, setQuarantining] = useState(false);

  useEffect(() => {
    closeRef.current?.focus();
  }, [fileName]);

  useEffect(() => {
    let active = true;
    const loader = loadLocalSnapshot ?? (isTauri() ? defaultLoadLocalSnapshot : null);
    if (!loader) {
      setCopies([]);
      setLoadError(false);
      return;
    }

    setCopies(null);
    setLoadError(false);
    loader()
      .then((snapshot) => {
        if (!active) return;
        setModsRoot(snapshot.modsRoot);
        const found = findMatchingCopies(snapshot.items, fileName);
        setCopies(found);
        const shortest = [...found].sort((a, b) => a.relativePath.length - b.relativePath.length)[0];
        setKeepPath(shortest?.relativePath ?? null);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(true);
        setCopies([]);
      });

    return () => {
      active = false;
    };
  }, [fileName, loadLocalSnapshot]);

  const copyPath = async (relativePath: string) => {
    const fullPath = modsRoot ? modsRoot.replace(/[\\/]+$/, "") + "\\" + relativePath : relativePath;
    try {
      await navigator.clipboard.writeText(fullPath);
      setCopiedPath(relativePath);
      showToast(t("File path copied"), "healthy");
      window.setTimeout(() => setCopiedPath((current) => (current === relativePath ? null : current)), 2000);
    } catch {
      showToast(t("Could not copy path"), "danger");
    }
  };

  const revealFile = async (relativePath: string) => {
    try {
      await invoke("reveal_mod_file", { relativePath });
      showToast(t("Opened folder in Explorer"), "healthy");
    } catch {
      showToast(t("Could not open folder in Explorer"), "warning");
    }
  };

  const sharedHash = copies?.find((c) => c.sha256)?.sha256 ?? null;
  const removableCopies =
    copies && keepPath ? copies.filter((copy) => copy.relativePath !== keepPath) : [];
  const canQuarantine = Boolean(sharedHash && keepPath && removableCopies.length > 0);

  const quarantineExtras = async () => {
    if (!canQuarantine || !sharedHash || !keepPath || quarantining) return;
    setQuarantining(true);
    try {
      const result = await invoke<{
        quarantinedCount: number;
        quarantineDir: string;
        keptPath: string;
      }>("quarantine_duplicate_copies", {
        keepRelativePath: keepPath,
        removeRelativePaths: removableCopies.map((copy) => copy.relativePath),
        expectedSha256: sharedHash
      });
      showToast(
        t("{{count}} duplicate copies moved to quarantine", { count: result.quarantinedCount }),
        "healthy"
      );
      onQuarantined?.();
      onClose();
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      showToast(
        msg.includes("game_is_running")
          ? t("Close The Sims 4 before changing mod files")
          : t("Could not quarantine duplicates"),
        "warning"
      );
    } finally {
      setQuarantining(false);
    }
  };

  return (
    <Panel
      as="aside"
      className="conflict-evidence-drawer duplicate-detail-drawer"
      role="dialog"
      aria-label={t("Exact duplicate files")}
    >
      <div className="conflict-evidence-drawer__header">
        <div>
          <span className="section-kicker">{t("Exact duplicate files")}</span>
          <h2>{fileName}</h2>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t("Close duplicate details")}
        >
          <LineIcon name="x" />
        </button>
      </div>

      <StatusBadge tone="warning">{t("Duplicate")}</StatusBadge>

      <div className="smh-notice smh-notice--warning">
        <strong>{t("Recommended action")}: {t("Keep one copy")}</strong>
        <p>
          {t(
            "These files are byte-for-byte identical. Keep a single copy in your Mods folder, remove the extra copies in Windows File Explorer, then run a scan again."
          )}
        </p>
      </div>

      <section className="conflict-evidence-section">
        <h3>
          {t("Copies found")} {copies && copies.length > 0 ? `(${copies.length})` : ""}
        </h3>

        {copies === null ? (
          <p role="status">{t("Loading duplicate file paths…")}</p>
        ) : loadError ? (
          <p role="alert">{t("Could not load exact file paths from local storage.")}</p>
        ) : copies.length === 0 ? (
          <p>{detailText}</p>
        ) : (
          <ul className="smh-stack-list">
            {copies.map((copy) => (
              <li
                key={copy.id}
                className={
                  keepPath === copy.relativePath
                    ? "smh-file-row smh-file-row--selected"
                    : "smh-file-row"
                }
              >
                <label className="smh-file-row__path smh-duplicate-radio">
                  <input
                    type="radio"
                    name="keep-duplicate-copy"
                    checked={keepPath === copy.relativePath}
                    onChange={() => setKeepPath(copy.relativePath)}
                    aria-label={t("Keep this copy")}
                  />
                  <LineIcon name={copy.fileKind === "ts4script" ? "file-code" : "package"} size={15} />
                  <code title={copy.relativePath}>{copy.relativePath}</code>
                </label>
                <span className="smh-file-row__meta">
                  <span>{formatSize(copy.sizeBytes)}</span>
                  <button
                    type="button"
                    className="path-copy"
                    onClick={() => void revealFile(copy.relativePath)}
                    aria-label={t("Open in Explorer")}
                    title={t("Open in Explorer")}
                  >
                    <LineIcon name="folder-open" size={15} />
                  </button>
                  <button
                    type="button"
                    className="path-copy"
                    onClick={() => void copyPath(copy.relativePath)}
                    aria-label={t("Copy file path")}
                    title={t("Copy file path")}
                  >
                    <LineIcon name={copiedPath === copy.relativePath ? "check" : "copy"} size={15} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canQuarantine && (
        <div className="smh-quarantine-box">
          <Button
            variant="primary"
            disabled={quarantining}
            onClick={() => void quarantineExtras()}
          >
            {quarantining
              ? t("Quarantining…")
              : removableCopies.length === 1
                ? t("Quarantine 1 duplicate copy")
                : t("Quarantine {{count}} duplicate copies", { count: removableCopies.length })}
          </Button>
          <p className="smh-quarantine-box__note">
            {t("Extra copies are moved to local quarantine (reversible), never permanently deleted.")}
          </p>
        </div>
      )}

      {sharedHash && (
        <div className="conflict-evidence-section">
          <span className="section-kicker">{t("SHA-256 fingerprint")}</span>
          <code title={sharedHash}>{sharedHash.slice(0, 16)}…{sharedHash.slice(-8)}</code>
        </div>
      )}

      {onOpenLibrary && (
        <div className="smh-action-row">
          <Button variant="secondary" onClick={() => onOpenLibrary(fileName)}>
            {t("Open in Library")}
          </Button>
        </div>
      )}
    </Panel>
  );
}
