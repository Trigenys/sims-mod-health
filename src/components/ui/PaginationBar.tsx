import { useI18n } from "../../i18n/i18n";
import { LineIcon } from "./LineIcon";

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

type PaginationBarProps = {
  totalItems: number;
  page: number;
  pageSize: PageSize;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSize) => void;
  virtualized?: boolean;
  onToggleVirtualized?: (enabled: boolean) => void;
};

export function PaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  virtualized = false,
  onToggleVirtualized
}: PaginationBarProps) {
  const { t, locale } = useI18n();
  const formatNum = (n: number) => n.toLocaleString(locale === "fr" ? "fr-FR" : "en-US");
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const pageNumbers = buildPageWindow(safePage, totalPages);

  return (
    <nav className="smh-pagination" aria-label={t("Pagination")}>
      <div className="smh-pagination__summary" aria-live="polite">
        {virtualized
          ? t("Showing all {{total}} items (virtual scroll)", { total: formatNum(totalItems) })
          : t("Showing {{start}}–{{end}} of {{total}}", {
              start: formatNum(start),
              end: formatNum(end),
              total: formatNum(totalItems)
            })}
      </div>

      <div className="smh-pagination__controls">
        {onToggleVirtualized && totalItems > 100 && (
          <button
            type="button"
            className={virtualized ? "smh-page-mode smh-page-mode--active" : "smh-page-mode"}
            aria-pressed={virtualized}
            onClick={() => onToggleVirtualized(!virtualized)}
          >
            {virtualized ? t("Switch to pages") : t("Continuous scroll")}
          </button>
        )}

        {!virtualized && (
          <>
            <label className="smh-page-size">
              <span>{t("Per page")}</span>
              <select
                aria-label={t("Items per page")}
                value={pageSize}
                onChange={(event) => onPageSizeChange(Number(event.target.value) as PageSize)}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>

            <div className="smh-page-buttons">
              <button
                type="button"
                className="smh-page-btn"
                disabled={safePage <= 1}
                onClick={() => onPageChange(safePage - 1)}
                aria-label={t("Previous page")}
              >
                <LineIcon name="chevron-left" />
              </button>

              {pageNumbers.map((entry, idx) =>
                entry === "ellipsis" ? (
                  <span key={"e-" + idx} className="smh-page-ellipsis" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={entry}
                    type="button"
                    className={entry === safePage ? "smh-page-btn smh-page-btn--active" : "smh-page-btn"}
                    aria-current={entry === safePage ? "page" : undefined}
                    onClick={() => onPageChange(entry)}
                  >
                    {entry}
                  </button>
                )
              )}

              <button
                type="button"
                className="smh-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => onPageChange(safePage + 1)}
                aria-label={t("Next page")}
              >
                <LineIcon name="chevron-right" />
              </button>
            </div>

            <span className="smh-page-indicator">
              {t("Page {{page}} of {{total}}", { page: safePage, total: totalPages })}
            </span>
          </>
        )}
      </div>
    </nav>
  );
}

function buildPageWindow(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  if (current > 3) pages.push("ellipsis");
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (current < total - 2) pages.push("ellipsis");
  pages.push(total);
  return pages;
}
