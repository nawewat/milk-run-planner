import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Box,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type { BoxMasterRecord } from '../../types/boxMaster';
import {
  resolveOrderRows,
  type FgMasterRecord,
} from '../../types/fgMaster';
import {
  getMaxPalletsPerTruck,
  getNetStackableHeight,
  type MilkRunPlanResult,
  type OrderRow,
  type PalletSettings,
} from '../../types/milkrun';
import {
  downloadOrderExcelTemplate,
  exportPlanToExcel,
  parseOrderExcelOrCsv,
} from '../../utils/excelIO';
import {
  PalletInspector,
  Truck3DView,
  TruckLayoutView,
} from '../visualizer';

export interface MilkRunPlanViewProps {
  orders: OrderRow[];
  fgMasters: FgMasterRecord[];
  boxMasters: BoxMasterRecord[];
  settings: PalletSettings;
  plan: MilkRunPlanResult;
  lang: Lang;
  onUpdateSettings: (patch: Partial<PalletSettings>) => void;
  onAddOrder: (order: Omit<OrderRow, 'id'>) => void;
  onUpdateOrder: (order: OrderRow) => void;
  onDeleteOrder: (id: string) => void;
  onQuickQtyChange: (id: string, qtyBox: number) => void;
  onImportOrders: (orders: OrderRow[], mode: 'replace' | 'append') => void;
  onResetSample: () => void;
}

interface OrderFormState {
  id: string | null;
  fgCode: string;
  partName: string;
  qtyBox: string;
  binTime: string;
  boxNoOverride: string;
  boxTypeOverride: string;
  widthOverride: string;
  lengthOverride: string;
  heightOverride: string;
}

const DEFAULT_ORDER_FORM: OrderFormState = {
  id: null,
  fgCode: '',
  partName: '',
  qtyBox: '24',
  binTime: '08:00',
  boxNoOverride: '',
  boxTypeOverride: '',
  widthOverride: '',
  lengthOverride: '',
  heightOverride: '',
};

