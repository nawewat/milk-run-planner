import React from 'react';
import {
  BookOpen,
  Box,
  ClipboardList,
  Database,
  LayoutDashboard,
  Settings,
  Truck,
  X,
} from 'lucide-react';
import { createT, type Lang, type TranslationKey } from '../../i18n/translations';

export type AppPageId =
  | 'dashboard'
  | 'truck3d'
  | 'orders'
  | 'fg'
  | 'box'
  | 'settings'
  | 'manual';

export const PAGE_LABEL_KEY: Record<AppPageId, TranslationKey> = {
  dashboard: 'navDashboard',
  truck3d: 'navTruck3d',
  orders: 'navOrders',
  fg: 'navFgMaster',
  box: 'navBoxMaster',
  settings: 'navSettings',
  manual: 'navManual',
};

interface NavItem {
  id: AppPageId;
  labelKey: TranslationKey;
  icon: React.FC<{ className?: string }>;
}

const PRIMARY_NAV: readonly NavItem[] = [
  { id: 'dashboard', labelKey: 'navDashboard', icon: LayoutDashboard },
  { id: 'truck3d', labelKey: 'navTruck3d', icon: Truck },
  { id: 'orders', labelKey: 'navOrders', icon: ClipboardList },
  { id: 'fg', labelKey: 'navFgMaster', icon: Database },
  { id: 'box', labelKey: 'navBoxMaster', icon: Box },
  { id: 'settings', labelKey: 'navSettings', icon: Settings },
];

export interface SidebarProps {
  activePage: AppPageId;
  lang: Lang;
  mobileOpen: boolean;
  onSelectPage: (page: AppPageId) => void;
  onChangeLang: (lang: Lang) => void;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  lang,
  mobileOpen,
  onSelectPage,
  onChangeLang,
  onCloseMobile,
}) => {
  const t = createT(lang);

  const handleSelect = (page: AppPageId) => {
    onSelectPage(page);
    onCloseMobile();
  };

  const renderContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white">
      {/* Top: Brand + Primary Nav */}
      <div>
        <div className="flex h-14 items-center justify-between border-b border-slate-100 px-4">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <Truck className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">
                {t('appTitle')}
              </div>
              <div className="text-[10.5px] font-medium text-slate-400">
                {t('appSubtitle')}
              </div>
            </div>
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label={t('close')}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav aria-label="Main Menu" className="px-3 py-4">
          <div className="mb-2 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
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
                        ? 'bg-indigo-600 font-semibold text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-white' : 'text-slate-400'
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

      {/* Bottom: Manual + Language Switch */}
      <div className="border-t border-slate-100 px-3 py-3">
        <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
          {t('navSupport')}
        </div>
        <button
          type="button"
          onClick={() => handleSelect('manual')}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors ${
            activePage === 'manual'
              ? 'bg-indigo-600 font-semibold text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <BookOpen
            className={`h-4 w-4 shrink-0 ${
              activePage === 'manual' ? 'text-white' : 'text-slate-400'
            }`}
          />
          <span>{t('navManual')}</span>
        </button>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
          <span className="text-[11px] font-medium text-slate-500">
            Language
          </span>
          <div className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => onChangeLang('th')}
              className={`px-2 py-0.5 transition-colors ${
                lang === 'th'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              TH
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-2 py-0.5 transition-colors ${
                lang === 'en'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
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
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden w-56 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{renderContent(false)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-64 border-r border-slate-200 bg-white shadow-xl">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
