import React from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  Home,
  Menu,
  Printer,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { ERP_SCREEN_META, type ErpScreenId } from './ErpSidebar';

export interface HeaderProps {
  activeScreen: ErpScreenId;
  onNavigate: (screen: ErpScreenId) => void;
  onToggleMobileSidebar: () => void;
  onExportExcel: () => void;
  onReset: () => void;
  onPrint: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeScreen,
  onNavigate,
  onToggleMobileSidebar,
  onExportExcel,
  onReset,
  onPrint,
}) => {
  const screenMeta = ERP_SCREEN_META[activeScreen];

  return (
    <header className="erp-topbar sticky top-0 z-30 h-[42px] w-full">
      <div className="flex h-full items-center justify-between gap-2 px-2.5 sm:px-3">
        {/* Left: Menu Trigger + Brand + Active Program ID Breadcrumb */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            className="no-print inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-white/25 bg-white/10 text-white hover:bg-white/20 lg:hidden"
            aria-label="เปิดเมนู"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('MR0101')}
            className="flex shrink-0 items-center gap-1.5 rounded-[2px] bg-white/12 px-2 py-0.5 text-left ring-1 ring-white/25 hover:bg-white/20"
          >
            <Truck className="h-4 w-4 text-amber-300" />
            <span className="font-mono text-xs font-extrabold tracking-wider text-white">
              MILK-RUN ERP
            </span>
          </button>

          <div className="hidden min-w-0 items-center gap-1.5 truncate text-xs text-sky-100 sm:flex">
            <span className="text-sky-200/80">Home</span>
            <span className="text-sky-300/70">/</span>
            <span className="rounded-[2px] bg-[#103c7d] px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-200">
              {screenMeta.id}
            </span>
            <span className="truncate font-semibold text-white">
              {screenMeta.titleEn}
            </span>
          </div>
        </div>

        {/* Right: Classic G-TAP White Pill Bar */}
        <div className="no-print flex shrink-0 items-center gap-1.5">
          <div className="flex items-center divide-x divide-[#b8cce4] rounded-[2px] border border-[#13478e] bg-white text-[11.5px] font-semibold text-[#153e75] shadow-2xs">
            <button
              type="button"
              onClick={() => onNavigate('MR0101')}
              className="inline-flex items-center gap-1 px-2 py-1 hover:bg-[#e5effa]"
              title="Home (MR0101)"
            >
              <Home className="h-3.5 w-3.5 text-[#1a5eb8]" />
              <span className="hidden md:inline">Home</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('HP0401')}
              className={`inline-flex items-center gap-1 px-2 py-1 hover:bg-[#e5effa] ${
                activeScreen === 'HP0401' ? 'bg-[#dce9f9] font-bold' : ''
              }`}
              title="คู่มือการใช้งาน (HP0401)"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#1a5eb8]" />
              <span className="hidden sm:inline">Manual</span>
            </button>
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1 px-2 py-1 hover:bg-[#e5effa]"
              title="Export Load Plan (.xlsx)"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              <span className="hidden lg:inline">Export Excel</span>
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 hover:bg-[#e5effa]"
              title="Reset Active Preset"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden xl:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1 px-2 py-1 hover:bg-[#e5effa]"
              title="Print"
            >
              <Printer className="h-3.5 w-3.5 text-slate-600" />
            </button>
            <div className="hidden items-center gap-2 bg-[#f3f7fc] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[#2c4e7a] xl:flex">
              <span>
                Co: <strong className="text-[#103463]">T</strong>
              </span>
              <span>
                Site: <strong className="text-[#103463]">2</strong>
              </span>
              <span>
                Dept: <strong className="text-[#103463]">LOG</strong>
              </span>
              <span>
                User: <strong className="text-[#103463]">Planner</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
