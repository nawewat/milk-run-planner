import React from 'react';
import { ChevronRight, FileSpreadsheet, Menu } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import { PAGE_LABEL_KEY, type AppPageId } from './Sidebar';

export interface HeaderProps {
  activePage: AppPageId;
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  onToggleMobileMenu: () => void;
  onExportExcel: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  lang,
  onChangeLang,
  onToggleMobileMenu,
  onExportExcel,
}) => {
  const t = createT(lang);
  const pageTitle = t(PAGE_LABEL_KEY[activePage]);

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
      {/* Left: Mobile Trigger + Active Page Title & Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="no-print inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <span>{t('appTitle')}</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="truncate text-slate-600">{pageTitle}</span>
          </div>
          <h1 className="truncate text-sm font-bold text-slate-900 sm:text-[15px]">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Right: Quick Export Excel + TH | EN Switch */}
      <div className="no-print flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onExportExcel}
          className="btn-flat"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
          <span className="hidden sm:inline">{t('exportPlan')}</span>
        </button>

        <div
          className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold"
          role="group"
          aria-label="Language"
        >
          <button
            type="button"
            onClick={() => onChangeLang('th')}
            className={`px-2.5 py-1 transition-colors ${
              lang === 'th'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            TH
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`px-2.5 py-1 transition-colors ${
              lang === 'en'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            EN
          </button>
        </div>
      </div>
    </header>
  );
};
