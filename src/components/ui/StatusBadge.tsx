import { LineIcon } from "./LineIcon";

export type StatusTone = "healthy" | "update" | "warning" | "muted" | "danger";

const toneIcons: Record<StatusTone, string> = {
  healthy: "circle-check",
  update: "arrow-up-circle",
  warning: "alert-triangle",
  muted: "help-circle",
  danger: "x-circle"
};

type StatusBadgeProps = {
  tone: StatusTone;
  children: string;
};

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span className={`status-badge status-badge--${tone}`}>
      <span className="status-badge__symbol" aria-hidden="true">
        <LineIcon name={toneIcons[tone]} className="status-badge__icon" size={14} />
      </span>
      <span>{children}</span>
    </span>
  );
}
