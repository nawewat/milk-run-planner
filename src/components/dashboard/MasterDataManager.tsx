import React, { useMemo, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Search,
  AlertTriangle,
  CheckCircle2,
  X,
  Minus,
  Layers,
  ShieldAlert,
  ArrowLeftRight,
  Package,
  Palette,
  Upload,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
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
}

type CycleFilter = 'all' | DeliveryCycle;

interface DimensionValidation {
  fits: boolean;
  footprintFits: boolean;
  heightFits: boolean;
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
      footprintFits: false,
      heightFits: false,
      message: 'ขนาดกว้าง ยาว และสูง ต้องมากกว่า 0 เมตร',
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
      footprintFits: false,
      heightFits: false,
      message: `ขนาดฐาน (${width.toFixed(2)}×${length.toFixed(2)}m) และความสูง (${height.toFixed(2)}m) เกินขอบเขตพาเลทสูงสุด ${PALLET_WIDTH.toFixed(2)}×${PALLET_LENGTH.toFixed(2)}×${PALLET_NET_HEIGHT.toFixed(2)}m`,
    };
  }

  if (!footprintFits) {
    return {
      fits: false,
      footprintFits: false,
      heightFits: true,
      message: `ฐานกล่อง ${width.toFixed(2)}×${length.toFixed(2)}m ไม่สามารถวางบนพาเลท ${PALLET_WIDTH.toFixed(2)}×${PALLET_LENGTH.toFixed(2)}m ได้ (แม้หมุน 90°)`,
    };
  }

  if (!heightFits) {
    return {
      fits: false,
      footprintFits: true,
      heightFits: false,
      message: `ความสูง ${height.toFixed(2)}m เกินเพดานจัดเรียงสุทธิ ${PALLET_NET_HEIGHT.toFixed(2)}m (ห้ามหมุนแกน H)`,
    };
  }

  return { fits: true, footprintFits: true, heightFits: true, message: null };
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

const QUICK_DIM_PRESETS = [
  { label: '0.55×0.40×0.25m (6/ชั้น)', w: '0.55', l: '0.40', h: '0.25' },
  { label: '0.55×0.60×0.35m (4/ชั้น)', w: '0.55', l: '0.60', h: '0.35' },
  { label: '0.50×0.40×0.28m (6/ชั้น)', w: '0.50', l: '0.40', h: '0.28' },
  { label: '0.55×0.40×0.32m (CB1)', w: '0.55', l: '0.40', h: '0.32' },
];

