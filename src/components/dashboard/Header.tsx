import React from 'react';
import { ChevronRight, FileSpreadsheet, Menu, Moon, Sun } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import { PAGE_LABEL_KEY, type AppPageId } from './Sidebar';
import type { AppAccount } from '../../types/account';
import { AccountMenu } from './AccountMenu';

export interface HeaderProps {
  activePage: AppPageId;
  lang: Lang;
  darkMode: boolean;
  onChangeLang: (lang: Lang) => void;
  onToggleDarkMode: () => void;
  onToggleMobileMenu: () => void;
  /** Shown only on pages about the plan (overview, orders). */
  onExportExcel?: () => void;
  account?: AppAccount;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  lang,
  darkMode,
  onChangeLang,
  onToggleDarkMode,
  onToggleMobileMenu,
  onExportExcel,
  account,
}) => {
  const t = createT(lang);
  const pageTitle = t(PAGE_LABEL_KEY[activePage]);

  const mobileTitle = activePage === 'simulator' && lang === 'th' ? 'จัดพาเลต' : pageTitle;

  return (
    <header className="sticky top-0 z-30 flex min-h-14 shrink-0 gap-1 items-center justify-between border-b border-slate-200 bg-white px-2 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
      {/* Left: Mobile Trigger + Active Page Title & Breadcrumb */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="no-print inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
          aria-label="Menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <div className="hidden items-center gap-1.5 text-[11px] sm:flex font-medium text-slate-400 dark:text-slate-500">
            <span>{t('appTitle')}</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="truncate text-slate-600 dark:text-slate-300">
              {pageTitle}
            </span>
          </div>
          <h1 className="text-[13px] min-[360px]:text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-[15px]">
            <span className="min-[360px]:hidden">{mobileTitle}</span>
            <span className="hidden min-[360px]:inline">{pageTitle}</span>
          </h1>
        </div>
      </div>

      {/* Right: Quick Export Excel + Dark/Light + TH | EN */}
      <div className="no-print flex shrink-0 items-center gap-1 sm:gap-2">
        {onExportExcel && (
          <button type="button" onClick={onExportExcel} aria-label={t('exportPlan')} className="btn-flat max-sm:size-9 max-sm:p-0">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span className="hidden sm:inline">{t('exportPlan')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          className="btn-flat px-2.5 max-sm:size-9 max-sm:p-0"
          title={darkMode ? t('lightMode') : t('darkMode')}
          aria-label={darkMode ? t('lightMode') : t('darkMode')}
        >
          {darkMode ? (
            <Sun className="h-3.5 w-3.5 text-amber-400" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-teal-500" />
          )}
        </button>

        <div
          className="inline-flex overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
          role="group"
          aria-label="Language"
        >
          <button
            type="button"
            onClick={() => onChangeLang('th')}
            className={`px-2 py-2 sm:px-2.5 sm:py-1 transition-colors ${
              lang === 'th'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            TH
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`px-2 py-2 sm:px-2.5 sm:py-1 transition-colors ${
              lang === 'en'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            EN
          </button>
        </div>

        {account && <AccountMenu account={account} lang={lang} />}
      </div>
    </header>
  );
};
