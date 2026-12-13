import { VehicleSelect } from '../shared/VehicleSelect';
import { DatePicker, formatOrderDate } from '../shared/DatePicker';
import { roundKey } from '../../types/milkrun';
import React, { useMemo, useRef, useState } from 'react';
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
  Truck,
  X,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type {
  MilkRunPlanResult,
  PalletSettings,
} from '../../types/milkrun';
import { PalletInspector, Truck3DView } from '../visualizer';

export interface DashboardViewProps {
  plan: MilkRunPlanResult;
  settings: PalletSettings;
  selectedBinTime: string;
  lang: Lang;
  darkMode: boolean;
  onSelectBinTime: (binTime: string) => void;
  onSelectVehicle: (id: string) => void;
  onOpenTruck3D: (binTime?: string) => void;
  onOpenOrders: () => void;
  onExportExcel: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  plan,
  settings,
  selectedBinTime,
  lang,
  darkMode,
  onSelectBinTime,
  onSelectVehicle,
  onOpenTruck3D,
  onOpenOrders,
  onExportExcel,
}) => {
  const t = createT(lang);
  const modalInspectorRef = useRef<HTMLDivElement>(null);

  const [modalBinTime, setModalBinTime] = useState<string | null>(null);
  const [modalSelectedPalletNo, setModalSelectedPalletNo] = useState<
    number | null
  >(null);
  const [modalSupplier, setModalSupplier] = useState<string | null>(null);
  const [modalDeliveryPoint, setModalDeliveryPoint] = useState<string | null>(
    null
  );

  const [dateFilter, setDateFilter] = useState('ALL');
  const dates = [...new Set([
    ...plan.rounds.map((round) => round.date ?? ''),
    ...plan.unplacedOrders.map(({ order }) => order.date ?? ''),
  ])].sort();
  const visibleRounds = dateFilter === 'ALL' ? plan.rounds : plan.rounds.filter((round) => (round.date ?? '') === dateFilter);
  const visibleUnplaced = dateFilter === 'ALL' ? plan.unplacedOrders
    : plan.unplacedOrders.filter(({ order }) => (order.date ?? '') === dateFilter);
  const summary = visibleRounds.reduce((totals, round) => ({
    trucks: totals.trucks + round.trucksUsed,
    extra: totals.extra + Math.max(0, round.trucksUsed - 1),
    pallets: totals.pallets + (round.vehicleType === '4w'
      ? round.totalPallets : round.pallets.filter(load => !load.isFloorZone).length),
    floorZones: totals.floorZones + (round.vehicleType === '4w'
      ? 0 : round.pallets.filter(load => load.isFloorZone).length),
    boxes: totals.boxes + round.pallets.reduce((sum, pallet) => sum + pallet.boxCount, 0),
    utilization: totals.utilization + (round.trucksUsed > 0 ? round.overallUtilizationPct : 0),
    active: totals.active + Number(round.trucksUsed > 0),
  }), { trucks: 0, extra: 0, pallets: 0, floorZones: 0, boxes: 0, utilization: 0, active: 0 });
  const avgUtilization = summary.active ? summary.utilization / summary.active : 0;

  const activeRound =
    visibleRounds.find((r) => roundKey(r) === selectedBinTime) ??
    visibleRounds[0] ??
    null;

  const modalRound = useMemo(
    () =>
      modalBinTime
        ? plan.rounds.find((r) => roundKey(r) === modalBinTime) ?? null
        : null,
    [plan.rounds, modalBinTime]
  );

  const modalSelectedPallet = useMemo(() => {
    if (!modalRound || modalSelectedPalletNo === null) return null;
    return (
      modalRound.pallets.find(
        (p) => p.palletNumber === modalSelectedPalletNo
      ) ?? null
    );
  }, [modalRound, modalSelectedPalletNo]);

  const open3DModal = (binTime: string) => {
    onSelectBinTime(binTime);
    setModalBinTime(binTime);
    setModalSelectedPalletNo(null);
    setModalSupplier(null);
    setModalDeliveryPoint(null);
  };

  const close3DModal = () => {
    setModalBinTime(null);
    setModalSelectedPalletNo(null);
    setModalSupplier(null);
    setModalDeliveryPoint(null);
  };

  const handleModalPalletClick = (palletNumber: number) => {
    setModalSelectedPalletNo(palletNumber);
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Vehicle 6W/4W Selector + Actions */}
      <div className="dashboard-actions no-print flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <VehicleSelect settings={settings} lang={lang} onChange={onSelectVehicle} />

          <button type="button" onClick={onExportExcel} className="btn-flat">
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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
            disabled={!activeRound}
            onClick={() => activeRound && onOpenTruck3D(roundKey(activeRound))}
            className="btn-primary"
          >
            <Truck className="h-3.5 w-3.5" />
            <span>{t('viewTruck3d')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="inline-flex max-w-full flex-wrap items-center gap-2 text-sm font-semibold">
        <span>{lang === 'th' ? 'วันที่จัดส่ง' : 'Delivery date'}</span>
        <DatePicker value={dateFilter} onChange={setDateFilter}
          label={lang === 'th' ? 'เลือกวันที่จัดส่ง' : 'Select delivery date'} lang={lang} dates={dates} filter />
      </div>

      {/* 4 Clean White KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('totalTrucks')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-400">
              <Truck className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
              {summary.trucks}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {t('trucksUnit')}
            </span>
            {summary.extra > 0 && (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800">
                +{summary.extra} {t('extraTruck')}
              </span>
            )}
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {settings.vehicleType === '4w'
                ? t('floorZone')
                : t('totalPallets')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
              <LayoutGrid className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
              {summary.pallets}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {settings.vehicleType === '4w'
                ? t('trucksUnit')
                : t('palletsUnit')}
              {summary.floorZones > 0 && ` · ${summary.floorZones} ${t('floorZone')}`}
            </span>
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('avgUtilization')}
            </span>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                avgUtilization >= 85
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                  : 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
              }`}
            >
              <Gauge className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold ${
                avgUtilization >= 85
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {avgUtilization.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-400">
              {visibleRounds.length} {t('colBinTime')}
            </span>
          </div>
        </div>

        <div className="panel-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('totalBoxes')}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400">
              <Box className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-100">
              {summary.boxes}
            </span>
            <span className="text-xs font-medium text-slate-400">
              {t('boxesUnit')}
            </span>
            {visibleUnplaced.length > 0 && (
              <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800">
                ! {visibleUnplaced.length}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Bin Time Round Balance Table (click row or 3D -> opens 3D Pop-up Modal!) */}
      <section className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{t('roundBinTime')}</span>
          <span className="text-[11px] font-medium text-slate-400">
            {t('clickPalletHint')}
          </span>
        </div>
        {visibleRounds.some((r) => r.spilledToNext.length > 0 || r.pulledFromNext.length > 0 || r.trucksUsed > 1) && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <span>
              {lang === 'th'
                ? 'บางรอบรถเต็มหรือยังว่าง ระบบแนะนำให้ย้ายกล่องระหว่างรอบ ปรับออเดอร์ตามคำแนะนำได้ที่หน้าออเดอร์'
                : 'Some rounds are full or have room. Apply the suggested moves on the orders page.'}
            </span>
            <button type="button" className="btn-flat" onClick={onOpenOrders}>
              {lang === 'th' ? 'ไปปรับที่หน้าออเดอร์' : 'Adjust on orders page'}
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="data-table record-table min-w-[740px]">
            <thead>
              <tr>
                <th>{lang === 'th' ? 'วันที่จัดส่ง' : 'Delivery date'}</th>
                <th>{t('colBinTime')}</th>
                <th>{t('supplier')}</th>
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
              {visibleRounds.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                visibleRounds.map((r) => {
                  const isSelected = activeRound && roundKey(activeRound) === roundKey(r);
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
                      key={roundKey(r)}
                      onClick={() => open3DModal(roundKey(r))}
                      className={`cursor-pointer ${
                        isSelected ? 'bg-teal-50/50 dark:bg-teal-950/30' : ''
                      }`}
                    >
                      <td data-label={lang === 'th' ? 'วันที่จัดส่ง' : 'Delivery date'} className="whitespace-nowrap">{formatOrderDate(r.date ?? '', lang)}</td>
                      <td data-label={t('colBinTime')} className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isSelected ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          />
                          {r.binTime}
                        </span>
                      </td>
                      <td data-label={t('supplier')}>
                        <div className="flex flex-wrap gap-1">
                          {r.suppliers.length > 0 ? (
                            r.suppliers.map((sup) => (
                              <span
                                key={sup} style={{ overflowWrap: 'anywhere' }}
                                className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {sup}
                              </span>
                            ))
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td data-label={t('totalTrucks')} className="text-center font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {r.trucksUsed}
                      </td>
                      <td data-label={t('palletSlots')} className="text-center font-mono text-slate-700 dark:text-slate-300">
                        <div className="inline-flex flex-wrap items-center justify-center gap-1">
                          <strong className="text-slate-900 dark:text-slate-100">
                            {r.vehicleType === '4w' ? r.totalPallets : r.pallets.filter(load => !load.isFloorZone).length}
                          </strong>
                          {r.vehicleType !== '4w' && r.pallets.some(load => load.isFloorZone) && (
                            <span className="text-[10px]">{r.pallets.filter(load => load.isFloorZone).length} {t('floorZone')}</span>
                          )}
                          {r.vehicleType !== '4w' && r.trucksUsed > 0 && r.truckCapacityPallets > r.totalPallets && (
                            <span className="whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              title={lang === 'th'
                                ? 'ช่องตามผังที่ยังไม่ได้ใช้ ขึ้นกับความสูงและข้อห้ามซ้อนของพาเลทแต่ละใบ'
                                : 'Unused nominal slots. Fit depends on pallet height and stacking rules.'}>
                              {lang === 'th' ? 'เหลือตามผัง' : 'Nominally free'} {r.truckCapacityPallets - r.totalPallets}
                            </span>
                          )}
                        </div>
                      </td>
                      <td data-label={t('overallUtil')} className="text-center font-mono font-bold">
                        <span
                          className={
                            r.overallUtilizationPct > 100
                              ? 'text-rose-600 dark:text-rose-400'
                              : r.overallUtilizationPct >= 85
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {r.overallUtilizationPct.toFixed(1)}%
                        </span>
                      </td>
                      <td data-label={lang === 'th' ? 'ปรับรอบ' : 'Transfers'}>
                        <div className="flex flex-wrap gap-1.5">
                          {pulledTotal > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-800">
                              <ArrowDownLeft className="h-3 w-3" />+
                              {pulledTotal} ({r.pulledFromNext[0].fromBinTime})
                            </span>
                          )}
                          {spilledTotal > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800">
                              <ArrowUpRight className="h-3 w-3" />-
                              {spilledTotal} → {r.spilledToNext[0].toBinTime}
                            </span>
                          )}
                          {pulledTotal === 0 && spilledTotal === 0 && (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td data-label={t('colStatus')} className="text-center">
                        {r.extraTruckRecommended ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            {t('extraTruckAlert')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('statusOk')}
                          </span>
                        )}
                      </td>
                      <td data-label={t('colAction')}
                        className="no-print text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => open3DModal(roundKey(r))}
                          className="btn-flat py-1 text-[11px] text-teal-600 dark:text-teal-400"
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
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-[11px] dark:border-slate-800 dark:bg-slate-800/40">
              {activeRound.pulledFromNext.map((m, idx) => (
                <span
                  key={`p-${idx}`}
                  className="rounded-md border border-teal-200 bg-white px-2 py-0.5 font-mono text-teal-800 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-300"
                >
                  +{m.fgCode} ({m.boxNo}) ×{m.qtyBox} ← {m.fromBinTime}
                </span>
              ))}
              {activeRound.spilledToNext.map((m, idx) => (
                <span
                  key={`s-${idx}`}
                  className="rounded-md border border-amber-200 bg-white px-2 py-0.5 font-mono text-amber-800 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300"
                >
                  -{m.fgCode} ({m.boxNo}) ×{m.qtyBox} → {m.toBinTime}
                </span>
              ))}
            </div>
          )}
      </section>

      {/* Unplaced Orders Alert */}
      {visibleUnplaced.length > 0 && (
        <section className="panel-card border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <span>
                {t('unplacedOrders')} ({visibleUnplaced.length})
              </span>
            </span>
            <button
              type="button"
              onClick={onOpenOrders}
              className="btn-flat border-rose-200 py-1 text-[11px] text-rose-700 dark:border-rose-800 dark:text-rose-300"
            >
              {t('manageOrders')}
            </button>
          </div>
          <ul className="mt-2 list-disc space-y-0.5 pl-5">
            {visibleUnplaced.map((u, idx) => (
              <li key={`${u.order.id}-${idx}`}>
                <strong className="font-mono">{u.order.fgCode}</strong> (
                {u.order.binTime}, ×{u.unplacedQty}): {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3D Pop-up Modal (Click Bin Time Row -> 3D Truck Only; Click Pallet -> Expand Inspector!) */}
      {modalRound && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-5"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="panel-card flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-teal-600 px-2.5 py-1 font-mono text-xs font-bold text-white">
                  {roundKey(modalRound)}
                </span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {settings.vehicleName ?? (settings.vehicleType === '4w' ? t('vehicle4W') : t('vehicle6W'))}
                </span>

                {/* Delivery Point Filter Pills (7D / 7E) */}
                {modalRound.deliveryPoints.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-700">
                    {modalRound.deliveryPoints.map((dp) => (
                      <button
                        key={dp}
                        type="button"
                        onClick={() =>
                          setModalDeliveryPoint((prev) =>
                            prev === dp ? null : dp
                          )
                        }
                        className={`rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                          modalDeliveryPoint === dp
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {dp}
                      </button>
                    ))}
                  </div>
                )}

                {/* Supplier Filter Pills */}
                {modalRound.suppliers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-700">
                    {modalRound.suppliers.map((sup) => (
                      <button
                        key={sup} style={{ overflowWrap: 'anywhere' }}
                        type="button"
                        onClick={() =>
                          setModalSupplier((prev) => (prev === sup ? null : sup))
                        }
                        className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                          modalSupplier === sup
                            ? 'bg-teal-700 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {sup}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={close3DModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label={t('close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{t('clickPalletHint')}</span>
                <span className="font-mono">
                  {modalRound.trucksUsed} {t('trucksUnit')} •{' '}
                  {modalRound.pallets.filter(load => !load.isFloorZone).length} {t('palletsUnit')} •{' '}
                  {modalRound.pallets.some(load => load.isFloorZone) &&
                    `${modalRound.pallets.filter(load => load.isFloorZone).length} ${t('floorZone')} • `}
                  {modalRound.overallUtilizationPct.toFixed(1)}%
                </span>
              </div>

              <Truck3DView
                pallets={modalRound.pallets}
                trucksUsed={modalRound.trucksUsed}
                settings={settings}
                selectedPalletNumber={modalSelectedPalletNo}
                onSelectPallet={handleModalPalletClick}
                highlightedSupplier={modalSupplier}
                highlightedDeliveryPoint={modalDeliveryPoint}
                darkMode={darkMode}
                lang={lang}
              />

              {/* Expand PalletInspector ONLY after user clicks a pallet */}
              {modalSelectedPallet && (
                <div ref={modalInspectorRef} className="space-y-2">
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setModalSelectedPalletNo(null)}
                      className="btn-flat py-1 text-[11px]"
                    >
                      <X className="h-3 w-3" />
                      <span>{t('hideDetail')}</span>
                    </button>
                  </div>
                  <PalletInspector
                    key={modalSelectedPallet.palletNumber}
                    pallet={modalSelectedPallet}
                    allPallets={modalRound.pallets}
                    settings={settings}
                    onSelectPallet={setModalSelectedPalletNo}
                    darkMode={darkMode}
                    lang={lang}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
