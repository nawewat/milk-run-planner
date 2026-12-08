import React, { useState } from 'react';
import {
  BookOpen,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Gauge,
  Package,
  Palette,
  X,
} from 'lucide-react';
import { UTILIZATION_THRESHOLD } from '../../types/milkrun';

export type ErpScreenId =
  | 'MR0101'
  | 'MR0102'
  | 'MM0201'
  | 'MM0202'
  | 'MM0203'
  | 'IO0301'
  | 'HP0401';

export interface ErpScreenMeta {
  id: ErpScreenId;
  moduleCode: string;
  moduleLabel: string;
  titleEn: string;
  titleTh: string;
}

export const ERP_SCREEN_META: Record<ErpScreenId, ErpScreenMeta> = {
  MR0101: {
    id: 'MR0101',
    moduleCode: 'MR',
    moduleLabel: 'MR - Milk Run Planning',
    titleEn: 'Load Summary & Alert',
    titleTh: 'สรุปแผนและแจ้งเตือน',
  },
  MR0102: {
    id: 'MR0102',
    moduleCode: 'MR',
    moduleLabel: 'MR - Milk Run Planning',
    titleEn: '3D Truck & Pallet Simulator',
    titleTh: 'จำลองรถและพาเลท 3D',
  },
  MM0201: {
    id: 'MM0201',
    moduleCode: 'MM',
    moduleLabel: 'MM - Master Maintenance',
    titleEn: 'Box Master (Master กล่อง)',
    titleTh: 'ข้อมูล Master กล่อง',
  },
  MM0202: {
    id: 'MM0202',
    moduleCode: 'MM',
    moduleLabel: 'MM - Master Maintenance',
    titleEn: 'Order / SKU Master Data',
    titleTh: 'ข้อมูลออเดอร์และ SKU',
  },
  MM0203: {
    id: 'MM0203',
    moduleCode: 'MM',
    moduleLabel: 'MM - Master Maintenance',
    titleEn: 'Container 3D Appearance',
    titleTh: 'แต่งรูปและลักษณะกล่อง 3D',
  },
  IO0301: {
    id: 'IO0301',
    moduleCode: 'IO',
    moduleLabel: 'IO - Excel / CSV Transfer',
    titleEn: 'Upload / Export Excel & CSV',
    titleTh: 'นำเข้า/ส่งออก Excel & CSV',
  },
  HP0401: {
    id: 'HP0401',
    moduleCode: 'HP',
    moduleLabel: 'HP - User Manual',
    titleEn: 'User Manual',
    titleTh: 'คู่มือการใช้งาน (Manual)',
  },
};

interface SidebarGroup {
  code: string;
  label: string;
  items: {
    id: ErpScreenId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[];
}

const SIDEBAR_GROUPS: readonly SidebarGroup[] = [
  {
    code: 'MR',
    label: 'MR - Milk Run Planning',
    items: [
      { id: 'MR0101', label: 'Load Summary & Alert', icon: Gauge },
      { id: 'MR0102', label: '3D Truck & Pallet Simulator', icon: Box },
    ],
  },
  {
    code: 'MM',
    label: 'MM - Master Maintenance',
    items: [
      { id: 'MM0201', label: 'Master กล่อง (Box Master)', icon: Package },
      { id: 'MM0202', label: 'Order / SKU Master Data', icon: Database },
      { id: 'MM0203', label: 'Container 3D Appearance', icon: Palette },
    ],
  },
  {
    code: 'IO',
    label: 'IO - Excel / CSV Transfer',
    items: [
      { id: 'IO0301', label: 'Upload / Export Excel & CSV', icon: FileSpreadsheet },
    ],
  },
  {
    code: 'HP',
    label: 'HP - User Manual',
    items: [
      { id: 'HP0401', label: 'คู่มือการใช้งาน (Manual)', icon: BookOpen },
    ],
  },
];

export interface ErpSidebarProps {
  activeScreen: ErpScreenId;
  collapsed: boolean;
  mobileOpen: boolean;
  trucksUsed: number;
  totalPallets: number;
  truckCapacityPallets: number;
  overallUtilizationPct: number;
  totalSkus: number;
  onSelectScreen: (screen: ErpScreenId) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

export const ErpSidebar: React.FC<ErpSidebarProps> = ({
  activeScreen,
  collapsed,
  mobileOpen,
  trucksUsed,
  totalPallets,
  truckCapacityPallets,
  overallUtilizationPct,
  totalSkus,
  onSelectScreen,
  onToggleCollapse,
  onCloseMobile,
}) => {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    MR: true,
    MM: true,
    IO: true,
    HP: true,
  });

  const isOptimal = overallUtilizationPct >= UTILIZATION_THRESHOLD;

