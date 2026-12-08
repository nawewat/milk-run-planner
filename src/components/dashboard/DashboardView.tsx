import React from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Box,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  Gauge,
  LayoutGrid,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type { MilkRunPlanResult } from '../../types/milkrun';

export interface DashboardViewProps {
  plan: MilkRunPlanResult;
  selectedBinTime: string;
  lang: Lang;
  onSelectBinTime: (binTime: string) => void;
  onOpenTruck3D: (binTime?: string) => void;
  onOpenOrders: () => void;
  onLoadSample: () => void;
  onExportExcel: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  plan,
  selectedBinTime,
  lang,
  onSelectBinTime,
  onOpenTruck3D,
  onOpenOrders,
  onLoadSample,
  onExportExcel,
}) => {
  const t = createT(lang);

  const activeRound =
    plan.rounds.find((r) => r.binTime === selectedBinTime) ??
    plan.rounds[0] ??
    null;

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onLoadSample} className="btn-flat">
            <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
            <span>{t('resetSample')}</span>
          </button>
          <button type="button" onClick={onExportExcel} className="btn-flat">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('exportPlan')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenOrders} className="btn-flat">
            <ClipboardList className="h-3.5 w-3.5 text-slate-500" />
            <span>{t('manageOrders')}</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onOpenTruck3D(activeRound?.binTime)}
            className="btn-primary"
          >
            <Truck className="h-3.5 w-3.5" />
            <span>{t('viewTruck3d')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Clean White KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {t('totalTrucks')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Truck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {plan.totalTrucks}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {t('trucksUnit')}
            </span>
            {plan.extraTrucksNeeded > 0 && (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                +{plan.extraTrucksNeeded} {t('extraTruck')}
              </span>
            )}
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {t('totalPallets')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <LayoutGrid className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {plan.totalPallets}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {t('palletsUnit')}
            </span>
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {t('avgUtilization')}
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                plan.avgUtilizationPct >= 85
                  ? 'bg-emerald-50 text-emerald-600'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              <Gauge className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold ${
                plan.avgUtilizationPct >= 85
                  ? 'text-emerald-600'
                  : 'text-amber-600'
              }`}
            >
              {plan.avgUtilizationPct.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-400">
              {plan.rounds.length} {t('colBinTime')}
            </span>
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              {t('totalBoxes')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <Box className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900">
              {plan.totalBoxes}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {t('boxesUnit')}
            </span>
            {plan.unplacedOrders.length > 0 && (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                ! {plan.unplacedOrders.length}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Bin Time Round Balance Table */}
      <section className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{t('roundBinTime')}</span>
          {activeRound && (
            <button
              type="button"
              onClick={() => onOpenTruck3D(activeRound.binTime)}
              className="btn-flat py-1 text-[11.5px] text-indigo-600"
            >
              <span>
                {t('viewTruck3d')} ({activeRound.binTime})
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="data-table min-w-[700px]">
            <thead>
              <tr>
                <th>{t('colBinTime')}</th>
                <th className="text-center">{t('totalTrucks')}</th>
                <th className="text-center">{t('palletSlots')}</th>
                <th className="text-center">{t('overallUtil')}</th>
                <th>
                  {t('pulledFromNext')} / {t('spilledToNext')}
                </th>
                <th className="text-center">{t('colStatus')}</th>
                <th className="no-print text-right">{t('colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.rounds.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                plan.rounds.map((r) => {
                  const isSelected = activeRound?.binTime === r.binTime;
                  const pulledTotal = r.pulledFromNext.reduce(
                    (s, m) => s + m.qtyBox,
                    0
                  );
                  const spilledTotal = r.spilledToNext.reduce(
                    (s, m) => s + m.qtyBox,
                    0
                  );

                  return (
                    <tr
                      key={r.binTime}
                      onClick={() => onSelectBinTime(r.binTime)}
                      className={`cursor-pointer ${
                        isSelected ? 'bg-indigo-50/50' : ''
                      }`}
                    >
                      <td className="font-mono font-bold text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isSelected ? 'bg-indigo-600' : 'bg-slate-300'
                            }`}
                          />
                          {r.binTime}
                        </span>
                      </td>
                      <td className="text-center font-mono font-semibold text-slate-800">
                        {r.trucksUsed}
                      </td>
                      <td className="text-center font-mono text-slate-700">
                        <strong className="text-slate-900">
                          {r.totalPallets}
                        </strong>{' '}
                        / {r.truckCapacityPallets}
                      </td>
                      <td className="text-center font-mono font-bold">
                        <span
                          className={
                            r.overallUtilizationPct >= 85
                              ? 'text-emerald-600'
                              : 'text-amber-600'
                          }
                        >
                          {r.overallUtilizationPct.toFixed(1)}%
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          {pulledTotal > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200/80">
                              <ArrowDownLeft className="h-3 w-3" />+
                              {pulledTotal} ({r.pulledFromNext[0].fromBinTime})
                            </span>
                          )}
                          {spilledTotal > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80">
                              <ArrowUpRight className="h-3 w-3" />-
                              {spilledTotal} → {r.spilledToNext[0].toBinTime}
                            </span>
                          )}
                          {pulledTotal === 0 && spilledTotal === 0 && (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="text-center">
                        {r.extraTruckRecommended ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200">
                            <AlertTriangle className="h-3 w-3" />
                            {t('extraTruckAlert')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('statusOk')}
                          </span>
                        )}
                      </td>
                      <td
                        className="no-print text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenTruck3D(r.binTime)}
                          className="btn-flat py-1 text-[11px] text-indigo-600"
                        >
                          <Truck className="h-3 w-3" />
                          <span>3D</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Selected Round Movement Strip */}
        {activeRound &&
          (activeRound.pulledFromNext.length > 0 ||
            activeRound.spilledToNext.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px]">
              {activeRound.pulledFromNext.map((m, idx) => (
                <span
                  key={`p-${idx}`}
                  className="rounded-md border border-teal-200 bg-white px-2 py-0.5 font-mono text-teal-800"
                >
                  +{m.fgCode} ({m.boxNo}) ×{m.qtyBox} ← {m.fromBinTime}
                </span>
              ))}
              {activeRound.spilledToNext.map((m, idx) => (
                <span
                  key={`s-${idx}`}
                  className="rounded-md border border-amber-200 bg-white px-2 py-0.5 font-mono text-amber-800"
                >
                  -{m.fgCode} ({m.boxNo}) ×{m.qtyBox} → {m.toBinTime}
                </span>
              ))}
            </div>
          )}
      </section>

      {/* Unplaced Orders Alert */}
      {plan.unplacedOrders.length > 0 && (
        <section className="panel-card border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-900">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <span>
                {t('unplacedOrders')} ({plan.unplacedOrders.length})
              </span>
            </span>
            <button
              type="button"
              onClick={onOpenOrders}
              className="btn-flat border-rose-200 py-1 text-[11px] text-rose-700"
            >
              {t('manageOrders')}
            </button>
          </div>
          <ul className="mt-2 list-disc space-y-0.5 pl-5">
            {plan.unplacedOrders.map((u, idx) => (
              <li key={`${u.order.id}-${idx}`}>
                <strong className="font-mono">{u.order.fgCode}</strong> (
                {u.order.binTime}, ×{u.unplacedQty}): {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