export const MilkRunPlanView: React.FC<MilkRunPlanViewProps> = ({
  orders,
  fgMasters,
  boxMasters,
  settings,
  plan,
  lang,
  onUpdateSettings,
  onAddOrder,
  onUpdateOrder,
  onDeleteOrder,
  onQuickQtyChange,
  onImportOrders,
  onResetSample,
}) => {
  const t = createT(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);

  const [selectedBinTime, setSelectedBinTime] = useState<string>(
    plan.rounds[0]?.binTime ?? ''
  );
  const [truckViewMode, setTruckViewMode] = useState<'3d' | '2d'>('3d');
  const [selectedPalletNumber, setSelectedPalletNumber] = useState<
    number | null
  >(1);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [orderFilterRound, setOrderFilterRound] = useState<string>('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<OrderFormState>(DEFAULT_ORDER_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  // Sync selected Bin Time round
  useEffect(() => {
    if (plan.rounds.length === 0) {
      setSelectedBinTime('');
      return;
    }
    if (!plan.rounds.some((r) => r.binTime === selectedBinTime)) {
      setSelectedBinTime(plan.rounds[0].binTime);
    }
  }, [plan.rounds, selectedBinTime]);

  const activeRound = useMemo(
    () =>
      plan.rounds.find((r) => r.binTime === selectedBinTime) ??
      plan.rounds[0] ??
      null,
    [plan.rounds, selectedBinTime]
  );

  // Sync selected pallet within active round
  useEffect(() => {
    if (!activeRound || activeRound.pallets.length === 0) {
      setSelectedPalletNumber(null);
      return;
    }
    if (
      !activeRound.pallets.some((p) => p.palletNumber === selectedPalletNumber)
    ) {
      setSelectedPalletNumber(activeRound.pallets[0].palletNumber);
    }
  }, [activeRound, selectedPalletNumber]);

  const selectedPallet = useMemo(() => {
    if (!activeRound) return null;
    return (
      activeRound.pallets.find((p) => p.palletNumber === selectedPalletNumber) ??
      activeRound.pallets[0] ??
      null
    );
  }, [activeRound, selectedPalletNumber]);

  const resolvedOrders = useMemo(
    () => resolveOrderRows(orders, fgMasters, boxMasters),
    [orders, fgMasters, boxMasters]
  );

  const resolvedById = useMemo(() => {
    const map = new Map<string, (typeof resolvedOrders)[number]>();
    for (const r of resolvedOrders) {
      map.set(r.id, r);
    }
    return map;
  }, [resolvedOrders]);

  const binTimeList = useMemo(() => {
    const set = new Set<string>(['08:00', '10:00', '13:00']);
    for (const o of orders) {
      if (o.binTime.trim()) set.add(o.binTime.trim());
    }
    return Array.from(set).sort();
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilterRound !== 'ALL' && o.binTime.trim() !== orderFilterRound) {
        return false;
      }
      if (q) {
        const res = resolvedById.get(o.id);
        const hay =
          `${o.fgCode} ${o.partName} ${o.binTime} ${res?.boxNo ?? ''} ${res?.boxType ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, orderFilterRound, orderSearch, resolvedById]);

  const maxPalletsPerTruck = getMaxPalletsPerTruck(settings);
  const netStackHeight = getNetStackableHeight(settings);

  const handleSelectPalletFrom3D = (palletNumber: number) => {
    setSelectedPalletNumber(palletNumber);
    window.setTimeout(() => {
      inspectorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 50);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const res = await parseOrderExcelOrCsv(file);
    setUploadErrors(res.errors);
    if (res.orders.length > 0) {
      onImportOrders(res.orders, importMode);
    }
  };

  const openAddModal = () => {
    const firstFg = fgMasters[0];
    setForm({
      ...DEFAULT_ORDER_FORM,
      fgCode: firstFg?.fgCode ?? '',
      partName: firstFg?.partName ?? '',
      binTime: activeRound?.binTime ?? '08:00',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (o: OrderRow) => {
    setForm({
      id: o.id,
      fgCode: o.fgCode,
      partName: o.partName,
      qtyBox: String(o.qtyBox),
      binTime: o.binTime,
      boxNoOverride: o.boxNoOverride ?? '',
      boxTypeOverride: o.boxTypeOverride ?? '',
      widthOverride: o.widthOverride !== undefined ? String(o.widthOverride) : '',
      lengthOverride:
        o.lengthOverride !== undefined ? String(o.lengthOverride) : '',
      heightOverride:
        o.heightOverride !== undefined ? String(o.heightOverride) : '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleModalFgChange = (fgCode: string) => {
    const matched = fgMasters.find(
      (f) => f.fgCode.trim().toUpperCase() === fgCode.trim().toUpperCase()
    );
    setForm((prev) => ({
      ...prev,
      fgCode,
      partName: matched ? matched.partName : prev.partName,
    }));
  };

  const parseOptionalPositive = (raw: string): number | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : undefined;
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const fgCode = form.fgCode.trim();
    const qtyBox = Math.floor(Number(form.qtyBox));
    const binTime = form.binTime.trim() || '08:00';

    if (!fgCode) {
      setFormError('FG Code is required');
      return;
    }
    if (!Number.isFinite(qtyBox) || qtyBox < 1) {
      setFormError('Qty_Box must be >= 1');
      return;
    }

    const payload: Omit<OrderRow, 'id'> = {
      fgCode,
      partName: form.partName.trim() || fgCode,
      qtyBox,
      binTime,
      boxNoOverride: form.boxNoOverride.trim() || undefined,
      boxTypeOverride: form.boxTypeOverride.trim() || undefined,
      widthOverride: parseOptionalPositive(form.widthOverride),
      lengthOverride: parseOptionalPositive(form.lengthOverride),
      heightOverride: parseOptionalPositive(form.heightOverride),
    };

    if (form.id) {
      onUpdateOrder({ id: form.id, ...payload });
    } else {
      onAddOrder(payload);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-3">
      {/* 1. Compact Top Action & Settings Ribbon */}
      <section className="no-print panel-card p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={importMode}
              onChange={(e) =>
                setImportMode(e.target.value as 'replace' | 'append')
              }
              aria-label="Import Mode"
              className="input-compact"
            >
              <option value="replace">{t('replaceMode')}</option>
              <option value="append">{t('appendMode')}</option>
            </select>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-primary"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{t('uploadExcel')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => downloadOrderExcelTemplate(fgMasters, boxMasters)}
              className="btn-flat"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              <span>{t('downloadTemplate')}</span>
            </button>

            <button
              type="button"
              onClick={() => exportPlanToExcel(orders, plan)}
              className="btn-flat"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              <span>{t('exportPlan')}</span>
            </button>

            <button
              type="button"
              onClick={onResetSample}
              className="btn-flat"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-600" />
              <span>{t('resetSample')}</span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="btn-flat border-[#1d4ed8] text-[#1d4ed8]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('addRow')}</span>
            </button>
          </div>

          {/* Inline Truck & Pallet Settings */}
          <div className="flex flex-wrap items-center gap-2 rounded-[3px] border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
            <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <span>Bays:</span>
              <input
                type="number"
                min={1}
                max={30}
                value={settings.floorBays}
                onChange={(e) => {
                  const val = Math.floor(Number(e.target.value));
                  if (Number.isFinite(val) && val >= 1 && val <= 30) {
                    onUpdateSettings({ floorBays: val });
                  }
                }}
                className="input-compact w-12 text-center font-mono font-bold"
              />
            </label>

            <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
              <span>Tiers:</span>
              <input
                type="number"
                min={1}
                max={4}
                value={settings.palletTiers}
                onChange={(e) => {
                  const val = Math.floor(Number(e.target.value));
                  if (Number.isFinite(val) && val >= 1 && val <= 4) {
                    onUpdateSettings({ palletTiers: val });
                  }
                }}
                className="input-compact w-12 text-center font-mono font-bold"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.usePalletBase}
                onChange={(e) =>
                  onUpdateSettings({ usePalletBase: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#1d4ed8]"
              />
              <span>
                {t('usePalletBase')} ({settings.palletBaseHeight.toFixed(2)}m)
              </span>
            </label>

            <span className="border-l border-slate-300 pl-2 font-mono text-[11px] font-bold text-slate-700">
              {maxPalletsPerTruck}P/T • Net H {netStackHeight.toFixed(2)}m
            </span>
          </div>
        </div>

        {/* Upload Errors */}
        {uploadErrors.length > 0 && (
          <div className="mt-2 rounded-[3px] border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {uploadErrors.length} error(s)
              </span>
              <button
                type="button"
                onClick={() => setUploadErrors([])}
                className="text-rose-600 hover:text-rose-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="mt-1 list-disc pl-4">
              {uploadErrors.slice(0, 6).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 2. Compact 4-Card KPI Strip */}
      <section className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="panel-card px-3 py-2.5">
          <div className="text-[11px] font-semibold text-slate-500">
            {t('totalTrucks')}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900">
              {plan.totalTrucks}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {t('trucksUnit')}
            </span>
            {plan.extraTrucksNeeded > 0 && (
              <span className="rounded-[2px] border border-rose-300 bg-rose-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-rose-800">
                +{plan.extraTrucksNeeded} {t('extraTruck')}
              </span>
            )}
          </div>
        </div>

        <div className="panel-card px-3 py-2.5">
          <div className="text-[11px] font-semibold text-slate-500">
            {t('totalPallets')}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-extrabold text-slate-900">
              {plan.totalPallets}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {t('palletsUnit')}
            </span>
          </div>
        </div>

        <div className="panel-card px-3 py-2.5">
          <div className="text-[11px] font-semibold text-slate-500">
            {t('avgUtilization')}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-extrabold ${
                plan.avgUtilizationPct >= 85
                  ? 'text-emerald-700'
                  : 'text-amber-600'
              }`}
            >
              {plan.avgUtilizationPct.toFixed(1)}%
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              ({plan.rounds.length} Bin Time)
            </span>
          </div>
        </div>

        <div className="panel-card px-3 py-2.5">
          <div className="text-[11px] font-semibold text-slate-500">
            {t('totalBoxes')}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900">
              {plan.totalBoxes}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {t('boxesUnit')}
            </span>
            {plan.unplacedOrders.length > 0 && (
              <span className="rounded-[2px] bg-rose-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-rose-700">
                ! {plan.unplacedOrders.length}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 3. Bin Time Round Selector & Balance Table */}
      <section className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{t('roundBinTime')}</span>
          {activeRound && (
            <span className="font-mono text-xs text-[#1d4ed8]">
              Selected: {activeRound.binTime} ({activeRound.totalPallets}/
              {activeRound.truckCapacityPallets} P)
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="data-table min-w-[680px]">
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
              </tr>
            </thead>
            <tbody>
              {plan.rounds.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 text-center text-xs text-slate-400"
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
                      onClick={() => setSelectedBinTime(r.binTime)}
                      className={`cursor-pointer ${
                        isSelected ? 'bg-blue-50 font-semibold' : ''
                      }`}
                    >
                      <td className="font-mono font-bold text-slate-900">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isSelected ? 'bg-[#1d4ed8]' : 'bg-slate-300'
                            }`}
                          />
                          {r.binTime}
                        </span>
                      </td>
                      <td className="text-center font-mono font-bold">
                        {r.trucksUsed}
                      </td>
                      <td className="text-center font-mono">
                        <strong>{r.totalPallets}</strong> /{' '}
                        {r.truckCapacityPallets}
                      </td>
                      <td className="text-center font-mono font-bold">
                        <span
                          className={
                            r.overallUtilizationPct >= 85
                              ? 'text-emerald-700'
                              : 'text-amber-600'
                          }
                        >
                          {r.overallUtilizationPct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="text-[11px]">
                        <div className="flex flex-wrap gap-1.5">
                          {pulledTotal > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-[2px] border border-teal-300 bg-teal-50 px-1.5 py-0.5 font-mono font-semibold text-teal-800">
                              <ArrowDownLeft className="h-3 w-3" />+
                              {pulledTotal} ({r.pulledFromNext[0].fromBinTime})
                            </span>
                          )}
                          {spilledTotal > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-[2px] border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono font-semibold text-amber-900">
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
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-rose-300 bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold text-rose-800">
                            <AlertTriangle className="h-3 w-3" />
                            {t('extraTruckAlert')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('statusOk')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Selected Round Movement Details Strip */}
        {activeRound &&
          (activeRound.pulledFromNext.length > 0 ||
            activeRound.spilledToNext.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
              {activeRound.pulledFromNext.map((m, idx) => (
                <span
                  key={`p-${idx}`}
                  className="rounded-[2px] border border-teal-200 bg-white px-1.5 py-0.5 font-mono text-teal-800"
                >
                  +{m.fgCode} ({m.boxNo}) ×{m.qtyBox} ← {m.fromBinTime}
                </span>
              ))}
              {activeRound.spilledToNext.map((m, idx) => (
                <span
                  key={`s-${idx}`}
                  className="rounded-[2px] border border-amber-200 bg-white px-1.5 py-0.5 font-mono text-amber-900"
                >
                  -{m.fgCode} ({m.boxNo}) ×{m.qtyBox} → {m.toBinTime}
                </span>
              ))}
            </div>
          )}
      </section>

      {/* 4. 3D Wing-Body Truck & Pallet Viewer */}
      {activeRound && (
        <section className="space-y-3">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex gap-1.5">
              <button
                type="button"
                onClick={() => setTruckViewMode('3d')}
                className={truckViewMode === '3d' ? 'btn-primary' : 'btn-flat'}
              >
                <Box className="h-3.5 w-3.5" />
                <span>{t('view3DTruck')}</span>
              </button>
              <button
                type="button"
                onClick={() => setTruckViewMode('2d')}
                className={truckViewMode === '2d' ? 'btn-primary' : 'btn-flat'}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>{t('view2DGrid')}</span>
              </button>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Bin Time {activeRound.binTime} • {activeRound.trucksUsed}{' '}
              {t('trucksUnit')} • {activeRound.totalPallets} {t('palletsUnit')}
            </span>
          </div>

          {truckViewMode === '3d' ? (
            <Truck3DView
              pallets={activeRound.pallets}
              trucksUsed={activeRound.trucksUsed}
              settings={settings}
              selectedPalletNumber={selectedPallet?.palletNumber ?? null}
              onSelectPallet={handleSelectPalletFrom3D}
              lang={lang}
            />
          ) : (
            <TruckLayoutView
              pallets={activeRound.pallets}
              trucksUsed={activeRound.trucksUsed}
              settings={settings}
              selectedPalletNumber={selectedPallet?.palletNumber ?? null}
              onSelectPallet={setSelectedPalletNumber}
              lang={lang}
            />
          )}

          <div ref={inspectorRef} className="scroll-mt-14">
            <PalletInspector
              pallet={selectedPallet}
              allPallets={activeRound.pallets}
              settings={settings}
              onSelectPallet={setSelectedPalletNumber}
              lang={lang}
            />
          </div>
        </section>
      )}

      {/* Unplaced Orders Alert */}
      {plan.unplacedOrders.length > 0 && (
        <section className="rounded-[3px] border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-rose-600" />
            <span>
              {t('unplacedOrders')} ({plan.unplacedOrders.length})
            </span>
          </div>
          <ul className="mt-1 list-disc pl-5">
            {plan.unplacedOrders.map((u, idx) => (
              <li key={`${u.order.id}-${idx}`}>
                <strong className="font-mono">{u.order.fgCode}</strong> (
                {u.order.binTime}, ×{u.unplacedQty}): {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 5. Order Input Table (with Yellow Optional Override Columns) */}
      <section className="panel-card overflow-hidden">
        <div className="panel-header flex-wrap">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {t('orderListTitle')} ({filteredOrders.length}/{orders.length})
            </span>
            <span className="rounded-[2px] border border-[#eab308] bg-[#fefce8] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#854d0e]">
              {t('overrideHint')}
            </span>
          </div>

          <div className="no-print flex flex-wrap items-center gap-1.5">
            <select
              value={orderFilterRound}
              onChange={(e) => setOrderFilterRound(e.target.value)}
              aria-label="Filter by Bin Time"
              className="input-compact"
            >
              <option value="ALL">{t('allRounds')}</option>
              {binTimeList.map((bt) => (
                <option key={bt} value={bt}>
                  {bt}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder={t('search')}
                className="input-compact w-44 pl-7"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="data-table min-w-[940px]">
            <thead>
              <tr>
                <th>{t('colFgCode')}</th>
                <th>{t('colPartName')}</th>
                <th className="w-[90px] text-center">{t('colQtyBox')}</th>
                <th className="w-[82px] text-center">{t('colBinTime')}</th>
                <th className="col-override">{t('colBoxNo')}</th>
                <th className="col-override">{t('colBoxType')}</th>
                <th className="col-override text-right">{t('colWidth')}</th>
                <th className="col-override text-right">{t('colLength')}</th>
                <th className="col-override text-right">{t('colHeight')}</th>
                <th className="text-center">{t('colStatus')}</th>
                <th className="no-print w-[88px] text-right">
                  {t('colAction')}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-8 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => {
                  const res = resolvedById.get(o.id);
                  const isOk = res?.lookupStatus === 'ok';
                  return (
                    <tr key={o.id}>
                      <td className="font-mono font-bold text-slate-900">
                        {o.fgCode}
                      </td>
                      <td className="text-slate-800">
                        {res?.partName ?? o.partName}
                      </td>
                      <td className="text-center">
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          value={o.qtyBox}
                          onChange={(e) => {
                            const val = Math.floor(Number(e.target.value));
                            if (Number.isFinite(val) && val >= 1) {
                              onQuickQtyChange(o.id, val);
                            }
                          }}
                          aria-label={`Qty ${o.fgCode}`}
                          className="input-compact w-16 text-center font-mono font-bold"
                        />
                      </td>
                      <td className="text-center font-mono font-semibold text-slate-700">
                        {o.binTime}
                      </td>
                      <td
                        className={`col-override font-mono ${
                          o.boxNoOverride
                            ? 'font-bold text-[#854d0e]'
                            : 'text-slate-700'
                        }`}
                      >
                        {res?.boxNo ?? '—'}
                      </td>
                      <td
                        className={`col-override font-mono ${
                          o.boxTypeOverride
                            ? 'font-bold text-[#854d0e]'
                            : 'text-slate-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {res && isOk && (
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-[2px] border border-black/20"
                              style={{ backgroundColor: res.color }}
                            />
                          )}
                          <span>{res?.boxType ?? '—'}</span>
                        </span>
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.widthOverride !== undefined
                            ? 'font-bold text-[#854d0e]'
                            : 'text-slate-700'
                        }`}
                      >
                        {res && res.width > 0 ? res.width.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.lengthOverride !== undefined
                            ? 'font-bold text-[#854d0e]'
                            : 'text-slate-700'
                        }`}
                      >
                        {res && res.length > 0 ? res.length.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.heightOverride !== undefined
                            ? 'font-bold text-[#854d0e]'
                            : 'text-slate-700'
                        }`}
                      >
                        {res && res.height > 0 ? res.height.toFixed(2) : '—'}
                      </td>
                      <td className="text-center">
                        {isOk ? (
                          <span className="rounded-[2px] bg-emerald-50 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-700">
                            {t('statusOk')}
                          </span>
                        ) : (
                          <span
                            title={res?.lookupError}
                            className="rounded-[2px] bg-rose-100 px-1.5 py-0.5 text-[10.5px] font-bold text-rose-700"
                          >
                            {res?.lookupStatus === 'missing_fg'
                              ? t('statusMissingFg')
                              : t('statusMissingBox')}
                          </span>
                        )}
                      </td>
                      <td className="no-print text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(o)}
                            className="btn-flat px-1.5 py-0.5"
                            title={t('edit')}
                          >
                            <Pencil className="h-3 w-3 text-[#1d4ed8]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteOrder(o.id)}
                            className="btn-flat px-1.5 py-0.5 text-rose-600"
                            title={t('delete')}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit Order Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="panel-card w-full max-w-lg overflow-hidden shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <span>{form.id ? t('edit') : t('addRow')} — Order</span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              className="space-y-3 p-3.5 text-xs"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colFgCode')} *
                  </label>
                  <input
                    type="text"
                    list="fg-master-datalist"
                    required
                    value={form.fgCode}
                    onChange={(e) => handleModalFgChange(e.target.value)}
                    placeholder="FG-1001"
                    className="input-compact w-full font-mono font-bold"
                  />
                  <datalist id="fg-master-datalist">
                    {fgMasters.map((f) => (
                      <option
                        key={f.id}
                        value={f.fgCode}
                        label={`${f.partName} (${f.boxNo})`}
                      />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colPartName')}
                  </label>
                  <input
                    type="text"
                    value={form.partName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, partName: e.target.value }))
                    }
                    className="input-compact w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colQtyBox')} *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={99999}
                    required
                    value={form.qtyBox}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, qtyBox: e.target.value }))
                    }
                    className="input-compact w-full font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colBinTime')} *
                  </label>
                  <input
                    type="text"
                    list="bintime-datalist"
                    required
                    value={form.binTime}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, binTime: e.target.value }))
                    }
                    placeholder="08:00"
                    className="input-compact w-full font-mono font-bold"
                  />
                  <datalist id="bintime-datalist">
                    {binTimeList.map((bt) => (
                      <option key={bt} value={bt} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Optional Yellow Overrides */}
              <div className="space-y-2 rounded-[3px] border border-[#eab308] bg-[#fefce8] p-2.5">
                <div className="text-[11px] font-bold text-[#854d0e]">
                  {t('overrideHint')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      {t('colBoxNo')}
                    </label>
                    <select
                      value={form.boxNoOverride}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          boxNoOverride: e.target.value,
                        }))
                      }
                      className="input-compact w-full"
                    >
                      <option value="">(Auto from FG Master)</option>
                      {boxMasters.map((b) => (
                        <option key={b.id} value={b.boxNo}>
                          {b.boxNo} ({b.boxType})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      {t('colBoxType')}
                    </label>
                    <input
                      type="text"
                      value={form.boxTypeOverride}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          boxTypeOverride: e.target.value,
                        }))
                      }
                      placeholder="(Auto)"
                      className="input-compact w-full"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      {t('colWidth')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.50"
                      value={form.widthOverride}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          widthOverride: e.target.value,
                        }))
                      }
                      placeholder="(Auto)"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      {t('colLength')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.50"
                      value={form.lengthOverride}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          lengthOverride: e.target.value,
                        }))
                      }
                      placeholder="(Auto)"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-slate-700">
                      {t('colHeight')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.50"
                      value={form.heightOverride}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          heightOverride: e.target.value,
                        }))
                      }
                      placeholder="(Auto)"
                      className="input-compact w-full font-mono"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="rounded-[3px] border border-rose-300 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-1.5 border-t border-slate-200 pt-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-flat"
                >
                  {t('cancel')}
                </button>
                <button type="submit" className="btn-primary">
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
