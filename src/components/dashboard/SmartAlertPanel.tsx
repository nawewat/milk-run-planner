import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Sparkles,
  Undo2,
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
  } = recommendation;

  const utilGain = Math.max(
    0,
    Math.round((projectedUtilizationPct - currentUtilizationPct) * 10) / 10
  );
  const totalPullBoxes = recommendedItems.reduce(
    (sum, item) => sum + item.pullQuantity,
    0
  );

  // Optimal (>= 90%): Compact single-bar ERP confirmation
  if (!triggered) {
    return (
      <section
        aria-label="Utilization Status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-emerald-400 bg-emerald-50 px-3 py-2 text-xs text-emerald-950"
      >
        <div className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span className="font-bold">
            Optimal Load (≥ {thresholdPct || UTILIZATION_THRESHOLD}%)
          </span>
          <span className="rounded-[2px] bg-emerald-700 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
            {plan.overallUtilizationPct.toFixed(1)}%
          </span>
          <span className="font-mono text-[11px] text-emerald-800">
            {plan.totalPallets}/{plan.truckCapacityPallets} Pallets
          </span>
          {appliedCountSummary && (
            <span className="rounded-[2px] border border-teal-300 bg-teal-100 px-1.5 py-0.5 text-[11px] font-semibold text-teal-900">
              {appliedCountSummary}
            </span>
          )}
        </div>

        {canUndo && (
          <button
            type="button"
            onClick={onUndoRecommendations}
            className="no-print erp-btn"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Undo / คืนค่า</span>
          </button>
        )}
      </section>
    );
  }

  // Under-Utilized (< 90%): Classic ERP Pale-Yellow Info/Alert Panel
  return (
    <section
      aria-label="Under-Utilization Alert & Recommendation"
      className="erp-panel overflow-hidden border-[#d9b44a]"
    >
      {/* Top Pale-Yellow Alert Bar */}
      <div className="erp-info-box flex flex-col gap-2 rounded-none border-0 border-b border-[#e6cb7a] px-3 py-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span className="text-xs font-extrabold text-[#5c4500]">
            ALERT: Utilization &lt; {thresholdPct}%
          </span>

          <div className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#dfc26c] bg-white px-2 py-0.5 font-mono text-[11.5px] font-bold">
            <span className="text-amber-700">
              {currentUtilizationPct.toFixed(1)}%
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-emerald-700">
              {projectedUtilizationPct.toFixed(1)}%
            </span>
            {utilGain > 0 && (
              <span className="text-[10.5px] text-emerald-700">
                (+{utilGain.toFixed(1)}%)
              </span>
            )}
          </div>

          <div className="inline-flex items-center gap-1 rounded-[2px] border border-[#dfc26c] bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
            <span>Pallets: {currentPalletsUsed}</span>
            <ArrowRight className="h-3 w-3 text-slate-400" />
            <span className="text-[#1a5eb8]">{projectedPalletsUsed}</span>
            <span className="font-normal text-slate-500">
              /{plan.truckCapacityPallets}
            </span>
          </div>

          {recommendedItems.length > 0 && (
            <span className="rounded-[2px] bg-amber-200/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#5c4500]">
              Pull +{totalPullBoxes} Boxes ({recommendedItems.length} SKUs)
            </span>
          )}
        </div>

        {/* Actions */}
        <div className="no-print flex flex-wrap items-center gap-1.5">
          {projectedPlan && recommendedItems.length > 0 && (
            <button
              type="button"
              onClick={onTogglePreview}
              className={isPreviewingProjected ? 'erp-btn-primary' : 'erp-btn'}
            >
              {isPreviewingProjected ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Exit Preview</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </>
              )}
            </button>
          )}

          {canUndo && (
            <button
              type="button"
              onClick={onUndoRecommendations}
              className="erp-btn"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>
          )}

          <button
            type="button"
            onClick={onApplyRecommendations}
            disabled={recommendedItems.length === 0}
            className="erp-btn-primary"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>ดึงออเดอร์รอบถัดไป (Apply Recommendations)</span>
          </button>
        </div>
      </div>

      {/* Recommended Pull Table */}
      {recommendedItems.length === 0 ? (
        <div className="bg-white px-3 py-2 text-xs text-slate-600">
          ไม่มีรายการสินค้ารอบถัดไป (Next Cycle) ที่สามารถดึงเพิ่มภายใน {plan.trucksUsed} คันได้
        </div>
      ) : (
        <div className="overflow-x-auto bg-white">
          <table className="erp-table min-w-[640px]">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product Name</th>
                <th>Type</th>
                <th className="text-right">Pull / Avail</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {recommendedItems.map((rec) => {
                const meta = BOX_CATEGORY_META[rec.category];
                return (
                  <tr key={rec.itemId}>
                    <td className="font-mono font-bold text-slate-900">
                      {rec.sku}
                    </td>
                    <td className="text-slate-800">{rec.name}</td>
                    <td>
                      <span
                        className={`inline-block rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.shortLabel}
                      </span>
                    </td>
                    <td className="text-right font-mono font-bold text-amber-800">
                      +{rec.pullQuantity}{' '}
                      <span className="font-normal text-slate-400">
                        / {rec.availableNextQuantity}
                      </span>
                    </td>
                    <td className="text-slate-600">{rec.reason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
