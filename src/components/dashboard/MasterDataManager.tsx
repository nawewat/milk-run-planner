import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Image as ImageIcon,
  Minus,
  Palette,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BOX_SHAPE_OPTIONS,
  compressImageFileToDataUrl,
  resolveAssetUrl,
  resolveBoxAppearance,
  type BoxAppearanceConfig,
  type BoxAppearanceStore,
  type BoxShapeStyle,
} from '../../types/appearance';
import type { BoxMasterRecord } from '../../types/boxMaster';
import {
  BOX_CATEGORIES,
  BOX_CATEGORY_META,
  PALLET_LENGTH,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  isStackableBase,
  type BoxCategory,
  type BoxItem,
  type DeliveryCycle,
  type UnplacedItem,
} from '../../types/milkrun';

export interface MasterDataManagerProps {
  items: BoxItem[];
  boxMasters: BoxMasterRecord[];
  unplacedItems: UnplacedItem[];
  warnings?: string[];
  appearanceStore: BoxAppearanceStore;
  onAddItem: (item: Omit<BoxItem, 'id'>) => void;
  onUpdateItem: (item: BoxItem) => void;
  onDeleteItem: (id: string) => void;
  onQuickQuantityChange: (id: string, newQuantity: number) => void;
  onToggleCycle: (id: string) => void;
  onOpenAppearanceForSku: (sku: string) => void;
  onUpdateSkuAppearance: (
    sku: string,
    patch: Partial<BoxAppearanceConfig> | null
  ) => void;
  onOpenExcelUpload: () => void;
  onExportExcel: () => void;
}

type CycleFilter = 'all' | DeliveryCycle;

interface DimensionValidation {
  fits: boolean;
  message: string | null;
}

function validateBoxDimensions(
  width: number,
  length: number,
  height: number
): DimensionValidation {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(length) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    length <= 0 ||
    height <= 0
  ) {
    return {
      fits: false,
      message: 'W, L, H ต้อง > 0 m',
    };
  }

  const minFoot = Math.min(width, length);
  const maxFoot = Math.max(width, length);
  const footprintFits =
    minFoot <= PALLET_WIDTH + 1e-6 && maxFoot <= PALLET_LENGTH + 1e-6;
  const heightFits = height <= PALLET_NET_HEIGHT + 1e-6;

  if (!footprintFits && !heightFits) {
    return {
      fits: false,
      message: `เกินขอบเขต ${PALLET_WIDTH.toFixed(2)}×${PALLET_LENGTH.toFixed(2)}×${PALLET_NET_HEIGHT.toFixed(2)}m`,
    };
  }
  if (!footprintFits) {
    return {
      fits: false,
      message: `ฐานเกิน ${PALLET_WIDTH.toFixed(2)}×${PALLET_LENGTH.toFixed(2)}m`,
    };
  }
  if (!heightFits) {
    return {
      fits: false,
      message: `สูงเกิน ${PALLET_NET_HEIGHT.toFixed(2)}m (ห้ามหมุน H)`,
    };
  }
  return { fits: true, message: null };
}

interface FormState {
  id: string | null;
  sku: string;
  name: string;
  category: BoxCategory;
  width: string;
  length: string;
  height: string;
  quantity: string;
  cycle: DeliveryCycle;
}

interface ModalAppearanceDraft {
  touched: boolean;
  primaryColor?: string;
  shapeStyle?: BoxShapeStyle;
  frontImageUrl?: string;
  sideImageUrl?: string;
  clearFront?: boolean;
  clearSide?: boolean;
}

const DEFAULT_FORM: FormState = {
  id: null,
  sku: '',
  name: '',
  category: 'BLACK',
  width: '0.55',
  length: '0.40',
  height: '0.25',
  quantity: '12',
  cycle: 'current',
};

const EMPTY_APPEARANCE_DRAFT: ModalAppearanceDraft = {
  touched: false,
};

const FACTORY_SIZE_PRESETS: Record<
  BoxCategory,
  { w: string; l: string; h: string }
