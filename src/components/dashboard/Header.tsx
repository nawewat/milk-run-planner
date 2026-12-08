import React from 'react';
import { BookOpen, Box, Database, LayoutDashboard, Truck } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';

export type RibbonTabId = 'plan' | 'fg' | 'box' | 'manual';

export interface HeaderProps {
  activeTab: RibbonTabId;
  lang: Lang;
  onSelectTab: (tab: RibbonTabId) => void;
  onChangeLang: (lang: Lang) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  lang,
  onSelectTab,
  onChangeLang,
}) => {
  const t = createT(lang);

  const tabs: {
    id: RibbonTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'plan', label: t('tabPlan'), icon: LayoutDashboard },
    { id: 'fg', label: t('tabFgMaster'), icon: Database },
    { id: 'box', label: t('tabBoxMaster'), icon: Box },
    { id: 'manual', label: t('tabManual'), icon: BookOpen },
  ];

  return (
    <header className="ribbon-bar sticky top-0 z-30 w-full">
      <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-2 px-3 sm:px-5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onSelectTab('plan')}
          className="flex items-center gap-2 py-2 text-left"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-[3px] bg-[#1d4ed8] text-white">
            <Truck className="h-4 w-4" />
          </span>
          <span className="text-sm font-bold tracking-tight text-slate-900">
            {t('appTitle')}
          </span>
        </button>

        {/* 4 Ribbon Tabs */}
        <nav
          aria-label="Main Navigation"
          className="flex items-center overflow-x-auto"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`ribbon-tab whitespace-nowrap ${
                  active ? 'ribbon-tab-active' : ''
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* TH | EN Language Switch */}
        <div
          className="no-print inline-flex items-center overflow-hidden rounded-[3px] border border-[#cbd5e1] bg-slate-50 text-xs font-bold"
          role="group"
          aria-label="Language Switch"
        >
          <button
            type="button"
            onClick={() => onChangeLang('th')}
            className={`px-2.5 py-1 transition-colors ${
              lang === 'th'
                ? 'bg-[#1d4ed8] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            TH
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`px-2.5 py-1 transition-colors ${
              lang === 'en'
                ? 'bg-[#1d4ed8] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            EN
          </button>
        </div>
      </div>
    </header>
  );
};
