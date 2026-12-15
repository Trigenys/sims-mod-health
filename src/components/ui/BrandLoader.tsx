import brandLogo from "../../assets/brand-logo.svg";

type BrandLoaderProps = {
  label: string;
  detail?: string;
  compact?: boolean;
};

export function BrandLoader({ label, detail, compact = false }: BrandLoaderProps) {
  return (
    <section
      className={compact ? "smh-loader smh-loader--compact" : "smh-loader"}
      role="status"
      aria-live="polite"
    >
      <div className="smh-loader__orbit" aria-hidden="true">
        <span className="smh-loader__ring" />
        <span className="smh-loader__accent" />
        <img className="smh-loader__logo" src={brandLogo} alt="" />
      </div>
      <div className="smh-loader__copy">
        <strong>{label}</strong>
        {detail && <p>{detail}</p>}
      </div>
      {!compact && (
        <div className="smh-loader__skeletons" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      )}
    </section>
  );
}
