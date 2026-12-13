import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { Lang } from '../../i18n/translations';

/**
 * Split a long list into pages that fit the screen: the page size comes from the space left
 * below the table's top edge and the height of one row, and follows window resizes.
 * The page goes back to 1 whenever `resetKey` changes (a new search or filter).
 */
const MIN_PAGE = 5, MAX_PAGE = 100, MOBILE_PAGE = 10;
/** The pager bar plus the page's bottom padding. */
const BELOW_TABLE = 84;

export function usePagedRows<T>(rows: T[], resetKey: unknown) {
  const tableRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => setPage(0), [resetKey]);

  const hasRows = rows.length > 0;
  useLayoutEffect(() => {
    const fit = () => {
      const el = tableRef.current;
      if (!el) return;
      // Phones stack the table into cards, so a fixed page size reads better there.
      if (window.innerWidth < 768) { setPageSize(MOBILE_PAGE); return; }
      const firstRow = el.querySelector('tbody tr:not([data-group])');
      const rowHeight = firstRow?.getBoundingClientRect().height || 48;
      const headHeight = el.querySelector('thead')?.getBoundingClientRect().height ?? 40;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const space = window.innerHeight - top - headHeight - BELOW_TABLE;
      setPageSize(Math.max(MIN_PAGE, Math.min(MAX_PAGE, Math.floor(space / rowHeight))));
    };
    fit();
    window.addEventListener('resize', fit);
    // Refit when something above the table opens or closes and moves it up or down.
    let lastTop = tableRef.current?.getBoundingClientRect().top;
    const observer = new ResizeObserver(() => {
      const top = tableRef.current?.getBoundingClientRect().top;
      if (top !== undefined && lastTop !== undefined && Math.abs(top - lastTop) > 4) fit();
      lastTop = top;
    });
    observer.observe(document.body);
    return () => {
      window.removeEventListener('resize', fit);
      observer.disconnect();
    };
  }, [hasRows]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const start = current * pageSize;
  const pageRows = useMemo(() => rows.slice(start, start + pageSize), [rows, start, pageSize]);

  // Group header rows (orders by round) take extra space: if the page still runs past the
  // bottom of the screen, drop the rows that do not fit.
  useLayoutEffect(() => {
    const el = tableRef.current;
    if (!el || window.innerWidth < 768 || pageRows.length <= MIN_PAGE) return;
    const over = document.documentElement.scrollHeight - window.innerHeight;
    if (over <= 0) return;
    const rowHeight = el.querySelector('tbody tr:not([data-group])')?.getBoundingClientRect().height || 48;
    setPageSize(Math.max(MIN_PAGE, pageRows.length - Math.ceil(over / rowHeight)));
  }, [pageRows, pageSize]);

  return {
    tableRef,
    pageRows,
    page: current,
    pageCount,
    start,
    total: rows.length,
    setPage,
  };
}

export function TablePager({ lang, page, pageCount, start, shown, total, onPage }: {
  lang: Lang; page: number; pageCount: number; start: number; shown: number; total: number;
  onPage: (page: number) => void;
}) {
  if (total === 0) return null;
  const th = lang === 'th';
  const go = (p: number) => onPage(Math.max(0, Math.min(pageCount - 1, p)));
  const btn = 'btn-flat !px-2 disabled:opacity-40';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
      <span>
        {th
          ? `รายการที่ ${(start + 1).toLocaleString()}–${(start + shown).toLocaleString()} จาก ${total.toLocaleString()}`
          : `${(start + 1).toLocaleString()}–${(start + shown).toLocaleString()} of ${total.toLocaleString()}`}
      </span>
      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <button type="button" className={btn} disabled={page === 0} onClick={() => go(0)} aria-label={th ? 'หน้าแรก' : 'First page'}>
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={btn} disabled={page === 0} onClick={() => go(page - 1)}>
            <ChevronLeft className="h-3.5 w-3.5" /><span className="hidden sm:inline">{th ? 'ก่อนหน้า' : 'Previous'}</span>
          </button>
          <label className="flex items-center gap-1 px-1">
            <span className="sr-only">{th ? 'หน้า' : 'Page'}</span>
            <input type="number" min={1} max={pageCount} value={page + 1}
              onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1) go(n - 1); }}
              className="input-compact !w-14 text-center" />
            <span>/ {pageCount.toLocaleString()}</span>
          </label>
          <button type="button" className={btn} disabled={page >= pageCount - 1} onClick={() => go(page + 1)}>
            <span className="hidden sm:inline">{th ? 'ถัดไป' : 'Next'}</span><ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={btn} disabled={page >= pageCount - 1} onClick={() => go(pageCount - 1)} aria-label={th ? 'หน้าสุดท้าย' : 'Last page'}>
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