  const toggleGroup = (code: string) => {
    setExpandedGroups((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const renderTree = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col">
      {/* TreeView Environment Bar */}
      <div className="flex items-center justify-between border-b border-[#b8cce4] bg-[#c7dcf4] px-2.5 py-1.5">
        {(!collapsed || isMobileDrawer) && (
          <span className="truncate font-mono text-[11px] font-bold text-[#103463]">
            @MilkRun Prod@
          </span>
        )}
        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-[2px] p-0.5 text-[#173a66] hover:bg-[#b5d0ee]"
            aria-label="ปิดเมนู"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'ขยายเมนู (Expand)' : 'ย่อเมนู (Collapse)'}
            className="rounded-[2px] p-0.5 text-[#173a66] hover:bg-[#b5d0ee]"
            aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* Tree Navigation */}
      <nav aria-label="ERP TreeView Menu" className="flex-1 overflow-y-auto py-1.5">
        {collapsed && !isMobileDrawer ? (
          <div className="flex flex-col items-center gap-1 px-1">
            {SIDEBAR_GROUPS.flatMap((group) => group.items).map((item) => {
              const Icon = item.icon;
              const active = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={`[${item.id}] ${item.label}`}
                  onClick={() => onSelectScreen(item.id)}
                  className={`flex h-8 w-8 items-center justify-center rounded-[2px] border transition-colors ${
                    active
                      ? 'border-[#1a5eb8] bg-[#1a5eb8] text-white'
                      : 'border-transparent text-[#173a66] hover:border-[#9ab6d8] hover:bg-[#cbe0f7]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        ) : (
          <ul className="space-y-1 px-1.5">
            {SIDEBAR_GROUPS.map((group) => {
              const isOpen = expandedGroups[group.code] ?? true;
              return (
                <li key={group.code}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.code)}
                    className="flex w-full items-center gap-1.5 rounded-[2px] px-1.5 py-1 text-left text-[11.5px] font-bold text-[#103463] hover:bg-[#cbe0f7]"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#3c6ca8]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#3c6ca8]" />
                    )}
                    {isOpen ? (
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#c98b1e]" />
                    ) : (
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[#c98b1e]" />
                    )}
                    <span className="truncate">{group.label}</span>
                  </button>

                  {isOpen && (
                    <ul className="mt-0.5 space-y-0.5 pl-4">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = activeScreen === item.id;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => {
                                onSelectScreen(item.id);
                                if (isMobileDrawer) onCloseMobile();
                              }}
                              className={`flex w-full items-center gap-1.5 rounded-[2px] border px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                                active
                                  ? 'border-[#154e9a] bg-[#1a5eb8] font-bold text-white shadow-2xs'
                                  : 'border-transparent text-[#173a66] hover:border-[#9ab6d8] hover:bg-[#eef5fd]'
                              }`}
                            >
                              <Icon
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  active ? 'text-white' : 'text-[#2c62a6]'
                                }`}
                              />
                              <span
                                className={`shrink-0 font-mono text-[10px] ${
                                  active ? 'text-sky-200' : 'text-[#486e9c]'
                                }`}
                              >
                                [{item.id}]
                              </span>
                              <span className="truncate">{item.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      {/* Compact Live Status Footer */}
      {(!collapsed || isMobileDrawer) && (
        <div className="border-t border-[#b8cce4] bg-[#cfe2f3]/80 p-2 text-[11px] text-[#153e75]">
          <div className="grid grid-cols-2 gap-1 font-mono">
            <div className="rounded-[2px] border border-[#b8cce4] bg-white px-1.5 py-1">
              <div className="text-[9.5px] text-slate-500">Trucks / Pallets</div>
              <div className="font-bold text-slate-900">
                {trucksUsed}T • {totalPallets}/{truckCapacityPallets}P
              </div>
            </div>
            <div className="rounded-[2px] border border-[#b8cce4] bg-white px-1.5 py-1">
              <div className="text-[9.5px] text-slate-500">Util / SKUs</div>
              <div
                className={`font-bold ${
                  isOptimal ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {overallUtilizationPct.toFixed(1)}% • {totalSkus}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`no-print erp-sidebar hidden shrink-0 transition-all duration-150 lg:block ${
          collapsed ? 'w-[42px]' : 'w-[248px]'
        }`}
      >
        <div className="sticky top-[42px] h-[calc(100vh-42px)]">
          {renderTree(false)}
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="เมนูหลัก ERP"
        >
          <div
            className="fixed inset-0 bg-slate-950/45"
            onClick={onCloseMobile}
          />
          <aside className="erp-sidebar relative z-10 h-full w-[264px] shadow-xl">
            {renderTree(true)}
          </aside>
        </div>
      )}
    </>
  );
};
