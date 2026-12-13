import React from 'react';
import {
  BookOpen,
  Box,
  ClipboardList,
  Database,
  Layers,
  LayoutDashboard,
  LogOut,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { createT, type Lang, type TranslationKey } from '../../i18n/translations';
import type { AppAccount } from '../../types/account';

export type AppPageId =
  | 'dashboard'
  | 'simulator'
  | 'truck3d'
  | 'orders'
  | 'fg'
  | 'box'
  | 'settings'
  | 'manual'
  | 'users';

export const PAGE_LABEL_KEY: Record<AppPageId, TranslationKey> = {
  dashboard: 'navDashboard',
  simulator: 'navSimulator',
  truck3d: 'navTruck3d',
  orders: 'navOrders',
  fg: 'navFgMaster',
  box: 'navBoxMaster',
  settings: 'navSettings',
  manual: 'navManual',
  users: 'navUsers',
};

interface NavItem {
  id: AppPageId;
  labelKey: TranslationKey;
  icon: React.FC<{ className?: string }>;
}

const PRIMARY_NAV: readonly NavItem[] = [
  { id: 'dashboard', labelKey: 'navDashboard', icon: LayoutDashboard },
  { id: 'orders', labelKey: 'navOrders', icon: ClipboardList },
  { id: 'fg', labelKey: 'navFgMaster', icon: Database },
  { id: 'box', labelKey: 'navBoxMaster', icon: Box },
  { id: 'simulator', labelKey: 'navSimulator', icon: Layers },
  { id: 'settings', labelKey: 'navSettings', icon: Settings },
];

export interface SidebarProps {
  activePage: AppPageId;
  lang: Lang;
  darkMode: boolean;
  mobileOpen: boolean;
  onSelectPage: (page: AppPageId) => void;
  onChangeLang: (lang: Lang) => void;
  onToggleDarkMode: () => void;
  onCloseMobile: () => void;
  account?: AppAccount;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  lang,
  darkMode,
  mobileOpen,
  onSelectPage,
  onChangeLang,
  onToggleDarkMode,
  onCloseMobile,
  account,
}) => {
  const t = createT(lang);

  const handleSelect = (page: AppPageId) => {
    onSelectPage(page);
    onCloseMobile();
  };

  const renderContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900">
      {/* Top: Brand + Primary Nav */}
      <div>
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <img src={import.meta.env.BASE_URL + 'milk-run-mark.svg'} width="32" height="32" alt="" className="shrink-0" />
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {t('appTitle')}
              </div>
              <div className="text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
                {t('appSubtitle')}
              </div>
            </div>
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label={t('close')}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label="Main Menu" className="px-3 py-4">
          <div className="mb-2 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t('navGeneral')}
          </div>
          <ul className="space-y-1">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-teal-700 font-semibold text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-white' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    <span>{t(item.labelKey)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      {/* Bottom: Manual + Theme & Language */}
      <div className="space-y-2 border-t border-slate-100 px-3 py-3 dark:border-slate-800">
        <div className="px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {t('navSupport')}
        </div>

        <button
          type="button"
          onClick={() => handleSelect('manual')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
            activePage === 'manual'
              ? 'bg-teal-700 font-semibold text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
          }`}
        >
          <BookOpen
            className={`h-4 w-4 shrink-0 ${
              activePage === 'manual' ? 'text-white' : 'text-slate-400 dark:text-slate-500'
            }`}
          />
          <span>{t('navManual')}</span>
        </button>

        {account?.isAdmin && (
          <button
            type="button"
            onClick={() => handleSelect('users')}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
              activePage === 'users'
                ? 'bg-teal-700 font-semibold text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Users className={`h-4 w-4 shrink-0 ${activePage === 'users' ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`} />
            <span>{t('navUsers')}</span>
          </button>
        )}

        {account && (
          <div className="rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200" title={account.email}>
              {account.displayName || account.email}
            </div>
            {account.displayName && (
              <div className="truncate text-[11px] text-slate-400" title={account.email}>{account.email}</div>
            )}
            <div className="mt-1 flex items-center justify-between gap-2">
              {account.statusSlot}
              <button
                type="button"
                onClick={account.onSignOut}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400"
              >
                <LogOut className="h-3 w-3" />
                {t('signOut')}
              </button>
            </div>
          </div>
        )}

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <span className="inline-flex items-center gap-2">
            {darkMode ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-teal-500" />
            )}
            <span>{darkMode ? t('lightMode') : t('darkMode')}</span>
          </span>
          <span
            className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
              darkMode ? 'bg-teal-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`h-3 w-3 rounded-full bg-white transition-transform ${
                darkMode ? 'translate-x-3' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        {/* Language Switch */}
        <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/80">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Language
          </span>
          <div className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onChangeLang('th')}
              className={`px-2 py-0.5 transition-colors ${
                lang === 'th'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              TH
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-2 py-0.5 transition-colors ${
                lang === 'en'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden w-56 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:block">
        <div className="sticky top-0 h-screen">{renderContent(false)}</div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
