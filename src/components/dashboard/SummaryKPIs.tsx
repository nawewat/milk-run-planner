import React from 'react';
import {
  Truck,
  LayoutGrid,
  Gauge,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Package,
} from 'lucide-react';
import {
  TRUCK_MAX_PALLETS,
  UTILIZATION_THRESHOLD,
  type LoadPlanResult,
} from '../../types/milkrun';

export interface SummaryKPIsProps {
  plan: LoadPlanResult;
  isPreviewingProjected?: boolean;
}

export const SummaryKPIs: React.FC<SummaryKPIsProps> = ({
  plan,
  isPreviewingProjected = false,
}) => {
  const isOptimal = plan.overallUtilizationPct >= UTILIZATION_THRESHOLD;
  const clampedOverall = Math.max(0, Math.min(100, plan.overallUtilizationPct));
  const clampedSlotPct = Math.max(0, Math.min(100, plan.palletSlotUtilizationPct));
  const emptySlots = Math.max(0, plan.truckCapacityPallets - plan.totalPallets);

  const mixedCount = plan.pallets.filter((p) => p.palletType === 'MIXED').length;
  const blackOnlyCount = plan.pallets.filter(
    (p) => p.palletType === 'BLACK_ONLY'
  ).length;
  const topOnlyCount = plan.pallets.filter(
    (p) => p.palletType === 'TOP_ONLY'
  ).length;
  const totalBoxes = plan.pallets.reduce((sum, p) => sum + p.boxCount, 0);
  const nextCycleBoxCount = plan.pallets.reduce(
    (sum, p) =>
      sum +
      p.layers.reduce(
        (lsum, layer) =>
          lsum + layer.boxes.filter((b) => b.fromNextCycle).length,
        0
      ),
    0
  );

  return (
    <section aria-label="ตัวชี้วัดหลักของการจัดเรียงสินค้า">
      {isPreviewingProjected && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800">
          <Eye className="h-4 w-4 shrink-0 text-indigo-600" />
          <span>
            กำลังแสดงตัวอย่างผลลัพธ์หลังดึงออเดอร์รอบถัดไป (Projected Plan Preview) — ยังไม่ได้บันทึกเปลี่ยนแปลงจริง
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Trucks Used */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                จำนวนรถที่ใช้ (Trucks Used)
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-slate-900">
                  {plan.trucksUsed}
                </span>
                <span className="text-sm font-semibold text-slate-500">คัน</span>
              </div>
            </div>
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                plan.trucksUsed > 1
                  ? 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200'
                  : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
              }`}
            >
              <Truck className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
              ความจุรวม {plan.truckCapacityPallets} Pallets
            </span>
            <span className="rounded-md bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-500 ring-1 ring-slate-200/80">
              {TRUCK_MAX_PALLETS}/คัน (1 ชั้น)
            </span>
            {plan.trucksUsed > 1 && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700 ring-1 ring-indigo-200">
                Multi-Truck
              </span>
            )}
          </div>
        </div>

        {/* KPI 2: Total Pallets */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                จำนวน Pallet รวม (Total Pallets)
              </p>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-slate-900">
                  {plan.totalPallets}
                </span>
                <span className="font-mono text-base font-semibold text-slate-400">
                  / {plan.truckCapacityPallets}
                </span>
                <span className="text-xs font-medium text-slate-500">Pallets</span>
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200">
              <LayoutGrid className="h-5 w-5" />
            </div>
          </div>

          {/* Visual Gauge */}
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-medium text-slate-600">
                Pallet Slot Fill:{' '}
                <strong className="font-mono text-slate-900">
                  {plan.palletSlotUtilizationPct.toFixed(1)}%
                </strong>
              </span>
              <span className="font-mono text-slate-500">
                ว่าง {emptySlots} ช่อง
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/70">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  clampedSlotPct >= UTILIZATION_THRESHOLD
                    ? 'bg-emerald-500'
                    : clampedSlotPct >= 70
                      ? 'bg-sky-500'
                      : 'bg-amber-500'
                }`}
                style={{ width: `${clampedSlotPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* KPI 3: Overall Truck Utilization % */}
        <div
          className={`relative overflow-hidden rounded-2xl border p-4 shadow-xs transition-all hover:shadow-md ${
            isOptimal
              ? 'border-emerald-200 bg-gradient-to-br from-white to-emerald-50/40'
              : 'border-amber-300 bg-gradient-to-br from-white to-amber-50/50'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-600">
                % การใช้พื้นที่รถ (Overall Utilization)
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <span
                  className={`font-mono text-3xl font-extrabold tracking-tight ${
                    isOptimal ? 'text-emerald-700' : 'text-amber-600'
                  }`}
                >
                  {plan.overallUtilizationPct.toFixed(1)}%
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    isOptimal
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {isOptimal ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" />
                      <span>≥ {UTILIZATION_THRESHOLD}%</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3 w-3" />
                      <span>&lt; {UTILIZATION_THRESHOLD}%</span>
                    </>
                  )}
                </span>
              </div>
            </div>
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isOptimal
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              <Gauge className="h-5 w-5" />
            </div>
          </div>

          {/* Utilization Bar with 90% Threshold Marker */}
          <div className="mt-3">
            <div className="relative h-2.5 w-full rounded-full bg-slate-200/80">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isOptimal ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${clampedOverall}%` }}
              />
              {/* 90% Threshold Marker */}
              <div
                className="absolute -top-1 bottom-[-4px] w-0.5 bg-slate-800"
                style={{ left: `${UTILIZATION_THRESHOLD}%` }}
                title={`เกณฑ์มาตรฐาน ${UTILIZATION_THRESHOLD}%`}
              />
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
              <span>
                Slots{' '}
                <strong className="font-mono text-slate-900">
                  {plan.palletSlotUtilizationPct.toFixed(0)}%
                </strong>
              </span>
              <span className="text-slate-300">•</span>
              <span>
                Avg H{' '}
                <strong className="font-mono text-slate-900">
                  {plan.avgPalletHeightUtilizationPct.toFixed(0)}%
                </strong>
              </span>
              <span className="text-slate-300">•</span>
              <span>
                Avg Vol{' '}
                <strong className="font-mono text-slate-900">
                  {plan.avgPalletVolumeUtilizationPct.toFixed(0)}%
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* KPI 4: Pallet Mix & Total Boxes */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition-shadow hover:shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                สรุปการผสม Pallet &amp; กล่องรวม
              </p>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold tracking-tight text-slate-900">
                  {totalBoxes}
                </span>
                <span className="text-sm font-semibold text-slate-500">กล่อง</span>
                {nextCycleBoxCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 ring-1 ring-teal-200">
                    <Package className="h-3 w-3" />+{nextCycleBoxCount} รอบถัดไป
                  </span>
                )}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 ring-1 ring-violet-200">
              <Layers className="h-5 w-5" />
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-lg bg-blue-50/80 px-1.5 py-1 ring-1 ring-blue-100">
              <div className="font-mono text-xs font-bold text-blue-700">
                {mixedCount}
              </div>
              <div className="truncate text-[10px] font-medium text-blue-600">
                ผสม (Mixed)
              </div>
            </div>
            <div className="rounded-lg bg-slate-100 px-1.5 py-1 ring-1 ring-slate-200/80">
              <div className="font-mono text-xs font-bold text-slate-800">
                {blackOnlyCount}
              </div>
              <div className="truncate text-[10px] font-medium text-slate-600">
                ดำล้วน (Blk)
              </div>
            </div>
            <div className="rounded-lg bg-amber-50/80 px-1.5 py-1 ring-1 ring-amber-200/70">
              <div className="font-mono text-xs font-bold text-amber-800">
                {topOnlyCount}
              </div>
              <div className="truncate text-[10px] font-medium text-amber-700">
                บนล้วน (Top)
              </div>
            </div>
          </div>

          {plan.unplacedItems.length > 0 && (
            <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-rose-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                จัดวางไม่ได้ {plan.unplacedItems.length} รายการ (ตรวจสอบขนาดกล่อง)
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
