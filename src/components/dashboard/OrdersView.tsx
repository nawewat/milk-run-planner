import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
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
import { resolveOrderRows, type FgMasterRecord } from '../../types/fgMaster';
import {
  type MilkRunPlanResult,
  type OrderRow,
  type PalletSettings,
  type VehicleType,
} from '../../types/milkrun';
import {
  downloadOrderExcelTemplate,
  downloadOrderCsvTemplate,
  type TemplateDock,
  parseOrderExcelOrCsv,
} from '../../utils/excelIO';
import { validBoxQuantity, validOrderDate, validateOrder } from '../../utils/orderValidation';

export interface OrdersViewProps {
  orders: OrderRow[];
  fgMasters: FgMasterRecord[];
  boxMasters: BoxMasterRecord[];
  settings: PalletSettings;
  plan: MilkRunPlanResult;
  lang: Lang;
  onChangeVehicleType: (vehicleType: VehicleType) => void;
  onOpenSettings: () => void;
  onAddOrder: (order: Omit<OrderRow, 'id'>) => void;
  onUpdateOrder: (order: OrderRow) => void;
  onDeleteOrder: (id: string) => void;
  onDeleteAllOrders: () => void;
  onQuickQtyChange: (id: string, qtyBox: number) => void;
  onImportOrders: (orders: OrderRow[], mode: 'replace' | 'append') => void;
  onResetSample: () => void;
  onExport: (format: 'xlsx' | 'csv') => void;
}

