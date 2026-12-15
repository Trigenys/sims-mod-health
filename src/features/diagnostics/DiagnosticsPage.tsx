import { useEffect, useMemo, useState } from "react";
import { BrandLoader } from "../../components/ui/BrandLoader";
import { Button } from "../../components/ui/Button";
import { LineIcon } from "../../components/ui/LineIcon";
import { Panel } from "../../components/ui/Panel";
import { StatusBadge, type StatusTone } from "../../components/ui/StatusBadge";
import { diagnosticsGateway, type DiagnosticsGateway } from "./diagnostics.gateway";
import type {
  DiagnosticCandidate,
  DiagnosticReport,
  DiagnosticsSnapshot
} from "./diagnostics.types";
import { useI18n } from "../../i18n/i18n";

type DiagnosticsPageProps = {
  gateway?: DiagnosticsGateway;
  embedded?: boolean;
};

export function DiagnosticsPage({
  gateway = diagnosticsGateway,
  embedded = false
}: DiagnosticsPageProps) {
  const { t, tx } = useI18n();
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [telemetryEnabled, setTelemetryEnabled] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(true);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  const analyze = async () => {
    setLoading(true);
    setSnapshot(await gateway.analyze());
    setLoading(false);
  };

  useEffect(() => {
    void analyze();
    gateway
      .getPrivacyPreferences()
      .then((preferences) => {
        setTelemetryEnabled(preferences.diagnosticTelemetryEnabled);
        setPrivacyError(null);
      })
      .catch(() => {
        setTelemetryEnabled(false);
        setPrivacyError("Privacy settings could not be loaded. Diagnostic telemetry remains off.");
      })
      .finally(() => setPrivacyBusy(false));
  }, [gateway]);

  const updateTelemetryConsent = async (enabled: boolean) => {
    setPrivacyBusy(true);
    setPrivacyError(null);

    try {
      const preferences = await gateway.setDiagnosticTelemetryConsent(enabled);
      setTelemetryEnabled(preferences.diagnosticTelemetryEnabled);
    } catch {
      setTelemetryEnabled(false);
      setPrivacyError("Consent could not be saved. Diagnostic telemetry remains off.");
    } finally {
      setPrivacyBusy(false);
    }
  };

  const candidateCount = useMemo(
    () =>
      snapshot?.reports.reduce(
        (total, report) => total + report.candidates.length,
        0
      ) ?? 0,
    [snapshot]
  );

  if (!snapshot) {
    return <BrandLoader compact label={t("Reading local diagnostic reports…")} />;
  }

  return (
    <>
      {!embedded && (
        <section className="diagnostics-heading" aria-labelledby="diagnostics-title">
          <div>
            <p className="eyebrow">{t("GAME REPORTS")}</p>
            <h1 id="diagnostics-title">{t("Diagnostics")}</h1>
            <p className="lede">
              {t("We read supported exception reports and point to mods that may be involved. A match is a clue, not proof.")}
            </p>
          </div>
          <Button variant="primary" onClick={analyze} disabled={loading}>
            {loading ? t("Analyzing…") : t("Analyze reports")}
          </Button>
        </section>
      )}

      {embedded && (
        <div className="health-embedded-actions">
          <div>
            <span className="section-kicker">{t("DIAGNOSTIC EVIDENCE")}</span>
            <strong>{t("Reports show clues, not blame.")}</strong>
          </div>
          <Button variant="secondary" onClick={analyze} disabled={loading}>
            {loading ? t("Analyzing…") : t("Analyze reports")}
          </Button>
        </div>
      )}

      <section className="diagnostics-summary" aria-label={t("Diagnostics summary")}>
        <SummaryFact label={t("Reports")} value={snapshot.reports.length} />
        <SummaryFact label={t("Possible mod matches")} value={candidateCount} />
        <SummaryFact
          label={t("Online identification")}
          value={snapshot.registryState === "ready" ? t("Available") : tx(snapshot.registryState)}
        />
      </section>

      <section className="diagnostics-privacy" aria-label={t("Diagnostic privacy")}>
        <div>
          <span className="section-kicker">{t("PRIVACY")}</span>
          <strong>{t("Diagnostic telemetry is {{state}}", { state: telemetryEnabled ? t("on") : t("off") })}</strong>
          <p>
            {t("Off by default. Only redacted diagnostic summaries may be eligible for telemetry after explicit consent; raw reports are never uploaded automatically.")}
          </p>
          {privacyError && <small role="status">{tx(privacyError)}</small>}
        </div>
        <label className="privacy-toggle">
          <input
            type="checkbox"
            checked={telemetryEnabled}
            disabled={privacyBusy}
            onChange={(event) => void updateTelemetryConsent(event.target.checked)}
          />
          <span>{t("Allow redacted diagnostic telemetry")}</span>
        </label>
      </section>

      {snapshot.registryState !== "ready" && (
        <section className="diagnostics-state" role="status">
          <span aria-hidden="true"><LineIcon name="alert-triangle" size={16} /></span>
          <div>
            <strong>
              {snapshot.registryState === "offline"
                ? t("Online identification unavailable")
                : t("Some mods could not be identified online")}
            </strong>
            <p>
              {t("File names and local report clues are still available.")}{" "}
              {tx(snapshot.registryDetail)}
            </p>
          </div>
        </section>
      )}

      {snapshot.reports.length === 0 ? (
        <Panel className="diagnostics-empty">
          <div className="diagnostics-empty__icon" aria-hidden="true"><LineIcon name="activity" size={22} /></div>
          <div>
            <h2>{t("No supported diagnostic report found")}</h2>
            <p>
              {t("The parser checks recent lastException, lastUIException, MCCC and Better Exceptions reports in the current Sims user folder.")}
            </p>
          </div>
        </Panel>
      ) : (
        <section className="diagnostics-list" aria-label={t("Parsed diagnostic reports")}>
          {snapshot.reports.map((report) => (
            <DiagnosticReportCard
              key={
                report.diagnosticId ??
                report.sourceKind + "-" + report.reportName + "-" + report.observedAt
              }
              report={report}
            />
          ))}
        </section>
      )}
    </>
  );
}