> = {
  BLACK: { w: '0.55', l: '0.40', h: '0.25' },
  CB1: { w: '0.55', l: '0.40', h: '0.32' },
  FB1: { w: '0.27', l: '0.35', h: '0.21' },
  FC1: { w: '0.54', l: '0.35', h: '0.21' },
  FV1: { w: '0.35', l: '0.27', h: '0.21' },
  FZ1: { w: '0.35', l: '0.54', h: '0.21' },
  SN1: { w: '0.35', l: '0.28', h: '0.09' },
};

export const MasterDataManager: React.FC<MasterDataManagerProps> = ({
  items,
  boxMasters,
  unplacedItems,
  warnings = [],
  appearanceStore,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onQuickQuantityChange,
  onToggleCycle,
  onOpenAppearanceForSku,
  onUpdateSkuAppearance,
  onOpenExcelUpload,
  onExportExcel,
}) => {
  const [cycleFilter, setCycleFilter] = useState<CycleFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BoxCategory>(
    'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [appearanceSectionOpen, setAppearanceSectionOpen] = useState(false);
  const [appearanceDraft, setAppearanceDraft] = useState<ModalAppearanceDraft>(
    EMPTY_APPEARANCE_DRAFT
  );
  const [modalUploadError, setModalUploadError] = useState<string | null>(null);
  const [modalUploading, setModalUploading] = useState<'front' | 'side' | null>(
    null
  );

  const currentCount = useMemo(
    () => items.filter((i) => i.cycle === 'current').length,
    [items]
  );
  const nextCount = useMemo(
    () => items.filter((i) => i.cycle === 'next').length,
    [items]
  );
  const currentBoxes = useMemo(
    () =>
      items
        .filter((i) => i.cycle === 'current')
        .reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );
  const nextBoxes = useMemo(
    () =>
      items
        .filter((i) => i.cycle === 'next')
        .reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (cycleFilter !== 'all' && item.cycle !== cycleFilter) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const meta = BOX_CATEGORY_META[item.category];
        const hay =
          `${item.sku} ${item.name} ${item.category} ${meta.shortLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, cycleFilter, categoryFilter, searchQuery]);

  const unplacedIdSet = useMemo(
    () => new Set(unplacedItems.map((u) => u.item.id)),
    [unplacedItems]
  );

  const parsedW = Number(form.width);
  const parsedL = Number(form.length);
  const parsedH = Number(form.height);
  const parsedQty = Math.floor(Number(form.quantity));
  const liveDimValidation = validateBoxDimensions(parsedW, parsedL, parsedH);

  const resolvedModalAppearance = useMemo(() => {
    const base = resolveBoxAppearance(
      form.category,
      form.sku.trim().toUpperCase(),
      appearanceStore
    );
    return {
      ...base,
      primaryColor: appearanceDraft.primaryColor ?? base.primaryColor,
      shapeStyle: appearanceDraft.shapeStyle ?? base.shapeStyle,
      frontImageUrl: appearanceDraft.clearFront
        ? undefined
        : appearanceDraft.frontImageUrl ?? base.frontImageUrl,
      sideImageUrl: appearanceDraft.clearSide
        ? undefined
        : appearanceDraft.sideImageUrl ?? base.sideImageUrl,
    };
  }, [form.category, form.sku, appearanceStore, appearanceDraft]);

  const openAddModal = () => {
    setForm({
      ...DEFAULT_FORM,
      cycle: cycleFilter === 'next' ? 'next' : 'current',
    });
    setFormError(null);
    setModalUploadError(null);
    setAppearanceDraft(EMPTY_APPEARANCE_DRAFT);
    setAppearanceSectionOpen(false);
    setModalOpen(true);
  };

  const openEditModal = (item: BoxItem) => {
    setForm({
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      width: String(item.width),
      length: String(item.length),
      height: String(item.height),
      quantity: String(item.quantity),
      cycle: item.cycle,
    });
    setFormError(null);
    setModalUploadError(null);
    setAppearanceDraft(EMPTY_APPEARANCE_DRAFT);
    setAppearanceSectionOpen(Boolean(appearanceStore.skuOverrides[item.sku]));
    setModalOpen(true);
  };

  const handleCategoryChangeInModal = (cat: BoxCategory) => {
    const std = FACTORY_SIZE_PRESETS[cat];
    setForm((prev) => ({
      ...prev,
      category: cat,
      // Auto-fill standard factory size only when adding a new SKU
      ...(prev.id === null ? { width: std.w, length: std.l, height: std.h } : {}),
    }));
  };

  const handleModalImageUpload = async (
    slot: 'front' | 'side',
    file: File | undefined
  ) => {
    if (!file) return;
    setModalUploadError(null);
    setModalUploading(slot);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 512, 0.82);
      setAppearanceDraft((prev) =>
        slot === 'front'
          ? {
              ...prev,
              touched: true,
              frontImageUrl: dataUrl,
              clearFront: false,
            }
          : {
              ...prev,
              touched: true,
              sideImageUrl: dataUrl,
              clearSide: false,
            }
      );
    } catch (err: unknown) {
      setModalUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดไฟล์ภาพได้'
      );
    } finally {
      setModalUploading(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sku = form.sku.trim().toUpperCase();
    const name = form.name.trim();

    if (!sku) {
      setFormError('กรุณาระบุรหัส SKU');
      return;
    }
    if (!name) {
      setFormError('กรุณาระบุชื่อสินค้า');
      return;
    }
    if (
      !Number.isFinite(parsedW) ||
      parsedW <= 0 ||
      !Number.isFinite(parsedL) ||
      parsedL <= 0 ||
      !Number.isFinite(parsedH) ||
      parsedH <= 0
    ) {
      setFormError('W, L, H ต้อง > 0 m');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      setFormError('Quantity ต้อง >= 1');
      return;
    }

    const payload: Omit<BoxItem, 'id'> = {
      sku,
      name,
      category: form.category,
      width: Math.round(parsedW * 1000) / 1000,
      length: Math.round(parsedL * 1000) / 1000,
      height: Math.round(parsedH * 1000) / 1000,
      quantity: parsedQty,
      cycle: form.cycle,
    };

    if (form.id) {
      onUpdateItem({ id: form.id, ...payload });
    } else {
      onAddItem(payload);
    }

    if (appearanceDraft.touched) {
      const patch: Partial<BoxAppearanceConfig> = {};
      if (appearanceDraft.primaryColor !== undefined) {
        patch.primaryColor = appearanceDraft.primaryColor;
      }
      if (appearanceDraft.shapeStyle !== undefined) {
        patch.shapeStyle = appearanceDraft.shapeStyle;
      }
      if (appearanceDraft.clearFront) {
        patch.frontImageUrl = '';
      } else if (appearanceDraft.frontImageUrl !== undefined) {
        patch.frontImageUrl = appearanceDraft.frontImageUrl;
      }
      if (appearanceDraft.clearSide) {
        patch.sideImageUrl = '';
      } else if (appearanceDraft.sideImageUrl !== undefined) {
        patch.sideImageUrl = appearanceDraft.sideImageUrl;
      }
      if (Object.keys(patch).length > 0) {
        onUpdateSkuAppearance(sku, patch);
      }
    }

    setModalOpen(false);
  };

  return (
    <section aria-label="SKU Master Data" className="space-y-2.5">
      {/* ERP Search Criteria Panel */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
          <span>[MM0202] Order / SKU Master Data — Search Criteria</span>
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={openAddModal}
              className="erp-btn-primary"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add SKU</span>
            </button>
            <button
              type="button"
              onClick={onOpenExcelUpload}
              className="erp-btn"
            >
              <Upload className="h-3.5 w-3.5 text-[#1a5eb8]" />
              <span>Upload Excel/CSV</span>
            </button>
            <button
              type="button"
              onClick={onExportExcel}
              className="erp-btn"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              <span>Export .xlsx</span>
            </button>
          </div>
        </div>

        {/* Classic ERP 2-Row Criteria Grid */}
        <div className="no-print overflow-x-auto p-2">
          <table className="w-full min-w-[760px] border-collapse text-xs">
            <tbody>
              <tr>
                <td className="erp-label-cell w-[120px]">Cycle</td>
                <td className="border border-[#b8cce4] bg-white p-1.5">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCycleFilter('all')}
                      className={
                        cycleFilter === 'all' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      All ({items.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCycleFilter('current')}
                      className={
                        cycleFilter === 'current'
                          ? 'erp-btn-primary'
                          : 'erp-btn'
                      }
                    >
                      Current ({currentCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCycleFilter('next')}
                      className={
                        cycleFilter === 'next' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      Next ({nextCount})
                    </button>
                  </div>
                </td>
                <td className="erp-label-cell w-[120px]">Search SKU/Name</td>
                <td className="border border-[#b8cce4] bg-white p-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="SKU / Name..."
                      className="w-full rounded-[2px] border border-[#9ab6d8] bg-white py-1 pr-2 pl-7 text-xs focus:border-[#1a5eb8] focus:outline-none"
                    />
                  </div>
                </td>
              </tr>
              <tr>
                <td className="erp-label-cell">Container Type</td>
                <td className="border border-[#b8cce4] bg-white p-1.5">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('ALL')}
                      className={
                        categoryFilter === 'ALL' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      ALL
                    </button>
                    {BOX_CATEGORIES.map((cat) => {
                      const meta = BOX_CATEGORY_META[cat];
                      const active = categoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-bold ${
                            active
                              ? `${meta.badgeClass} ring-1 ring-[#1a5eb8]`
                              : 'border-[#b8cce4] bg-white text-slate-700 hover:bg-[#eef5fd]'
                          }`}
                        >
                          {meta.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td className="erp-label-cell">Totals</td>
                <td className="border border-[#b8cce4] bg-[#f8fbff] px-2.5 py-1 font-mono text-[11.5px] text-slate-800">
                  Current: <strong>{currentBoxes}</strong> | Next:{' '}
                  <strong className="text-teal-700">{nextBoxes}</strong> | Rows:{' '}
                  <strong>{filteredItems.length}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Unplaced & Warnings Strip */}
      {(unplacedItems.length > 0 || warnings.length > 0) && (
        <div className="rounded-[2px] border border-rose-400 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div className="space-y-1">
              {unplacedItems.map((u, idx) => (
                <div key={`${u.item.id}-${idx}`}>
                  <strong className="font-mono">{u.item.sku}</strong> (
                  {u.unplacedQty}): {u.reason}
                </div>
              ))}
              {warnings.map((w, idx) => (
                <div key={idx} className="text-amber-900">
                  {w}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dense ERP Data Table */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center justify-between">
          <span>Order &amp; Container List ({filteredItems.length} rows)</span>
          <span className="font-mono text-[11px] font-normal text-[#2c4e7a]">
            7 Types: TP-Box, CB1, FB1, FC1, FV1, FZ1, SN1
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="erp-table min-w-[960px]">
            <thead>
              <tr>
                <th className="w-[46px] text-center">3D</th>
                <th>SKU</th>
                <th>Product Name</th>
                <th>Type</th>
                <th>Stacking</th>
                <th>W × L × H (m)</th>
                <th>Cycle</th>
                <th className="text-center">Qty</th>
                <th className="no-print text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-8 text-center text-xs text-slate-400"
                  >
                    ไม่พบรายการสินค้าตามเงื่อนไข
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const meta = BOX_CATEGORY_META[item.category];
                  const isBase = isStackableBase(item.category);
                  const dimCheck = validateBoxDimensions(
                    item.width,
                    item.length,
                    item.height
                  );
                  const isUnplaced = unplacedIdSet.has(item.id);
                  const resolvedApp = resolveBoxAppearance(
                    item.category,
                    item.sku,
                    appearanceStore
                  );
                  const thumbUrl = resolveAssetUrl(
                    resolvedApp.frontImageUrl ?? resolvedApp.sideImageUrl
                  );

                  return (
                    <tr
                      key={item.id}
                      className={
                        !dimCheck.fits || isUnplaced ? 'bg-rose-50/70' : ''
                      }
                    >
                      <td className="text-center">
                        <button
                          type="button"
                          onClick={() => onOpenAppearanceForSku(item.sku)}
                          title={`แต่งรูป 3D: ${item.sku}`}
                          className="relative mx-auto flex h-7 w-7 items-center justify-center overflow-hidden rounded-[2px] border border-black/20"
                          style={{ backgroundColor: resolvedApp.primaryColor }}
                        >
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={item.sku}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span
                              className="h-1 w-4 rounded-full"
                              style={{
                                backgroundColor:
                                  resolvedApp.rimColor ??
                                  resolvedApp.accentColor,
                              }}
                            />
                          )}
                        </button>
                      </td>

                      <td className="font-mono font-bold text-slate-900">
                        <div className="flex items-center gap-1">
                          <span>{item.sku}</span>
                          {(!dimCheck.fits || isUnplaced) && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-rose-600"
                              aria-label="Oversized"
                            />
                          )}
                        </div>
                      </td>

                      <td className="text-slate-800">{item.name}</td>

                      <td>
                        <span
                          className={`inline-block rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </td>

                      <td className="text-[11px]">
                        <span
                          className={`rounded-[2px] px-1.5 py-0.5 font-semibold ${
                            isBase
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isBase ? 'Base (Multi)' : 'Top-Only (1L)'}
                        </span>
                      </td>

                      <td
                        className={`font-mono font-semibold ${
                          dimCheck.fits ? 'text-slate-900' : 'text-rose-700'
                        }`}
                      >
                        {item.width.toFixed(2)}×{item.length.toFixed(2)}×
                        {item.height.toFixed(2)}
                      </td>

                      <td>
                        <button
                          type="button"
                          onClick={() => onToggleCycle(item.id)}
                          className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] font-bold ${
                            item.cycle === 'current'
                              ? 'border-[#9ab6d8] bg-[#e9f2fc] text-[#153e75]'
                              : 'border-teal-400 bg-teal-50 text-teal-800'
                          }`}
                        >
                          <span>
                            {item.cycle === 'current' ? 'Current' : 'Next'}
                          </span>
                          <ArrowLeftRight className="no-print h-2.5 w-2.5 opacity-60" />
                        </button>
                      </td>

                      <td>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onQuickQuantityChange(
                                item.id,
                                Math.max(1, item.quantity - 1)
                              )
                            }
                            disabled={item.quantity <= 1}
                            className="no-print erp-btn px-1 py-0.5"
                            aria-label={`ลดจำนวน ${item.sku}`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={9999}
                            value={item.quantity}
                            onChange={(e) => {
                              const val = Math.floor(Number(e.target.value));
                              if (Number.isFinite(val) && val >= 1) {
                                onQuickQuantityChange(item.id, val);
                              }
                            }}
                            aria-label={`จำนวน ${item.sku}`}
                            className="h-6 w-14 rounded-[2px] border border-[#9ab6d8] bg-white text-center font-mono text-xs font-bold focus:border-[#1a5eb8] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onQuickQuantityChange(item.id, item.quantity + 1)
                            }
                            className="no-print erp-btn px-1 py-0.5"
                            aria-label={`เพิ่มจำนวน ${item.sku}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>

                      <td className="no-print text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenAppearanceForSku(item.sku)}
                            className="erp-btn px-1.5 py-0.5"
                            title="แต่งรูป 3D"
                          >
                            <Palette className="h-3 w-3 text-amber-700" />
                            <span>3D</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="erp-btn px-1.5 py-0.5"
                            title="แก้ไข"
                          >
                            <Pencil className="h-3 w-3 text-[#1a5eb8]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            className="erp-btn px-1.5 py-0.5 text-rose-700"
                            title="ลบ"
                            aria-label={`ลบ ${item.sku}`}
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
      </div>

      {/* ERP Add / Edit SKU Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sku-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="erp-panel max-h-[92vh] w-full max-w-xl overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="erp-panel-header flex items-center justify-between">
              <span id="sku-modal-title">
                {form.id ? 'Edit SKU' : 'Add New SKU'}
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-[2px] p-0.5 text-[#153e75] hover:bg-[#b8d3f0]"
                aria-label="ปิด"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 p-3.5 text-xs">
              {/* SKU & Name */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="sku-input"
                    className="mb-1 block font-bold text-[#153e75]"
                  >
                    SKU *
                  </label>
                  <input
                    id="sku-input"
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sku: e.target.value }))
                    }
                    placeholder="TP-A105"
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1.5 font-mono font-bold uppercase focus:border-[#1a5eb8] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="name-input"
                    className="mb-1 block font-bold text-[#153e75]"
                  >
                    Product Name *
                  </label>
                  <input
                    id="name-input"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="ชื่อสินค้า"
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1.5 focus:border-[#1a5eb8] focus:outline-none"
                  />
                </div>
              </div>

              {/* Quick Pick from Box Master */}
              {boxMasters.length > 0 && (
                <div className="rounded-[2px] border border-[#b8cce4] bg-[#eef5fd] p-2">
                  <label
                    htmlFor="box-master-picker"
                    className="mb-1 block text-[11px] font-bold text-[#153e75]"
                  >
                    เลือกจาก Master กล่อง (Auto-Fill Type &amp; W × L × H)
                  </label>
                  <select
                    id="box-master-picker"
                    defaultValue=""
                    onChange={(e) => {
                      const picked = boxMasters.find(
                        (m) => m.id === e.target.value
                      );
                      if (!picked) return;
                      setForm((prev) => ({
                        ...prev,
                        category: picked.category,
                        width: picked.width.toFixed(2),
                        length: picked.length.toFixed(2),
                        height: picked.height.toFixed(2),
                      }));
                    }}
                    className="w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1 text-xs text-slate-900 focus:border-[#1a5eb8] focus:outline-none"
                  >
                    <option value="">-- เลือกขนาดกล่องมาตรฐานจาก Master กล่อง --</option>
                    {boxMasters.map((m) => (
                      <option key={m.id} value={m.id}>
                        [{m.code}] {m.name} ({m.width.toFixed(2)}×
                        {m.length.toFixed(2)}×{m.height.toFixed(2)}m)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 7 Container Types Selector */}
              <div>
                <div className="mb-1 font-bold text-[#153e75]">
                  Container Type (7 Types)
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {BOX_CATEGORIES.map((cat) => {
                    const meta = BOX_CATEGORY_META[cat];
                    const selected = form.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => handleCategoryChangeInModal(cat)}
                        className={`flex items-center justify-between rounded-[2px] border px-2 py-1.5 text-left ${
                          selected
                            ? 'border-[#1a5eb8] bg-[#e5effa] ring-1 ring-[#1a5eb8]'
                            : 'border-[#b8cce4] bg-white hover:bg-[#f4f8fd]'
                        }`}
                      >
                        <span
                          className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                        <span className="text-[10px] text-slate-600">
                          {isStackableBase(cat) ? 'Base' : 'Top'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dimensions W x L x H */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-bold text-[#153e75]">
                    Dimensions (m) — Max {PALLET_WIDTH.toFixed(2)}×
                    {PALLET_LENGTH.toFixed(2)}×{PALLET_NET_HEIGHT.toFixed(2)}m
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const std = FACTORY_SIZE_PRESETS[form.category];
                      setForm((prev) => ({
                        ...prev,
                        width: std.w,
                        length: std.l,
                        height: std.h,
                      }));
                    }}
                    className="erp-btn px-2 py-0.5 text-[11px]"
                  >
                    Standard {BOX_CATEGORY_META[form.category].shortLabel} Size
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="width-input"
                      className="mb-0.5 block text-[11px] font-semibold text-slate-600"
                    >
                      Width (m)
                    </label>
                    <input
                      id="width-input"
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.00"
                      required
                      value={form.width}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, width: e.target.value }))
                      }
                      className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-semibold focus:border-[#1a5eb8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="length-input"
                      className="mb-0.5 block text-[11px] font-semibold text-slate-600"
                    >
                      Length (m)
                    </label>
                    <input
                      id="length-input"
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.00"
                      required
                      value={form.length}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, length: e.target.value }))
                      }
                      className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-semibold focus:border-[#1a5eb8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="height-input"
                      className="mb-0.5 block text-[11px] font-semibold text-slate-600"
                    >
                      Height (m)
                    </label>
                    <input
                      id="height-input"
                      type="number"
                      step="0.01"
                      min="0.05"
                      max="2.00"
                      required
                      value={form.height}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, height: e.target.value }))
                      }
                      className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-semibold focus:border-[#1a5eb8] focus:outline-none"
                    />
                  </div>
                </div>

                <div
                  className={`mt-1.5 flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[11px] font-semibold ${
                    liveDimValidation.fits
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-rose-400 bg-rose-50 text-rose-800'
                  }`}
                >
                  {liveDimValidation.fits ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>OK — Fits pallet envelope</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{liveDimValidation.message}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Quantity & Cycle */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="qty-input"
                    className="mb-1 block font-bold text-[#153e75]"
                  >
                    Quantity *
                  </label>
                  <input
                    id="qty-input"
                    type="number"
                    min={1}
                    max={9999}
                    required
                    value={form.quantity}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, quantity: e.target.value }))
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1.5 font-mono font-bold focus:border-[#1a5eb8] focus:outline-none"
                  />
                </div>
                <div>
                  <div className="mb-1 font-bold text-[#153e75]">Cycle</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, cycle: 'current' }))
                      }
                      className={
                        form.cycle === 'current' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      Current
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, cycle: 'next' }))
                      }
                      className={
                        form.cycle === 'next' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>

              {/* Collapsible Optional 3D Appearance Override */}
              <div className="rounded-[2px] border border-[#b8cce4]">
                <button
                  type="button"
                  onClick={() => setAppearanceSectionOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between bg-[#e9f1fa] px-2.5 py-1.5 text-left font-bold text-[#153e75] hover:bg-[#dce9f9]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-amber-700" />
                    <span>3D Appearance &amp; Photo (Optional)</span>
                  </span>
                  {appearanceSectionOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>

                {appearanceSectionOpen && (
                  <div className="space-y-2.5 bg-white p-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="modal-color-input"
                          className="mb-0.5 block text-[11px] font-semibold text-slate-600"
                        >
                          Primary Color
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="modal-color-input"
                            type="color"
                            value={resolvedModalAppearance.primaryColor}
                            onChange={(e) =>
                              setAppearanceDraft((prev) => ({
                                ...prev,
                                touched: true,
                                primaryColor: e.target.value,
                              }))
                            }
                            className="h-7 w-9 cursor-pointer rounded-[2px] border border-[#9ab6d8]"
                          />
                          <span className="font-mono text-[11px] uppercase">
                            {resolvedModalAppearance.primaryColor}
                          </span>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="modal-shape-select"
                          className="mb-0.5 block text-[11px] font-semibold text-slate-600"
                        >
                          Shape Style
                        </label>
                        <select
                          id="modal-shape-select"
                          value={resolvedModalAppearance.shapeStyle}
                          onChange={(e) =>
                            setAppearanceDraft((prev) => ({
                              ...prev,
                              touched: true,
                              shapeStyle: e.target.value as BoxShapeStyle,
                            }))
                          }
                          className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 text-xs"
                        >
                          {BOX_SHAPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.labelTh}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['front', 'side'] as const).map((slot) => {
                        const imgUrl =
                          slot === 'front'
                            ? resolvedModalAppearance.frontImageUrl
                            : resolvedModalAppearance.sideImageUrl;
                        const resolved = resolveAssetUrl(imgUrl);
                        return (
                          <div
                            key={slot}
                            className="flex items-center gap-2 rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2"
                          >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-[#b8cce4] bg-white">
                              {resolved ? (
                                <img
                                  src={resolved}
                                  alt={slot}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="h-4 w-4 text-slate-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="text-[11px] font-bold text-[#153e75]">
                                {slot === 'front' ? 'Front / Label' : 'Side / Body'}
                              </div>
                              <div className="flex gap-1">
                                <label className="erp-btn cursor-pointer px-1.5 py-0.5 text-[10.5px]">
                                  <Upload className="h-3 w-3" />
                                  <span>
                                    {modalUploading === slot ? '...' : 'Upload'}
                                  </span>
                                  <input
                                    type="file"
                                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                                    onChange={(e) => {
                                      void handleModalImageUpload(
                                        slot,
                                        e.target.files?.[0]
                                      );
                                      e.target.value = '';
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                {imgUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAppearanceDraft((prev) =>
                                        slot === 'front'
                                          ? {
                                              ...prev,
                                              touched: true,
                                              frontImageUrl: undefined,
                                              clearFront: true,
                                            }
                                          : {
                                              ...prev,
                                              touched: true,
                                              sideImageUrl: undefined,
                                              clearSide: true,
                                            }
                                      )
                                    }
                                    className="erp-btn px-1.5 py-0.5 text-[10.5px] text-rose-700"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {modalUploadError && (
                      <div className="erp-info-box text-[11px]">
                        {modalUploadError}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {formError && (
                <div className="rounded-[2px] border border-rose-400 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-800">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-1.5 border-t border-[#b8cce4] pt-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="erp-btn"
                >
                  Cancel
                </button>
                <button type="submit" className="erp-btn-primary">
                  {form.id ? 'Save' : 'Add SKU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