export const MasterDataManager: React.FC<MasterDataManagerProps> = ({
  items,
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
}) => {
  const [cycleFilter, setCycleFilter] = useState<CycleFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BoxCategory>('ALL');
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
        const hay = `${item.sku} ${item.name} ${item.category}`.toLowerCase();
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
      setFormError('ขนาด กว้าง × ยาว × สูง ต้องเป็นตัวเลขมากกว่า 0 เมตร');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 1) {
      setFormError('จำนวนกล่องต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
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
    <section
      aria-label="จัดการข้อมูลสินค้าและกล่อง Master Data"
      className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              จัดการข้อมูลสินค้าและกล่อง (Master Data Manager)
            </h2>
            <p className="text-xs text-slate-500">
              เพิ่ม แก้ไข หรือปรับจำนวนกล่องแบบเรียลไทม์ — รอบปัจจุบัน{' '}
              <strong className="font-mono text-slate-800">{currentCount}</strong> SKUs (
              <strong className="font-mono text-slate-800">{currentBoxes}</strong> กล่อง) • รอบถัดไป{' '}
              <strong className="font-mono text-teal-700">{nextCount}</strong> SKUs (
              <strong className="font-mono text-teal-700">{nextBoxes}</strong> กล่อง)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="no-print inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 active:scale-[0.99]"
        >
          <Plus className="h-4 w-4" />
          <span>เพิ่มรายการสินค้า (Add SKU)</span>
        </button>
      </div>

      {/* Unplaced Items & Engine Warnings */}
      {(unplacedItems.length > 0 || warnings.length > 0) && (
        <div className="border-b border-rose-200 bg-rose-50/80 px-4 py-3 sm:px-5">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-1.5 text-xs">
              {unplacedItems.length > 0 && (
                <div>
                  <div className="font-bold text-rose-900">
                    พบสินค้าที่ไม่สามารถจัดวางบนพาเลทได้ ({unplacedItems.length} รายการ):
                  </div>
                  <ul className="mt-1 space-y-1 text-rose-800">
                    {unplacedItems.map((u, idx) => (
                      <li
                        key={`${u.item.id}-${idx}`}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <span className="rounded bg-rose-200/80 px-1.5 py-0.5 font-mono font-bold text-rose-950">
                          {u.item.sku}
                        </span>
                        <span className="font-semibold">
                          ({u.unplacedQty} กล่อง — {u.item.width.toFixed(2)}×
                          {u.item.length.toFixed(2)}×{u.item.height.toFixed(2)}m):
                        </span>
                        <span>{u.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="pt-0.5 text-amber-900">
                  <div className="font-semibold">คำเตือนเพิ่มเติม (Warnings):</div>
                  <ul className="mt-0.5 list-disc pl-4">
                    {warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="no-print flex flex-col gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Cycle Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCycleFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              cycleFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            ทั้งหมด ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setCycleFilter('current')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              cycleFilter === 'current'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            รอบปัจจุบัน / Current ({currentCount})
          </button>
          <button
            type="button"
            onClick={() => setCycleFilter('next')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              cycleFilter === 'next'
                ? 'bg-teal-600 text-white'
                : 'bg-teal-50 text-teal-700 hover:bg-teal-100'
            }`}
          >
            รอบถัดไป / Next Cycle ({nextCount})
          </button>
        </div>

        {/* Category Filter + Search */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                categoryFilter === 'ALL'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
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
                  className={`rounded-md border px-2 py-1 text-[11px] font-bold transition-all ${
                    active
                      ? `${meta.badgeClass} ring-2 ring-blue-400 ring-offset-1`
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[190px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหา SKU หรือชื่อสินค้า..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-2.5">SKU / ชื่อสินค้า</th>
              <th className="px-4 py-2.5">ประเภทกล่อง &amp; กฎการซ้อน</th>
              <th className="px-4 py-2.5">ขนาด W × L × H (ม.)</th>
              <th className="px-4 py-2.5">รอบจัดส่ง (Cycle)</th>
              <th className="px-4 py-2.5 text-center">จำนวน (Qty)</th>
              <th className="no-print px-4 py-2.5 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {filteredItems.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-10 text-center text-sm text-slate-400"
                >
                  ไม่พบรายการสินค้าที่ตรงกับตัวกรอง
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
                const hasCustomPhoto = Boolean(
                  resolvedApp.frontImageUrl || resolvedApp.sideImageUrl
                );

                return (
                  <tr
                    key={item.id}
                    className={`transition-colors hover:bg-slate-50/90 ${
                      !dimCheck.fits || isUnplaced ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    {/* SKU, Visual Swatch/Thumbnail & Name */}
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenAppearanceForSku(item.sku)}
                          title="คลิกเพื่อแต่งรูปและลักษณะกล่อง 3D ของ SKU นี้"
                          className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/15 shadow-xs transition-transform hover:scale-105"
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
                              className="h-1.5 w-6 rounded-full"
                              style={{ backgroundColor: resolvedApp.accentColor }}
                            />
                          )}
                          {hasCustomPhoto && (
                            <span className="absolute right-0 bottom-0 rounded-tl bg-slate-900/80 p-0.5 text-amber-300">
                              <ImageIcon className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {item.sku}
                            </span>
                            {(!dimCheck.fits || isUnplaced) && (
                              <span
                                title={
                                  dimCheck.message ??
                                  'ไม่สามารถจัดวางบนพาเลทได้'
                                }
                                className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                เกินขนาดพาเลท
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-600">
                            {item.name}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Category & Stacking Rule */}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.code}
                        </span>
                        <span className="text-[11px] font-medium text-slate-700">
                          {meta.shortLabel}
                        </span>
                      </div>
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            isBase
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                          }`}
                        >
                          <Layers className="h-3 w-3" />
                          {meta.stackingRuleTh}
                        </span>
                      </div>
                    </td>

                    {/* Dimensions */}
                    <td className="px-4 py-3">
                      <div
                        className={`font-mono text-xs font-semibold ${
                          dimCheck.fits ? 'text-slate-900' : 'text-rose-700'
                        }`}
                      >
                        {item.width.toFixed(2)} × {item.length.toFixed(2)} ×{' '}
                        {item.height.toFixed(2)} m
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        ปริมาตร {(item.width * item.length * item.height).toFixed(3)} m³/กล่อง
                      </div>
                    </td>

                    {/* Cycle */}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onToggleCycle(item.id)}
                        title="คลิกเพื่อสลับระหว่าง รอบปัจจุบัน / รอบถัดไป"
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          item.cycle === 'current'
                            ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                            : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100'
                        }`}
                      >
                        <span>
                          {item.cycle === 'current'
                            ? 'รอบปัจจุบัน (Current)'
                            : 'รอบถัดไป (Next)'}
                        </span>
                        <ArrowLeftRight className="no-print h-3 w-3 opacity-60" />
                      </button>
                    </td>

                    {/* Inline Quantity Controls */}
                    <td className="px-4 py-3">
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
                          className="no-print flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40"
                          aria-label={`ลดจำนวน ${item.sku}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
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
                          aria-label={`จำนวนกล่อง ${item.sku}`}
                          className="h-7 w-16 rounded-lg border border-slate-200 bg-slate-50 text-center font-mono text-xs font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onQuickQuantityChange(item.id, item.quantity + 1)
                          }
                          className="no-print flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100"
                          aria-label={`เพิ่มจำนวน ${item.sku}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="no-print px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenAppearanceForSku(item.sku)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800 transition-colors hover:border-amber-300 hover:bg-amber-100"
                          title={`แต่งรูปและพื้นผิว 3D สำหรับ ${item.sku}`}
                        >
                          <Palette className="h-3 w-3" />
                          <span>รูป/3D</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          title={`แก้ไข ${item.sku}`}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteItem(item.id)}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          title={`ลบ ${item.sku}`}
                          aria-label={`ลบ ${item.sku}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sku-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3
                  id="sku-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  {form.id
                    ? 'แก้ไขรายการสินค้า (Edit SKU)'
                    : 'เพิ่มรายการสินค้าใหม่ (Add New SKU)'}
                </h3>
                <p className="text-xs text-slate-500">
                  กำหนดขนาดกล่อง ประเภทบรรจุภัณฑ์ รอบจัดส่ง และรูปพื้นผิว 3D
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              {/* SKU & Name */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="sku-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    รหัส SKU <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="sku-input"
                    type="text"
                    required
                    value={form.sku}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sku: e.target.value }))
                    }
                    placeholder="เช่น BLK-A105"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 uppercase focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="name-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    ชื่อสินค้า (Product Name){' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="name-input"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="เช่น ชุดอะไหล่ช่วงล่าง (กล่องดำ)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  />
                </div>
              </div>

              {/* Box Category Selector */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  ประเภทกล่องและกฎการซ้อนทับ (Box Category &amp; Stacking Rule)
                </span>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BOX_CATEGORIES.map((cat) => {
                    const meta = BOX_CATEGORY_META[cat];
                    const selected = form.category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, category: cat }))
                        }
                        className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all ${
                          selected
                            ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/25'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.code}
                          </span>
                          <span
                            className="h-3 w-3 rounded-full border border-black/15"
                            style={{ backgroundColor: meta.color }}
                          />
                        </div>
                        <span className="mt-1.5 text-[11px] font-bold text-slate-800">
                          {meta.shortLabel}
                        </span>
                        <span className="mt-0.5 text-[10px] leading-tight text-slate-500">
                          {meta.stackingRuleTh}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dimensions W x L x H */}
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    ขนาดกล่อง (เมตร) — ขอบเขตพาเลท {PALLET_WIDTH.toFixed(2)}×
                    {PALLET_LENGTH.toFixed(2)}×{PALLET_NET_HEIGHT.toFixed(2)} m
                  </span>
                </div>

                {/* Quick Size Chips */}
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {QUICK_DIM_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          width: preset.w,
                          length: preset.l,
                          height: preset.h,
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] font-medium text-slate-600 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="width-input"
                      className="mb-1 block text-[11px] font-semibold text-slate-600"
                    >
                      กว้าง W (ม.)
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
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="length-input"
                      className="mb-1 block text-[11px] font-semibold text-slate-600"
                    >
                      ยาว L (ม.)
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
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="height-input"
                      className="mb-1 block text-[11px] font-semibold text-slate-600"
                    >
                      สูง H (ม.) [ห้ามหมุน]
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
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Live Validation Indicator */}
                <div
                  className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    liveDimValidation.fits
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                      : 'border-rose-300 bg-rose-50 text-rose-800'
                  }`}
                >
                  {liveDimValidation.fits ? (
                    <>
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>
                        ขนาดกล่องผ่านเกณฑ์พาเลท ({PALLET_WIDTH.toFixed(2)}×
                        {PALLET_LENGTH.toFixed(2)}×{PALLET_NET_HEIGHT.toFixed(2)}m) พร้อมจัดเรียง
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>
                        <strong>คำเตือนขนาดเกินพาเลท:</strong>{' '}
                        {liveDimValidation.message} (หากบันทึกจะแสดงในรายการ Unplaced Items)
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Quantity & Cycle */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="qty-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    จำนวนกล่อง (Quantity){' '}
                    <span className="text-rose-500">*</span>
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
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-700">
                    รอบจัดส่ง (Delivery Cycle)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, cycle: 'current' }))
                      }
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        form.cycle === 'current'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      รอบปัจจุบัน
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, cycle: 'next' }))
                      }
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                        form.cycle === 'next'
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      รอบถัดไป (Next)
                    </button>
                  </div>
                </div>
              </div>

              {/* Optional Collapsible 3D Appearance & Photo Upload Section */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => setAppearanceSectionOpen((prev) => !prev)}
                  className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-bold text-slate-800 transition-colors hover:bg-slate-100/80"
                >
                  <span className="inline-flex items-center gap-2">
                    <Palette className="h-4 w-4 text-amber-600" />
                    <span>
                      รูปลักษณ์ &amp; อัปโหลดรูปกล่อง 3D (Optional)
                    </span>
                    {(resolvedModalAppearance.frontImageUrl ||
                      resolvedModalAppearance.sideImageUrl) && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        มีรูปภาพ
                      </span>
                    )}
                  </span>
                  {appearanceSectionOpen ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </button>

                {appearanceSectionOpen && (
                  <div className="space-y-3 border-t border-slate-200 bg-white p-3.5 text-xs">
                    {/* Color & Shape quick controls */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-color-input"
                          className="mb-1 block text-[11px] font-semibold text-slate-600"
                        >
                          สีกล่องหลัก (Primary Color)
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
                            className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                          />
                          <span className="font-mono text-[11px] uppercase text-slate-600">
                            {resolvedModalAppearance.primaryColor}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="modal-shape-select"
                          className="mb-1 block text-[11px] font-semibold text-slate-600"
                        >
                          รูปทรงกล่อง (Shape Style)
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
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                        >
                          {BOX_SHAPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.labelTh}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Front & Side Photo Uploaders */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {/* Front / Label Image */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[11px] font-bold text-slate-700">
                          รูปด้านหน้า / ป้ายฉลาก (Front)
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white">
                            {resolveAssetUrl(
                              resolvedModalAppearance.frontImageUrl
                            ) ? (
                              <img
                                src={resolveAssetUrl(
                                  resolvedModalAppearance.frontImageUrl
                                )}
                                alt="Front preview"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800">
                              <Upload className="h-3 w-3" />
                              <span>
                                {modalUploading === 'front'
                                  ? 'กำลังโหลด...'
                                  : 'อัปโหลด'}
                              </span>
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                                onChange={(e) => {
                                  void handleModalImageUpload(
                                    'front',
                                    e.target.files?.[0]
                                  );
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            {resolvedModalAppearance.frontImageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAppearanceDraft((prev) => ({
                                    ...prev,
                                    touched: true,
                                    frontImageUrl: undefined,
                                    clearFront: true,
                                  }))
                                }
                                className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                ลบ
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Side / Body Image */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="text-[11px] font-bold text-slate-700">
                          รูปด้านข้าง / พื้นผิว (Side)
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white">
                            {resolveAssetUrl(
                              resolvedModalAppearance.sideImageUrl
                            ) ? (
                              <img
                                src={resolveAssetUrl(
                                  resolvedModalAppearance.sideImageUrl
                                )}
                                alt="Side preview"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800">
                              <Upload className="h-3 w-3" />
                              <span>
                                {modalUploading === 'side'
                                  ? 'กำลังโหลด...'
                                  : 'อัปโหลด'}
                              </span>
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                                onChange={(e) => {
                                  void handleModalImageUpload(
                                    'side',
                                    e.target.files?.[0]
                                  );
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            {resolvedModalAppearance.sideImageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAppearanceDraft((prev) => ({
                                    ...prev,
                                    touched: true,
                                    sideImageUrl: undefined,
                                    clearSide: true,
                                  }))
                                }
                                className="rounded-md border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                ลบ
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {modalUploadError && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                        {modalUploadError}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {formError}
                </div>
              )}

              {/* Footer Buttons */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                >
                  ยกเลิก (Cancel)
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  {form.id ? 'บันทึกการแก้ไข (Save)' : 'เพิ่มสินค้า (Add SKU)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
