import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Gauge,
  Layers,
  LayoutGrid,
  Truck,
} from 'lucide-react';
import {
  TRUCK_FLOOR_BAYS,
  TRUCK_MAX_PALLETS,
  TRUCK_PALLET_TIERS,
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
  const clampedSlotPct = Math.max(
    0,
    Math.min(100, plan.palletSlotUtilizationPct)
  );
  const emptySlots = Math.max(0, plan.truckCapacityPallets - plan.totalPallets);

  const mixedCount = plan.pallets.filter((p) => p.palletType === 'MIXED').length;
  const blackOnlyCount = plan.pallets.filter(
    (p) => p.palletType === 'BLACK_ONLY'
  ).length;
  const topOnlyCount = plan.pallets.filter(
    (p) => p.palletType === 'TOP_ONLY'
  ).length;
  const tier1Count = plan.pallets.filter((p) => p.tier === 1).length;
  const tier2Count = plan.pallets.filter((p) => p.tier === 2).length;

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
    <section aria-label="Load Plan KPIs" className="space-y-2">
      {isPreviewingProjected && (
        <div className="flex items-center gap-2 rounded-[2px] border border-[#1a5eb8] bg-[#e6f0fb] px-3 py-1.5 text-xs font-bold text-[#103463]">
          <Eye className="h-4 w-4 shrink-0 text-[#1a5eb8]" />
          <span>PREVIEW MODE: แสดงผลจำลองหลังดึงรอบถัดไป (ยังไม่บันทึกจริง)</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Trucks Used */}
        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center justify-between">
            <span>จำนวนรถ (Trucks Used)</span>
            <Truck className="h-3.5 w-3.5 text-[#1a5eb8]" />
          </div>
          <div className="p-2.5">
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {plan.trucksUsed}
                </span>
                <span className="text-xs font-bold text-slate-600">คัน</span>
              </div>
              <span className="rounded-[2px] border border-[#b8cce4] bg-[#f0f6fc] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#153e75]">
                {TRUCK_FLOOR_BAYS}B × {TRUCK_PALLET_TIERS}T = {TRUCK_MAX_PALLETS}/คัน
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-1.5 font-mono text-[11px] text-slate-600">
              <span>Cap: {plan.truckCapacityPallets} Pallets</span>
              <span>
                T1: <strong>{tier1Count}</strong> | T2: <strong>{tier2Count}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: Total Pallets */}
        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center justify-between">
            <span>จำนวน Pallet รวม (Pallets)</span>
            <LayoutGrid className="h-3.5 w-3.5 text-[#1a5eb8]" />
          </div>
          <div className="p-2.5">
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {plan.totalPallets}
                </span>
                <span className="font-mono text-sm font-semibold text-slate-400">
                  / {plan.truckCapacityPallets}
                </span>
              </div>
              <span className="font-mono text-[11px] font-bold text-slate-600">
                ว่าง {emptySlots}
              </span>
            </div>
            <div className="mt-2">
              <div className="h-2 w-full overflow-hidden rounded-[1px] border border-[#b8cce4] bg-[#eef4fb]">
                <div
                  className={`h-full transition-all duration-300 ${
                    clampedSlotPct >= UTILIZATION_THRESHOLD
                      ? 'bg-emerald-600'
                      : 'bg-[#2b73cf]'
                  }`}
                  style={{ width: `${clampedSlotPct}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10.5px] text-slate-600">
                <span>Slot Fill</span>
                <strong>{plan.palletSlotUtilizationPct.toFixed(1)}%</strong>
              </div>
            </div>
          </div>
        </div>

        {/* KPI 3: Overall Truck Utilization % */}
        <div
          className={`erp-panel overflow-hidden ${
            isOptimal ? 'border-emerald-400' : 'border-amber-500'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b px-2.5 py-1.5 text-[12.5px] font-bold ${
              isOptimal
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-amber-300 bg-[#fffbe6] text-[#6b4f00]'
            }`}
          >
            <span>การใช้พื้นที่รถ (Utilization)</span>
            <Gauge className="h-3.5 w-3.5" />
          </div>
          <div className="p-2.5">
            <div className="flex items-center justify-between">
              <span
                className={`font-mono text-2xl font-extrabold ${
                  isOptimal ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {plan.overallUtilizationPct.toFixed(1)}%
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${
                  isOptimal
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                    : 'border-amber-400 bg-amber-100 text-amber-900'
                }`}
              >
                {isOptimal ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />≥ {UTILIZATION_THRESHOLD}%
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" />&lt; {UTILIZATION_THRESHOLD}%
                  </>
                )}
              </span>
            </div>

            <div className="mt-2">
              <div className="relative h-2 w-full rounded-[1px] border border-[#b8cce4] bg-slate-100">
                <div
                  className={`h-full transition-all duration-300 ${
                    isOptimal ? 'bg-emerald-600' : 'bg-amber-500'
                  }`}
                  style={{ width: `${clampedOverall}%` }}
                />
                <div
                  className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-900"
                  style={{ left: `${UTILIZATION_THRESHOLD}%` }}
                  title={`Threshold ${UTILIZATION_THRESHOLD}%`}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10.5px] text-slate-600">
                <span>S:{plan.palletSlotUtilizationPct.toFixed(0)}%</span>
                <span>H:{plan.avgPalletHeightUtilizationPct.toFixed(0)}%</span>
                <span>V:{plan.avgPalletVolumeUtilizationPct.toFixed(0)}%</span>
              </div>
            </div>
          </div>
        </div>

        {/* KPI 4: Pallet Mix & Total Boxes */}
        <div className="erp-panel overflow-hidden">
          <div className="erp-panel-header flex items-center justify-between">
            <span>สรุปการผสม &amp; กล่องรวม</span>
            <Layers className="h-3.5 w-3.5 text-[#1a5eb8]" />
          </div>
          <div className="p-2.5">
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-extrabold text-slate-900">
                  {totalBoxes}
                </span>
                <span className="text-xs font-bold text-slate-600">กล่อง</span>
              </div>
              {nextCycleBoxCount > 0 && (
                <span className="rounded-[2px] border border-teal-300 bg-teal-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-teal-800">
                  +{nextCycleBoxCount} Next
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1 text-center font-mono text-[10.5px]">
              <div className="rounded-[2px] border border-[#b8cce4] bg-[#eef5fd] py-0.5">
                <strong className="text-[#153e75]">{mixedCount}</strong>{' '}
                <span className="text-slate-600">Mix</span>
              </div>
              <div className="rounded-[2px] border border-slate-300 bg-slate-100 py-0.5">
                <strong className="text-slate-900">{blackOnlyCount}</strong>{' '}
                <span className="text-slate-600">TP</span>
              </div>
              <div className="rounded-[2px] border border-amber-300 bg-amber-50 py-0.5">
                <strong className="text-amber-900">{topOnlyCount}</strong>{' '}
                <span className="text-slate-600">Top</span>
              </div>
            </div>

            {plan.unplacedItems.length > 0 && (
              <div className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-rose-700">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>Unplaced: {plan.unplacedItems.length} SKU</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
