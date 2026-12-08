import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
  Undo2,
  PackagePlus,
  Info,
} from 'lucide-react';
import {
  BOX_CATEGORY_META,
  UTILIZATION_THRESHOLD,
  type LoadPlanResult,
} from '../../types/milkrun';

export interface SmartAlertPanelProps {
  plan: LoadPlanResult;
  isPreviewingProjected: boolean;
  canUndo: boolean;
  appliedCountSummary?: string | null;
  onApplyRecommendations: () => void;
  onUndoRecommendations: () => void;
  onTogglePreview: () => void;
}

export const SmartAlertPanel: React.FC<SmartAlertPanelProps> = ({
  plan,
  isPreviewingProjected,
  canUndo,
  appliedCountSummary,
  onApplyRecommendations,
  onUndoRecommendations,
  onTogglePreview,
}) => {
  const { recommendation } = plan;
  const {
    triggered,
    thresholdPct,
    currentUtilizationPct,
    projectedUtilizationPct,
    currentPalletsUsed,
    projectedPalletsUsed,
    recommendedItems,
    projectedPlan,
    summaryMessage,
  } = recommendation;

  const utilGain = Math.max(
    0,
    Math.round((projectedUtilizationPct - currentUtilizationPct) * 10) / 10
  );
  const palletGain = Math.max(0, projectedPalletsUsed - currentPalletsUsed);
  const totalPullBoxes = recommendedItems.reduce(
    (sum, item) => sum + item.pullQuantity,
    0
  );

  // Case 1: Optimal Load (>= 90%) -> Compact Green Confirmation Banner
  if (!triggered) {
    return (
      <section
        aria-label="สถานะการใช้พื้นที่รถ"
        className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50/60 to-white px-4 py-3.5 shadow-xs"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-emerald-900">
                  Optimal Load (≥ {thresholdPct || UTILIZATION_THRESHOLD}%) — การใช้พื้นที่รถอยู่ในเกณฑ์เหมาะสม
                </h2>
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {plan.overallUtilizationPct.toFixed(1)}%
                </span>
                {canUndo && (
                  <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200">
                    ดึงออเดอร์รอบถัดไปแล้ว
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-emerald-800/90">
                {appliedCountSummary
                  ? `${appliedCountSummary} — ปัจจุบันใช้พื้นที่ ${plan.totalPallets}/${plan.truckCapacityPallets} Pallets (${plan.overallUtilizationPct.toFixed(1)}%)`
                  : summaryMessage ||
                    `ใช้พื้นที่รถรวม ${plan.overallUtilizationPct.toFixed(1)}% (${plan.totalPallets}/${plan.truckCapacityPallets} Pallets) ไม่จำเป็นต้องดึงสินค้าจากรอบจัดส่งถัดไป`}
              </p>
            </div>
          </div>

          {canUndo && (
            <div className="no-print flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onUndoRecommendations}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-xs transition-colors hover:bg-emerald-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo / คืนค่าก่อนดึงออเดอร์</span>
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  // Case 2: Under-Utilized (< 90%) -> Prominent Smart Alert & Recommendation Engine UI
  return (
    <section
      aria-label="ระบบแจ้งเตือนและแนะนำดึงสินค้าจากรอบถัดไป"
      className="overflow-hidden rounded-2xl border-2 border-amber-300 bg-white shadow-sm"
    >
      {/* Top Alert Header */}
      <div className="border-b border-amber-200 bg-gradient-to-r from-amber-50 via-orange-50/70 to-amber-50/40 px-4 py-3.5 sm:px-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-amber-950 sm:text-base">
                  Smart Alert: พื้นที่รถต่ำกว่าเกณฑ์ {thresholdPct}% (Under-Utilization)
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-950">
                  {currentUtilizationPct.toFixed(1)}% &lt; {thresholdPct}%
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
                {summaryMessage ||
                  `รถ Milk Run ใช้พื้นที่เพียง ${currentUtilizationPct.toFixed(1)}% (${currentPalletsUsed}/${plan.truckCapacityPallets} Pallets) ระบบแนะนำดึงสินค้าจาก "รอบจัดส่งถัดไป (Next Milk Run Cycle)" มาเติมเต็มพื้นที่ว่างโดยไม่เพิ่มจำนวนรถ`}
              </p>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="no-print flex flex-wrap items-center gap-2">
            {projectedPlan && recommendedItems.length > 0 && (
              <button
                type="button"
                onClick={onTogglePreview}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all ${
                  isPreviewingProjected
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-indigo-300 bg-white text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                {isPreviewingProjected ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>ออกจากโหมดตัวอย่าง (Exit Preview)</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>ดูตัวอย่างแผนใหม่ (Preview)</span>
                  </>
                )}
              </button>
            )}

            {canUndo && (
              <button
                type="button"
                onClick={onUndoRecommendations}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Undo / คืนค่า</span>
              </button>
            )}

            <button
              type="button"
              onClick={onApplyRecommendations}
              disabled={recommendedItems.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-amber-600/25 transition-all hover:bg-amber-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            >
              <Sparkles className="h-4 w-4" />
              <span>ดึงออเดอร์รอบถัดไปตามคำแนะนำ (Apply Recommendations)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Body: Before vs After Comparison + Recommended Pull Table */}
      <div className="p-4 sm:p-5">
        {recommendedItems.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <p className="font-semibold text-slate-800">
                ยังไม่มีรายการสินค้ารอบจัดส่งถัดไป (Next Milk Run Cycle) ที่พร้อมดึงเพิ่มได้
              </p>
              <p className="mt-0.5 text-slate-600">
                คุณสามารถเพิ่มสินค้าในรอบถัดไปได้ที่ส่วน{' '}
                <strong>Master Data Manager</strong> ด้านล่าง โดยเลือกรอบจัดส่งเป็น{' '}
                <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[11px]">
                  รอบถัดไป (Next)
                </code>{' '}
                เพื่อให้ระบบคำนวณคำแนะนำอัตโนมัติ
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Before vs After Comparison Cards */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Utilization Comparison */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Utilization (Before → After)
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono text-base font-extrabold">
                    <span className="text-amber-600">
                      {currentUtilizationPct.toFixed(1)}%
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <span
                      className={
                        projectedUtilizationPct >= thresholdPct
                          ? 'text-emerald-600'
                          : 'text-blue-600'
                      }
                    >
                      {projectedUtilizationPct.toFixed(1)}%
                    </span>
                  </div>
                </div>
                {utilGain > 0 && (
                  <span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
                    +{utilGain.toFixed(1)}%
                  </span>
                )}
              </div>

              {/* Pallets Comparison */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Pallets Used (Before → After)
                  </div>
                  <div className="mt-1 flex items-center gap-2 font-mono text-base font-extrabold text-slate-900">
                    <span>{currentPalletsUsed}</span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                    <span className="text-blue-700">{projectedPalletsUsed}</span>
                    <span className="text-xs font-normal text-slate-500">
                      / {plan.truckCapacityPallets}
                    </span>
                  </div>
                </div>
                <span className="rounded-lg bg-blue-100 px-2.5 py-1 font-mono text-xs font-bold text-blue-800">
                  {palletGain > 0 ? `+${palletGain} Pallets` : 'เติมความสูงเดิม'}
                </span>
              </div>

              {/* Total Boxes Pulled Summary */}
              <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50/60 px-4 py-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-teal-700">
                    แนะนำดึงจากรอบถัดไป (Pull Total)
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <span className="font-mono text-base font-extrabold text-teal-900">
                      +{totalPullBoxes}
                    </span>
                    <span className="text-xs font-semibold text-teal-800">
                      กล่อง ({recommendedItems.length} SKUs)
                    </span>
                  </div>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                  <PackagePlus className="h-4 w-4" />
                </div>
              </div>
            </div>

            {/* Recommended Items Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700">
                <span>
                  รายการสินค้าแนะนำให้ดึงจาก &ldquo;รอบจัดส่งถัดไป (Next Milk Run Cycle)&rdquo;
                </span>
                <span className="font-mono text-[11px] font-medium text-slate-500">
                  ไม่เพิ่มจำนวนรถ ({plan.trucksUsed} คันเท่าเดิม)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-y border-slate-200 bg-white text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-3.5 py-2">SKU</th>
                      <th className="px-3.5 py-2">ชื่อสินค้า (Product)</th>
                      <th className="px-3.5 py-2">ประเภทกล่อง</th>
                      <th className="px-3.5 py-2 text-right">จำนวนที่ดึง (Pull Qty)</th>
                      <th className="px-3.5 py-2">เหตุผลการจัดเรียง (Reason)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {recommendedItems.map((rec) => {
                      const meta = BOX_CATEGORY_META[rec.category];
                      return (
                        <tr
                          key={rec.itemId}
                          className="transition-colors hover:bg-amber-50/40"
                        >
                          <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900">
                            {rec.sku}
                          </td>
                          <td className="px-3.5 py-2.5 font-medium text-slate-800">
                            {rec.name}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.code}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono">
                            <span className="rounded-md bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                              +{rec.pullQuantity}
                            </span>
                            <span className="ml-1 text-[11px] text-slate-400">
                              / {rec.availableNextQuantity}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">
                            {rec.reason}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