function DiagnosticReportCard({ report }: { report: DiagnosticReport }) {
  const { t, tx } = useI18n();
  const tone = parseTone(report.parseStatus);

  return (
    <Panel as="article" className="diagnostic-report">
      <div className="diagnostic-report__header">
        <div>
          <span className="section-kicker">{sourceLabel(report.sourceKind)}</span>
          <h2>{report.reportName}</h2>
        </div>
        <StatusBadge tone={tone}>{tx(statusLabel(report.parseStatus))}</StatusBadge>
      </div>

      <p className="diagnostic-note">{tx(report.note)}</p>

      {report.telemetryPreview.redactionsApplied > 0 && (
        <div className="privacy-chip">
          <LineIcon name="shield-check" size={14} />
          {t("{{count}} personal/path values redacted from telemetry preview", { count: report.telemetryPreview.redactionsApplied })}
        </div>
      )}

      {report.candidates.length > 0 ? (
        <div className="diagnostic-candidates">
          {report.candidates.map((candidate) => (
            <CandidateCard
              candidate={candidate}
              key={candidate.localFileId}
            />
          ))}
        </div>
      ) : (
        <div className="diagnostic-no-candidate">
          <strong>{t("No installed mod matched this report")}</strong>
          <span>
            {t("We kept the report, but could not link it to an installed mod.")}
          </span>
        </div>
      )}

      {report.observations.length > 0 && (
        <details className="diagnostic-observations">
          <summary>{t("{{count}} clues found", { count: report.observations.length })}</summary>
          <ul>
            {report.observations.map((observation, index) => (
              <li key={observation.kind + "-" + observation.value + "-" + index}>
                <span>{observation.kind}</span>
                <code>{observation.value}</code>
                <small>{observation.context}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function CandidateCard({ candidate }: { candidate: DiagnosticCandidate }) {
  const { t, tx } = useI18n();
  return (
    <article className="diagnostic-candidate">
      <div className="diagnostic-candidate__top">
        <div>
          <span className="section-kicker">{t("POSSIBLE MATCH")}</span>
          <strong>{candidate.relativePath}</strong>
          <small>
            {t("{{score}}% match with this report", { score: candidate.confidenceScore })}
          </small>
        </div>
        <span className={"diagnostic-confidence diagnostic-confidence--" + candidate.confidence}>
          {tx(candidate.confidence)}
        </span>
      </div>

      <div className="diagnostic-evidence">
        {candidate.evidence.map((evidence) => (
          <div key={evidence.kind + "-" + evidence.reference}>
            <span>{evidence.kind}</span>
            <code>{evidence.reference}</code>
            <p>{tx(evidence.explanation)}</p>
          </div>
        ))}
      </div>

      {candidate.canonical && (
        <div className="canonical-match">
          <LineIcon name="circle-check" size={16} />
          <div>
            <strong>
              {candidate.canonical.deterministic
                ? t("Exact mod identified")
                : t("Likely mod identified")}
            </strong>
            <small>
              {t("Identification confidence: {{confidence}}", { confidence: candidate.canonical.confidence })}
            </small>
          </div>
        </div>
      )}
    </article>
  );
}

function SummaryFact({
  label,
  value
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function parseTone(status: string): StatusTone {
  if (status === "parsed") return "healthy";
  if (status === "error") return "danger";
  if (status === "malformed") return "warning";
  return "muted";
}

function statusLabel(status: string) {
  if (status === "parsed") return "Parsed";
  if (status === "malformed") return "Malformed";
  if (status === "unsupported") return "Unsupported";
  if (status === "error") return "Read error";
  return status;
}

function sourceLabel(source: string) {
  if (source === "last_exception") return "LAST EXCEPTION";
  if (source === "last_ui_exception") return "LAST UI EXCEPTION";
  if (source === "mccc") return "MCCC REPORT";
  if (source === "better_exceptions") return "BETTER EXCEPTIONS";
  return source.replaceAll("_", " ").toUpperCase();
}