interface OrderFormState {
  id: string | null;
  fgCode: string;
  partName: string;
  qtyBox: string;
  binTime: string;
  date: string;
  deliveryPoint: string;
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
  date: '',
  deliveryPoint: '7D',
  boxNoOverride: '',
  boxTypeOverride: '',
  widthOverride: '',
  lengthOverride: '',
  heightOverride: '',
};

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  fgMasters,
  boxMasters,
  settings,
  plan,
  lang,
  onChangeVehicleType,
  onOpenSettings,
  onAddOrder,
  onUpdateOrder,
  onDeleteOrder,
  onDeleteAllOrders,
  onQuickQtyChange,
  onImportOrders,
  onResetSample,
  onExport,
}) => {
  const t = createT(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [templateDock, setTemplateDock] = useState<TemplateDock>('7D');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [importPreview, setImportPreview] = useState<OrderRow[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [batchDate, setBatchDate] = useState('');
  const [dateFilter, setDateFilter] = useState('ALL');
  const [pointFilter, setPointFilter] = useState('ALL');
  const [qtyDraft, setQtyDraft] = useState<{ id: string; value: string }>();
  const [qtyError, setQtyError] = useState<string>();
  const dateLabel = lang === 'th' ? 'วันที่จัดส่ง' : 'Delivery date';
  const dates = [...new Set(orders.map((order) => order.date ?? ''))].sort();
  const points = [...new Set(orders.map((order) => order.deliveryPoint ?? '7D'))].sort();
  const [roundFilter, setRoundFilter] = useState<string>('ALL');
  const [supplierFilter, setSupplierFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<OrderFormState>(DEFAULT_ORDER_FORM);
  const [formError, setFormError] = useState<string | null>(null);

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

  const supplierList = useMemo(() => {
    const set = new Set<string>();
    for (const r of resolvedOrders) {
      if (r.supplier.trim()) set.add(r.supplier.trim());
    }
    return Array.from(set).sort();
  }, [resolvedOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const res = resolvedById.get(o.id);
      if (dateFilter !== 'ALL' && (o.date ?? '') !== dateFilter) return false;
      if (pointFilter !== 'ALL' && (o.deliveryPoint ?? '7D') !== pointFilter) return false;
      if (roundFilter !== 'ALL' && o.binTime.trim() !== roundFilter) {
        return false;
      }
      if (supplierFilter !== 'ALL' && (res?.supplier ?? '') !== supplierFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${o.fgCode} ${o.partName} ${o.binTime} ${res?.supplier ?? ''} ${res?.boxNo ?? ''} ${res?.boxType ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) =>
      (a.date ?? '').localeCompare(b.date ?? '') ||
      a.binTime.localeCompare(b.binTime) ||
      (resolvedById.get(a.id)?.supplier ?? '').localeCompare(resolvedById.get(b.id)?.supplier ?? '') ||
      (a.deliveryPoint ?? '').localeCompare(b.deliveryPoint ?? '')
    );
  }, [orders, roundFilter, supplierFilter, search, resolvedById, dateFilter, pointFilter]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const res = await parseOrderExcelOrCsv(file);
    setUploadErrors(res.errors);
    setImportPreview(res.errors.length ? [] : res.orders);
    const matches = resolveOrderRows(res.orders, fgMasters, boxMasters);
    setImportWarnings(matches.flatMap((order, index) => {
      const fileSupplier = res.suppliers?.[order.id];
      if (fileSupplier && fileSupplier.toUpperCase() !== order.supplier.toUpperCase()) {
        return [`Row ${index + 2} · ${order.fgCode} · Supplier: ${fileSupplier} → ${order.supplier} (FG Master)`];
      }
      return order.lookupError ? [`Row ${index + 2} · ${order.fgCode} · ${order.lookupError}`] : [];
    }));
  };

  const openAddModal = () => {
    const firstFg = fgMasters[0];
    setForm({
      ...DEFAULT_ORDER_FORM,
      fgCode: firstFg?.fgCode ?? '',
      partName: firstFg?.partName ?? '',
      date: dateFilter === 'ALL' ? '' : dateFilter,
      binTime: roundFilter !== 'ALL' ? roundFilter : '08:00',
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
      date: o.date ?? '',
      deliveryPoint: o.deliveryPoint ?? '7D',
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

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const fgCode = form.fgCode.trim();
    const optionalNumber = (raw: string) => raw.trim() ? Number(raw) : undefined;
    const payload: Omit<OrderRow, 'id'> = {
      fgCode,
      partName: form.partName.trim() || fgCode,
      date: form.date || undefined,
      qtyBox: Number(form.qtyBox),
      binTime: form.binTime.trim(),
      deliveryPoint: form.deliveryPoint.trim(),
      boxNoOverride: form.boxNoOverride.trim() || undefined,
      boxTypeOverride: form.boxTypeOverride.trim() || undefined,
      widthOverride: optionalNumber(form.widthOverride),
      lengthOverride: optionalNumber(form.lengthOverride),
      heightOverride: optionalNumber(form.heightOverride),
    };
    const issues = validateOrder(payload, true, lang);
    if (issues.length) {
      setFormError(issues.join(' · '));
      return;
    }

    if (form.id) {
      onUpdateOrder({ id: form.id, ...payload });
    } else {
      onAddOrder(payload);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-4">
      {/* Unplaced Orders Alert */}
      {plan.unplacedOrders.length > 0 && (
        <div className="panel-card border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <span>
              {t('unplacedOrders')} ({plan.unplacedOrders.length})
            </span>
          </div>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {plan.unplacedOrders.map((u, idx) => (
              <li key={`${u.order.id}-${idx}`}>
                <strong className="font-mono">{u.order.fgCode}</strong> (
                {u.order.binTime}, ×{u.unplacedQty}): {u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main Orders NexERP Card */}
      <section className="panel-card overflow-hidden">
        {/* Card Toolbar Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input with pl-9 (zero icon overlap!) */}
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('search')}
                className="input-compact pl-9"
              />
            </div>

            <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
              aria-label={dateLabel} className="input-compact w-auto">
              <option value="ALL">{lang === 'th' ? 'ทุกวันที่' : 'All dates'}</option>
              {dates.map((date) => <option key={date} value={date}>
                {date || (lang === 'th' ? 'ยังไม่ระบุวันที่' : 'Undated')}
              </option>)}
            </select>
            <select value={pointFilter} onChange={(e) => setPointFilter(e.target.value)}
              aria-label={t('colDeliveryPoint')} className="input-compact w-auto">
              <option value="ALL">{lang === 'th' ? 'ทุกจุดส่ง' : 'All delivery points'}</option>
              {points.map((point) => <option key={point}>{point}</option>)}
            </select>

            <div className="w-32">
              <select
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value)}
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
            </div>

            <div className="w-32">
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                aria-label="Filter by Supplier"
                className="input-compact"
              >
                <option value="ALL">{t('allSuppliers')}</option>
                {supplierList.map((sup) => (
                  <option key={sup} value={sup}>
                    {sup}
                  </option>
                ))}
              </select>
            </div>

            {/* 6W / 4W Quick Pill */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onChangeVehicleType('6w')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  settings.vehicleType === '6w'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                6W
              </button>
              <button
                type="button"
                onClick={() => onChangeVehicleType('4w')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  settings.vehicleType === '4w'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                4W
              </button>
            </div>

            <button type="button" className="btn-flat" onClick={onOpenSettings}>
              {t('navSettings')}
            </button>
          </div>

          {dateFilter === '' && filteredOrders.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                {dateLabel}
                <input type="date" className="input-compact" value={batchDate}
                  onChange={(event) => setBatchDate(event.target.value)} />
              </label>
              <button type="button" className="btn-flat" disabled={!validOrderDate(batchDate)}
                onClick={() => {
                  const ids = new Set(filteredOrders.map((order) => order.id));
                  onImportOrders(orders.map((order) => ids.has(order.id) ? { ...order, date: batchDate } : order), 'replace');
                  setDateFilter(batchDate);
                }}>
                {lang === 'th' ? 'กำหนดวันที่ให้ผลการกรอง' : 'Assign date to filtered orders'} ({filteredOrders.length})
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => { setUploadErrors([]); setUploadModalOpen(true); }}
              className="btn-flat"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>{t('uploadExcel')}</span>
            </button>

            <label className="flex items-center gap-2 text-xs font-medium">
              {lang === 'th' ? 'Dock ของเทมเพลต' : 'Template dock'}
              <select className="input-compact w-auto" value={templateDock}
                onChange={(event) => setTemplateDock(event.target.value === '7E' ? '7E' : '7D')}>
                <option value="7D">7D</option>
                <option value="7E">7E</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() =>
                downloadOrderExcelTemplate(fgMasters, boxMasters, templateDock)
              }
              className="btn-flat"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>{t('downloadTemplate')}</span>
            </button>

            <button
              type="button"
              onClick={() => onExport('xlsx')}
              className="btn-flat"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('exportPlan')}</span>
            </button>

            <button type="button" onClick={() => downloadOrderCsvTemplate(fgMasters, boxMasters, templateDock)} className="btn-flat">
              {lang === 'th' ? 'เทมเพลต CSV' : 'CSV template'}
            </button>
            <button type="button" onClick={() => onExport('csv')} className="btn-flat">
              {lang === 'th' ? 'ส่งออกออเดอร์ CSV' : 'Export orders CSV'}
            </button>

            <button type="button" onClick={onResetSample} className="btn-flat">
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              <span>{t('resetSample')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (orders.length > 0 && window.confirm(t('confirmDeleteAll'))) {
                  onDeleteAllOrders();
                }
              }}
              disabled={orders.length === 0}
              className="btn-flat text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('deleteAll')}</span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="btn-primary"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('addRow')}</span>
            </button>
          </div>
        </div>

        {/* Upload Errors */}
        {uploadErrors.length > 0 && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {uploadErrors.length} error(s)
              </span>
              <button
                type="button"
                onClick={() => setUploadErrors([])}
                className="text-rose-600 hover:text-rose-900 dark:text-rose-400"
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

        {/* Order Table */}
        <div className="overflow-x-auto">
          <table className="data-table min-w-[1000px]">
            <thead>
              <tr>
                <th>{t('colFgCode')}</th>
                <th>{t('colPartName')}</th>
                <th>{t('supplier')}</th>
                <th className="w-[92px] text-center">{t('colQtyBox')}</th>
                <th>{dateLabel}</th>
                <th className="w-[84px] text-center">{t('colBinTime')}</th>
                <th className="w-[74px] text-center">{t('colDeliveryPoint')}</th>
                <th className="col-override">{t('colBoxNo')}</th>
                <th className="col-override">{t('colBoxType')}</th>
                <th className="col-override text-right">{t('colWidth')}</th>
                <th className="col-override text-right">{t('colLength')}</th>
                <th className="col-override text-right">{t('colHeight')}</th>
                <th className="text-center">{t('colStatus')}</th>
                <th className="no-print w-[92px] text-right">
                  {t('colAction')}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o, index) => {
                  const previous = filteredOrders[index - 1];
                  const startsRound = !previous || previous.date !== o.date || previous.binTime !== o.binTime;
                  const res = resolvedById.get(o.id);
                  const isOk = res?.lookupStatus === 'ok';
                  return (
                    <React.Fragment key={o.id}>
                      {startsRound && <tr>
                        <td colSpan={14} className="bg-slate-100 text-left font-semibold dark:bg-slate-800">
                          {o.date || (lang === 'th' ? 'ยังไม่ระบุวันที่' : 'Undated')} · {o.binTime}
                        </td>
                      </tr>}
                    <tr>
                      <td className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {o.fgCode}
                      </td>
                      <td className="text-slate-700 dark:text-slate-300">
                        {res?.partName ?? o.partName}
                      </td>
                      <td>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {res?.supplier ?? '—'}
                        </span>
                      </td>
                      <td className="text-center">
                        <div className="mx-auto w-16">
                          <input
                            type="number"
                            min={1}
                            value={qtyDraft?.id === o.id ? qtyDraft.value : o.qtyBox}
                            onChange={(e) => {
                              setQtyError(undefined);
                              setQtyDraft({ id: o.id, value: e.target.value });
                            }}
                            onBlur={(e) => {
                              if (qtyDraft?.id !== o.id) return;
                              const value = Number(e.target.value);
                              if (validBoxQuantity(value)) onQuickQtyChange(o.id, value);
                              else setQtyError(o.id);
                              setQtyDraft(undefined);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur();
                            }}
                            aria-invalid={qtyError === o.id}
                            aria-label={`Qty ${o.fgCode}`}
                            className="input-compact py-1 text-center font-mono font-bold"
                          />
                          {qtyError === o.id && <p role="alert" className="text-xs text-rose-600">
                            {o.fgCode} · {lang === 'th' ? 'จำนวนต้องเป็นจำนวนเต็มบวก' : 'Enter a positive whole number'}
                          </p>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap font-mono">{o.date ?? '—'}</td>
                      <td className="text-center font-mono font-semibold text-slate-700 dark:text-slate-300">
                        {o.binTime}
                      </td>
                      <td className="text-center">
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {o.deliveryPoint || '7D'}
                        </span>
                      </td>
                      <td
                        className={`col-override font-mono ${
                          o.boxNoOverride ? 'font-bold' : ''
                        }`}
                      >
                        {res?.boxNo ?? '—'}
                      </td>
                      <td
                        className={`col-override font-mono ${
                          o.boxTypeOverride ? 'font-bold' : ''
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {res && isOk && (
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-black/20"
                              style={{ backgroundColor: res.color }}
                            />
                          )}
                          <span>{res?.boxType ?? '—'}</span>
                        </span>
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.widthOverride !== undefined ? 'font-bold' : ''
                        }`}
                      >
                        {res && res.width > 0 ? res.width.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.lengthOverride !== undefined ? 'font-bold' : ''
                        }`}
                      >
                        {res && res.length > 0 ? res.length.toFixed(2) : '—'}
                      </td>
                      <td
                        className={`col-override text-right font-mono ${
                          o.heightOverride !== undefined ? 'font-bold' : ''
                        }`}
                      >
                        {res && res.height > 0 ? res.height.toFixed(2) : '—'}
                      </td>
                      <td className="text-center">
                        {isOk ? (
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
                            {t('statusOk')}
                          </span>
                        ) : (
                          <span
                            title={res?.lookupError}
                            className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800"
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
                            className="btn-flat px-2 py-1"
                            title={t('edit')}
                          >
                            <Pencil className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.currentTarget.blur();
                              const sy = window.scrollY;
                              onDeleteOrder(o.id);
                              window.requestAnimationFrame(() =>
                                window.scrollTo(0, sy)
                              );
                            }}
                            className="btn-flat px-2 py-1 text-rose-600 dark:text-rose-400"
                            title={t('delete')}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Upload Excel/CSV Modal with 6W/4W Vehicle Selector */}
      {uploadModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => { setImportPreview([]); setUploadModalOpen(false); }}
        >
          <div
            className="panel-card w-full max-w-md overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <span>{t('uploadExcel')}</span>
              <button
                type="button"
                onClick={() => { setImportPreview([]); setUploadModalOpen(false); }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-4 text-xs">
              {uploadErrors.length > 0 && <ul role="alert" className="space-y-1 text-rose-600">
                {uploadErrors.map((error, index) => <li key={index}>{error}</li>)}
              </ul>}
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  Mode
                </label>
                <select
                  value={importMode}
                  onChange={(e) =>
                    setImportMode(e.target.value as 'replace' | 'append')
                  }
                  className="input-compact"
                >
                  <option value="replace">{t('replaceMode')}</option>
                  <option value="append">{t('appendMode')}</option>
                </select>
              </div>

              {importPreview.length > 0 && (
                <div className="space-y-2">
                  {importWarnings.length > 0 && <ul className="max-h-28 overflow-y-auto text-amber-700 dark:text-amber-300">
                    {importWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>}
                  <p>{importPreview.length} {lang === 'th' ? 'ออเดอร์พร้อมนำเข้า' : 'orders ready to import'}</p>
                  <ul className="max-h-40 overflow-y-auto">
                    {importPreview.map((order) => <li key={order.id}>
                      {order.date ?? '—'} · {order.binTime} · {order.fgCode} · {order.qtyBox}
                    </li>)}
                  </ul>
                  <button type="button" className="btn-primary" onClick={() => {
                    const existingIds = new Set(orders.map((order) => order.id));
                    const conflict = importMode === 'append'
                      ? importPreview.findIndex((order) => existingIds.has(order.id)) : -1;
                    if (conflict >= 0) {
                      setUploadErrors([`Row ${conflict + 2}: Order ID already exists. Use Replace or assign a new ID.`]);
                      return;
                    }
                    onImportOrders(importPreview, importMode);
                    setImportPreview([]);
                    setUploadModalOpen(false);
                  }}>{lang === 'th' ? 'ยืนยันนำเข้า' : 'Confirm import'}</button>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setImportPreview([]); setUploadModalOpen(false); }}
                  className="btn-flat"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{t('uploadExcel')}</span>
                </button>
              </div>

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
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Order Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="panel-card w-full max-w-lg overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <span>
                {form.id ? t('edit') : t('addRow')} — {t('navOrders')}
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              className="space-y-3.5 p-4 text-xs"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colFgCode')} *
                  </label>
                  <input
                    type="text"
                    list="fg-master-datalist"
                    required
                    value={form.fgCode}
                    onChange={(e) => handleModalFgChange(e.target.value)}
                    placeholder="FG-1001"
                    className="input-compact font-mono font-bold"
                  />
                  <datalist id="fg-master-datalist">
                    {fgMasters.map((f) => (
                      <option
                        key={f.id}
                        value={f.fgCode}
                        label={`${f.partName} (${f.supplier} • ${f.boxNo})`}
                      />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colPartName')}
                  </label>
                  <input
                    type="text"
                    value={form.partName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, partName: e.target.value }))
                    }
                    className="input-compact"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colQtyBox')} *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.qtyBox}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, qtyBox: e.target.value }))
                    }
                    className="input-compact font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold">
                    {dateLabel} *
                    <input type="date" required className="input-compact" value={form.date}
                      onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))} />
                  </label>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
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
                    className="input-compact font-mono font-bold"
                  />
                  <datalist id="bintime-datalist">
                    {binTimeList.map((bt) => (
                      <option key={bt} value={bt} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colDeliveryPoint')} *
                  </label>
                  <input
                    type="text"
                    list="delivery-point-datalist"
                    required
                    value={form.deliveryPoint}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        deliveryPoint: e.target.value,
                      }))
                    }
                    placeholder="7D / 7E"
                    className="input-compact font-mono font-bold"
                  />
                  <datalist id="delivery-point-datalist">
                    <option value="7D" />
                    <option value="7E" />
                  </datalist>
                </div>
              </div>

              {/* Optional Yellow Overrides */}
              <div className="space-y-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-800/70 dark:bg-amber-950/30">
                <div className="text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                  {t('overrideHint')}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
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
                      className="input-compact"
                    >
                      <option value="">(Auto)</option>
                      {boxMasters.map((b) => (
                        <option key={b.id} value={b.boxNo}>
                          {b.boxNo} ({b.boxType})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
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
                      className="input-compact"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {t('colWidth')}
                    </label>
                    <input
                      type="number"
                      step="any"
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
                      className="input-compact font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {t('colLength')}
                    </label>
                    <input
                      type="number"
                      step="any"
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
                      className="input-compact font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {t('colHeight')}
                    </label>
                    <input
                      type="number"
                      step="any"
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
                      className="input-compact font-mono"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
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
