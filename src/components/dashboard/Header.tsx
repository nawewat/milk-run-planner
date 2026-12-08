import React, { useState } from 'react';
import {
  Truck,
  Printer,
  LayoutDashboard,
  Box,
  Database,
  Palette,
  Info,
  X,
  ShieldCheck,
  Layers,
  Maximize2,
} from 'lucide-react';
import {
  TRUCK_MAX_PALLETS,
  PALLET_WIDTH,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_BASE_HEIGHT,
  PALLET_NET_HEIGHT,
  UTILIZATION_THRESHOLD,
} from '../../types/milkrun';

export type MainViewMode = 'all' | 'planner' | 'masterdata' | 'appearance';

export interface HeaderProps {
  viewMode: MainViewMode;
  onViewModeChange: (mode: MainViewMode) => void;
  totalCurrentSkus: number;
  totalNextSkus: number;
  onPrint: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  viewMode,
  onViewModeChange,
  totalCurrentSkus,
  totalNextSkus,
  onPrint,
}) => {
  const [showRulesModal, setShowRulesModal] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-md">
        <div className="mx-auto max-w-[1600px] px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            {/* Brand & Title */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-inner ring-1 ring-white/15">
                <Truck className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                    Milk Run Load Planner &amp; 3D Palletization
                  </h1>
                  <span className="hidden rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-300 ring-1 ring-blue-400/30 md:inline-block">
                    Industrial v1.0
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  ระบบจำลองการจัดเรียงสินค้าขึ้นพาเลท 3 มิติ และวางแผนรถ Milk Run
                </p>
              </div>
            </div>

            {/* Physical Constraint Quick-Badge */}
            <div className="hidden items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-800/80 px-3 py-1.5 text-xs text-slate-200 xl:flex">
              <span className="inline-flex items-center gap-1.5 font-medium text-sky-300">
                <Truck className="h-3.5 w-3.5" />
                {TRUCK_MAX_PALLETS} Pallets/Truck
              </span>
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-200">
                <Maximize2 className="h-3 w-3 text-slate-400" />
                {PALLET_WIDTH.toFixed(2)}×{PALLET_LENGTH.toFixed(2)}×
                {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m
              </span>
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300">
                <Layers className="h-3 w-3" />
                Net H {PALLET_NET_HEIGHT.toFixed(2)}m
              </span>
              <span className="text-slate-600">|</span>
              <span className="font-mono text-[11px] text-amber-300">
                Target ≥ {UTILIZATION_THRESHOLD}%
              </span>
            </div>

            {/* View & Print Controls */}
            <div className="no-print flex items-center gap-2">
              <nav
                aria-label="มุมมองหน้าจอ"
                className="flex items-center rounded-lg border border-slate-700 bg-slate-800/90 p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onViewModeChange('all')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    viewMode === 'all'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                  }`}
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">ภาพรวม</span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange('planner')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    viewMode === 'planner'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">ผังรถ &amp; 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange('masterdata')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    viewMode === 'masterdata'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                  }`}
                >
                  <Database className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Master Data</span>
                  <span className="rounded bg-slate-900/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                    {totalCurrentSkus}+{totalNextSkus}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onViewModeChange('appearance')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                    viewMode === 'appearance'
                      ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                      : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">แต่งรูปกล่อง 3D</span>
                </button>
              </nav>

              <button
                type="button"
                onClick={() => setShowRulesModal(true)}
                title="เงื่อนไขและข้อจำกัดทางกายภาพ (Physical Constraints)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700"
              >
                <Info className="h-3.5 w-3.5 text-sky-400" />
                <span className="hidden md:inline">เงื่อนไขจัดเรียง</span>
              </button>

              <button
                type="button"
                onClick={onPrint}
                title="พิมพ์ใบแผนจัดเรียงสินค้า (Print Load Plan)"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-700"
              >
                <Printer className="h-3.5 w-3.5 text-slate-300" />
                <span className="hidden sm:inline">พิมพ์</span>
              </button>
            </div>
          </div>

          {/* Mobile/Tablet Constraint Strip */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-800 py-1.5 text-[11px] text-slate-300 xl:hidden">
            <span className="font-medium text-sky-300">
              {TRUCK_MAX_PALLETS} Pallets/Truck (1 ชั้น)
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono">
              Pallet {PALLET_WIDTH.toFixed(2)}×{PALLET_LENGTH.toFixed(2)}×
              {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-emerald-300">
              Net H {PALLET_NET_HEIGHT.toFixed(2)}m (Base {PALLET_BASE_HEIGHT.toFixed(2)}m)
            </span>
            <span className="text-slate-600">•</span>
            <span className="font-mono text-amber-300">
              Threshold ≥ {UTILIZATION_THRESHOLD}%
            </span>
          </div>
        </div>
      </header>

      {/* Constraints Reference Modal */}
      {showRulesModal && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rules-modal-title"
          onClick={() => setShowRulesModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2
                    id="rules-modal-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    ข้อจำกัดทางกายภาพและกฎการจัดเรียง (Strict Constraints)
                  </h2>
                  <p className="text-xs text-slate-500">
                    กฎมาตรฐานสำหรับระบบ Milk Run Load Planning &amp; Palletization
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 p-5 text-xs text-slate-700">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-900">
                  1. ขนาดรถและพาเลท (Truck &amp; Pallet Envelope)
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                  <li>
                    รถบรรทุก 1 คันบรรจุได้สูงสุด{' '}
                    <strong className="text-slate-900">
                      {TRUCK_MAX_PALLETS} Pallets
                    </strong>{' '}
                    (วางชั้นเดียว ไม่วางซ้อนพาเลท)
                  </li>
                  <li>
                    พื้นที่พาเลทมาตรฐาน{' '}
                    <strong className="font-mono text-slate-900">
                      {PALLET_WIDTH.toFixed(2)} m (W) × {PALLET_LENGTH.toFixed(2)} m (L)
                    </strong>{' '}
                    ห้ามวางล้นขอบพาเลท
                  </li>
                  <li>
                    ความสูงรวมสูงสุด{' '}
                    <strong className="font-mono text-slate-900">
                      {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)} m
                    </strong>{' '}
                    (หักฐานพาเลท {PALLET_BASE_HEIGHT.toFixed(2)} m เหลือความสูงจัดเรียงสุทธิ{' '}
                    <strong className="font-mono text-emerald-700">
                      {PALLET_NET_HEIGHT.toFixed(2)} m
                    </strong>
                    )
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-900">
                  2. การหมุน 2D และทิศทางบาร์โค้ด (2D Rotation &amp; Outward Label)
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                  <li>
                    อนุญาตให้หมุนกล่องเฉพาะแนวระนาบ 2D (0° / 90° สลับ W-L) เท่านั้น{' '}
                    <strong className="text-rose-700">ห้ามหมุนแกนความสูง (H)</strong>
                  </li>
                  <li>
                    กล่องทุกใบต้องวางชิดขอบด้านนอกของพาเลท (Perimeter / 2-Row)
                    เพื่อให้สแกนบาร์โค้ด/ฉลากได้จากด้านนอกทุกกล่อง ไม่มีกล่องติดอยู่ตรงกลาง
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="font-semibold text-slate-900">
                  3. กฎการซ้อนทับตามประเภทกล่อง (Stacking Rules)
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                  <li>
                    <strong className="text-slate-900">กล่องดำ (BLACK):</strong>{' '}
                    แข็งแรง ซ้อนได้หลายชั้นจนเต็ม {PALLET_NET_HEIGHT.toFixed(2)} m และใช้เป็นฐานรับน้ำหนักด้านล่างได้
                  </li>
                  <li>
                    <strong className="text-amber-800">
                      กล่องกระดาษ (CB1) &amp; กล่องสี (FB1, SN1, FC1, FV1):
                    </strong>{' '}
                    <strong className="text-rose-700">ห้ามซ้อนกัน 2 ชั้นเด็ดขาด</strong>{' '}
                    และต้องวางอยู่เฉพาะชั้นบนสุดเท่านั้น (วางเดี่ยวหรือวางทับบนฐานกล่องดำ)
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <div className="font-semibold text-amber-900">
                  4. เกณฑ์การใช้พื้นที่รถ ({UTILIZATION_THRESHOLD}% Smart Alert)
                </div>
                <p className="mt-1 text-amber-800">
                  หากการใช้พื้นที่รถต่ำกว่า {UTILIZATION_THRESHOLD}% ระบบจะแจ้งเตือนอัตโนมัติและคำนวณรายการสินค้าจาก{' '}
                  <strong>รอบจัดส่งถัดไป (Next Milk Run Cycle)</strong>{' '}
                  ที่เหมาะสมเพื่อเติมเต็มพื้นที่โดยไม่เพิ่มจำนวนรถ
                </p>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                รับทราบ (Close)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
