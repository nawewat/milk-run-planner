import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BOX_SHAPE_OPTIONS,
  BOX_SURFACE_OPTIONS,
  compressImageFileToDataUrl,
  hasCustomAppearance,
  resolveAssetUrl,
  resolveBoxAppearance,
  type BoxAppearanceConfig,
  type BoxAppearanceStore,
} from '../../types/appearance';
import {
  BOX_CATEGORIES,
  BOX_CATEGORY_META,
  isStackableBase,
  type BoxCategory,
  type BoxItem,
} from '../../types/milkrun';
import { Box3DPreview } from '../visualizer';

export interface BoxAppearanceManagerProps {
  items: BoxItem[];
  appearanceStore: BoxAppearanceStore;
  initialMode?: 'category' | 'sku';
  initialCategory?: BoxCategory;
  initialSku?: string | null;
  storageError?: string | null;
  onUpdateCategoryAppearance: (
    category: BoxCategory,
    patch: Partial<BoxAppearanceConfig> | null
  ) => void;
  onUpdateSkuAppearance: (
    sku: string,
    patch: Partial<BoxAppearanceConfig> | null
  ) => void;
  onResetAllAppearances: () => void;
}

interface UniqueSkuEntry {
  sku: string;
  name: string;
  category: BoxCategory;
  width: number;
  length: number;
  height: number;
}

const INDUSTRIAL_SWATCHES = [
  '#1f2937',
  '#0f172a',
  '#c68b59',
  '#2563eb',
  '#16a34a',
  '#ea580c',
  '#dc2626',
  '#9333ea',
  '#0891b2',
  '#ca8a04',
  '#475569',
  '#f8fafc',
];

const ACCENT_SWATCHES = [
  '#f59e0b',
  '#7c4a21',
  '#93c5fd',
  '#86efac',
  '#fdba74',
  '#d8b4fe',
  '#fde047',
  '#f87171',
  '#38bdf8',
  '#ffffff',
];

interface TextureUploadSlotProps {
  title: string;
  subtitle: string;
  imageUrl?: string;
  placeholderPath: string;
  onFileSelected: (file: File) => void;
  onPathApplied: (path: string) => void;
  onClear: () => void;
  isBusy: boolean;
}

const TextureUploadSlot: React.FC<TextureUploadSlotProps> = ({
  title,
  subtitle,
  imageUrl,
  placeholderPath,
  onFileSelected,
  onPathApplied,
  onClear,
  isBusy,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pathDraft, setPathDraft] = useState(
    imageUrl && !imageUrl.startsWith('data:') ? imageUrl : ''
  );

  useEffect(() => {
    setPathDraft(imageUrl && !imageUrl.startsWith('data:') ? imageUrl : '');
  }, [imageUrl]);

  const resolvedPreview = resolveAssetUrl(imageUrl);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-slate-900">{title}</div>
          <div className="text-[11px] text-slate-500">{subtitle}</div>
        </div>
        {resolvedPreview && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-50"
          >
            <Trash2 className="h-3 w-3" />
            <span>ลบรูป</span>
          </button>
        )}
      </div>

      {/* Dropzone + Thumbnail */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-2.5 flex items-center gap-3 rounded-xl border-2 border-dashed p-3 transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/80'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          {resolvedPreview ? (
            <img
              src={resolvedPreview}
              alt={title}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon className="h-6 w-6 text-slate-400" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{isBusy ? 'กำลังบีบอัดภาพ...' : 'อัปโหลดรูปภาพ'}</span>
            </button>
            <span className="text-[11px] text-slate-500">
              หรือลากไฟล์มาวาง (.png, .jpg, .webp)
            </span>
          </div>
          <p className="mt-1 truncate font-mono text-[10px] text-slate-400">
            {resolvedPreview
              ? imageUrl?.startsWith('data:')
                ? 'ใช้รูปอัปโหลดในเบราว์เซอร์ (ย่อขนาดอัตโนมัติ ≤ 512px)'
                : `Asset path: ${imageUrl}`
              : 'ยังไม่ได้ตั้งค่ารูปภาพ (ใช้ลวดลาย Procedural 3D อัตโนมัติ)'}
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={handleFileInputChange}
          className="hidden"
          aria-label={title}
        />
      </div>

      {/* Static public/assets/boxes path option */}
      <div className="mt-2.5 flex items-center gap-1.5">
        <div className="relative flex-1">
          <FolderOpen className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={pathDraft}
            onChange={(e) => setPathDraft(e.target.value)}
            placeholder={`หรือใส่ path ใน public/ เช่น ${placeholderPath}`}
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 font-mono text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => onPathApplied(pathDraft.trim())}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-100"
        >
          ใช้ Path
        </button>
      </div>
    </div>
  );
};

export const BoxAppearanceManager: React.FC<BoxAppearanceManagerProps> = ({
  items,
  appearanceStore,
  initialMode = 'category',
  initialCategory = 'BLACK',
  initialSku = null,
  storageError = null,
  onUpdateCategoryAppearance,
  onUpdateSkuAppearance,
  onResetAllAppearances,
}) => {
  const [mode, setMode] = useState<'category' | 'sku'>(initialMode);
  const [selectedCategory, setSelectedCategory] =
    useState<BoxCategory>(initialCategory);
  const [selectedSku, setSelectedSku] = useState<string | null>(initialSku);
  const [skuSearch, setSkuSearch] = useState('');
  const [uploadingSlot, setUploadingSlot] = useState<'front' | 'side' | null>(
    null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Deduplicated list of SKUs from items
  const uniqueSkus = useMemo<UniqueSkuEntry[]>(() => {
    const map = new Map<string, UniqueSkuEntry>();
    for (const item of items) {
      const key = item.sku.trim();
      if (!key || map.has(key)) continue;
      map.set(key, {
        sku: key,
        name: item.name,
        category: item.category,
        width: item.width,
        length: item.length,
        height: item.height,
      });
    }
    return Array.from(map.values());
  }, [items]);

  // Sync external focus requests (e.g., clicking "รูป/3D" on an SKU row in MasterDataManager)
  useEffect(() => {
    if (initialMode === 'sku' && initialSku) {
      setMode('sku');
      setSelectedSku(initialSku);
    } else if (initialMode === 'category') {
      setMode('category');
      setSelectedCategory(initialCategory);
    }
  }, [initialMode, initialCategory, initialSku]);

  // Ensure selectedSku remains valid when switching to SKU mode
  useEffect(() => {
    if (mode === 'sku' && uniqueSkus.length > 0) {
      const exists = uniqueSkus.some((entry) => entry.sku === selectedSku);
      if (!exists) {
        setSelectedSku(uniqueSkus[0].sku);
      }
    }
  }, [mode, uniqueSkus, selectedSku]);

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return uniqueSkus;
    return uniqueSkus.filter((entry) =>
      `${entry.sku} ${entry.name} ${entry.category}`.toLowerCase().includes(q)
    );
  }, [uniqueSkus, skuSearch]);

  const activeSkuEntry = useMemo(
    () =>
      mode === 'sku'
        ? uniqueSkus.find((e) => e.sku === selectedSku) ?? uniqueSkus[0] ?? null
        : null,
    [mode, uniqueSkus, selectedSku]
  );

  const activeCategory: BoxCategory =
    mode === 'sku' && activeSkuEntry
      ? activeSkuEntry.category
      : selectedCategory;

  const activeSkuCode =
    mode === 'sku' && activeSkuEntry ? activeSkuEntry.sku : '';

  const effectiveAppearance: BoxAppearanceConfig = useMemo(
    () => resolveBoxAppearance(activeCategory, activeSkuCode, appearanceStore),
    [activeCategory, activeSkuCode, appearanceStore]
  );

  const hasSkuOverride = Boolean(
    activeSkuCode &&
      appearanceStore.skuOverrides[activeSkuCode] &&
      Object.keys(appearanceStore.skuOverrides[activeSkuCode]).some(
        (k) => k !== 'updatedAt'
      )
  );
  const hasCategoryOverride = Boolean(
    appearanceStore.categoryOverrides[activeCategory] &&
      Object.keys(appearanceStore.categoryOverrides[activeCategory] ?? {}).some(
        (k) => k !== 'updatedAt'
      )
  );

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const applyPatch = (patch: Partial<BoxAppearanceConfig>) => {
    setUploadError(null);
    if (mode === 'sku' && activeSkuEntry) {
      onUpdateSkuAppearance(activeSkuEntry.sku, patch);
    } else {
      onUpdateCategoryAppearance(selectedCategory, patch);
    }
  };

  const handleImageUpload = async (slot: 'front' | 'side', file: File) => {
    setUploadError(null);
    setUploadingSlot(slot);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 512, 0.82);
      applyPatch(
        slot === 'front' ? { frontImageUrl: dataUrl } : { sideImageUrl: dataUrl }
      );
      showToast(
        slot === 'front'
          ? 'อัปโหลดรูปด้านหน้า / ป้ายฉลากเรียบร้อยแล้ว'
          : 'อัปโหลดรูปด้านข้าง / พื้นผิวเรียบร้อยแล้ว'
      );
    } catch (err: unknown) {
      setUploadError(
        err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดไฟล์ภาพได้'
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleResetTarget = () => {
    setUploadError(null);
    if (mode === 'sku' && activeSkuEntry) {
      onUpdateSkuAppearance(activeSkuEntry.sku, null);
      showToast(`คืนค่า SKU ${activeSkuEntry.sku} ตามประเภทกล่อง ${activeCategory}`);
    } else {
      onUpdateCategoryAppearance(selectedCategory, null);
      showToast(`คืนค่ามาตรฐานประเภทกล่อง ${selectedCategory} แล้ว`);
    }
  };

  const previewDims = useMemo(() => {
    if (mode === 'sku' && activeSkuEntry) {
      return {
        width: activeSkuEntry.width,
        length: activeSkuEntry.length,
        height: activeSkuEntry.height,
      };
    }
    const sampleItem = items.find((i) => i.category === activeCategory);
    if (sampleItem) {
      return {
        width: sampleItem.width,
        length: sampleItem.length,
        height: sampleItem.height,
      };
    }
    return { width: 0.55, length: 0.40, height: 0.28 };
  }, [mode, activeSkuEntry, items, activeCategory]);

  const activeMeta = BOX_CATEGORY_META[activeCategory];

  return (
    <section
      aria-label="แต่งรูปและลักษณะกล่อง 3D"
      className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs"
    >
      {/* Studio Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-5 py-4 text-white sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-inner ring-1 ring-white/20">
            <Palette className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-white">
              แต่งรูป &amp; ลักษณะกล่อง 3D (Box Appearance &amp; Texture Studio)
            </h2>
            <p className="text-xs text-slate-300">
              ปรับแต่งสี รูปทรง ลวดลายพื้นผิว และอัปโหลดรูปภาพจริงของกล่อง (Front/Label &amp; Side) — อัปเดตผล 3D บนรถและพาเลททันทีแบบเรียลไทม์
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetTarget}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>
              {mode === 'sku'
                ? 'คืนค่าตามประเภทกล่อง (Reset SKU)'
                : 'คืนค่ามาตรฐานประเภทนี้ (Reset Preset)'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetAllAppearances();
              showToast('ล้างการตั้งค่ารูปและลักษณะกล่องทั้งหมดกลับเป็นค่าเริ่มต้นแล้ว');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>ล้างทั้งหมด (Reset All)</span>
          </button>
        </div>
      </div>

      {/* Storage Quota / Upload Warnings & Toast */}
      {(storageError || uploadError || statusMessage) && (
        <div className="space-y-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs">
          {storageError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{storageError}</span>
            </div>
          )}
          {uploadError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-semibold text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{uploadError}</span>
            </div>
          )}
          {statusMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>
      )}

      {/* Mode Switcher Tabs: Container Types vs Per-SKU */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-xs">
            <button
              type="button"
              onClick={() => setMode('category')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-bold transition-colors ${
                mode === 'category'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>ระดับประเภทกล่อง (Container Types)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('sku')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-bold transition-colors ${
                mode === 'sku'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>ระดับราย SKU (Per-SKU Custom: {uniqueSkus.length})</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-500">
            ลำดับความสำคัญ:{' '}
            <strong className="text-blue-700">ราย SKU</strong> →{' '}
            <strong className="text-slate-800">ประเภทกล่อง</strong> →{' '}
            <strong className="text-slate-600">ค่ามาตรฐาน (Preset)</strong>
          </div>
        </div>

        {/* Selector Cards */}
        {mode === 'category' ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {BOX_CATEGORIES.map((cat) => {
              const meta = BOX_CATEGORY_META[cat];
              const resolved = resolveBoxAppearance(cat, '', appearanceStore);
              const isCustom = hasCustomAppearance(cat, undefined, appearanceStore);
              const isSelected = selectedCategory === cat;
              const isBase = isStackableBase(cat);
              const thumb = resolveAssetUrl(resolved.frontImageUrl);

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-white shadow-sm ring-2 ring-blue-500/25'
                      : 'border-slate-200 bg-white/80 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {cat}
                    </span>
                    <div className="flex items-center gap-1">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={cat}
                          className="h-4 w-4 rounded object-cover ring-1 ring-slate-300"
                        />
                      ) : (
                        <span
                          className="h-4 w-4 rounded-full border border-black/15"
                          style={{ backgroundColor: resolved.primaryColor }}
                        />
                      )}
                      {isCustom && (
                        <span
                          title="มีการปรับแต่งแล้ว"
                          className="h-2 w-2 rounded-full bg-blue-600"
                        />
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5 line-clamp-1 text-[11px] font-bold text-slate-900">
                    {cat === 'BLACK' ? 'กล่องดำ (TP-Box)' : meta.shortLabel}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {isBase ? 'ฐานรับน้ำหนัก (ซ้อนได้)' : 'ชั้นบนสุด (ห้ามซ้อน)'}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="ค้นหา SKU เพื่อแต่งรูปเฉพาะรายการ..."
                className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {filteredSkus.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
                ไม่พบ SKU ในรายการสินค้า
              </div>
            ) : (
              <div className="grid max-h-40 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-4">
                {filteredSkus.map((entry) => {
                  const resolved = resolveBoxAppearance(
                    entry.category,
                    entry.sku,
                    appearanceStore
                  );
                  const hasOwn = Boolean(
                    appearanceStore.skuOverrides[entry.sku] &&
                      Object.keys(
                        appearanceStore.skuOverrides[entry.sku]
                      ).some((k) => k !== 'updatedAt')
                  );
                  const isSelected = activeSkuEntry?.sku === entry.sku;
                  const thumb = resolveAssetUrl(resolved.frontImageUrl);

                  return (
                    <button
                      key={entry.sku}
                      type="button"
                      onClick={() => setSelectedSku(entry.sku)}
                      className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-500/25'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/15"
                        style={{ backgroundColor: resolved.primaryColor }}
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={entry.sku}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Box className="h-4 w-4 text-white/80" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-xs font-bold text-slate-900">
                            {entry.sku}
                          </span>
                          <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-600">
                            {entry.category}
                          </span>
                          {hasOwn && (
                            <span className="rounded bg-blue-100 px-1 py-0.5 text-[9px] font-bold text-blue-700">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {entry.name}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Two-Column Studio Workspace */}
      <div className="grid grid-cols-1 gap-5 p-5 xl:grid-cols-12">
        {/* Left/Center Controls */}
        <div className="space-y-5 xl:col-span-7">
          {/* Active Target Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${activeMeta.badgeClass}`}
              >
                {activeCategory}
              </span>
              <span className="font-bold text-slate-900">
                {mode === 'sku' && activeSkuEntry
                  ? `กำลังแก้ไขราย SKU: ${activeSkuEntry.sku} — ${activeSkuEntry.name}`
                  : `กำลังแก้ไขประเภทกล่อง: ${activeMeta.nameTh}`}
              </span>
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
              {mode === 'sku'
                ? hasSkuOverride
                  ? 'ใช้ค่าเฉพาะ SKU (SKU Override)'
                  : hasCategoryOverride
                    ? 'สืบทอดจากประเภทกล่อง (Category)'
                    : 'ใช้ค่ามาตรฐาน (Preset)'
                : hasCategoryOverride
                  ? 'กำหนดเองระดับประเภท (Custom)'
                  : 'ค่ามาตรฐาน (Default Preset)'}
            </span>
          </div>

          {/* 1. Photo Texture Uploads */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <ImageIcon className="h-4 w-4 text-blue-600" />
              <span>1. รูปภาพพื้นผิวจริง (Real Box Photo Textures)</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <TextureUploadSlot
                title="ด้านหน้ากล่อง / ป้ายฉลาก (Front / Label)"
                subtitle="แสดงบนด้านที่หันออกขอบ Pallet เสมอ (labelEdge)"
                imageUrl={effectiveAppearance.frontImageUrl}
                placeholderPath={`assets/boxes/${activeCategory}-front.png`}
                isBusy={uploadingSlot === 'front'}
                onFileSelected={(file) => void handleImageUpload('front', file)}
                onPathApplied={(path) => applyPatch({ frontImageUrl: path })}
                onClear={() => applyPatch({ frontImageUrl: '' })}
              />

              <TextureUploadSlot
                title="ด้านข้าง / พื้นผิวกล่อง (Side / Body)"
                subtitle="แสดงบนด้านข้างและตัวกล่อง 3 มิติ"
                imageUrl={effectiveAppearance.sideImageUrl}
                placeholderPath={`assets/boxes/${activeCategory}-side.png`}
                isBusy={uploadingSlot === 'side'}
                onFileSelected={(file) => void handleImageUpload('side', file)}
                onPathApplied={(path) => applyPatch({ sideImageUrl: path })}
                onClear={() => applyPatch({ sideImageUrl: '' })}
              />
            </div>
          </div>

          {/* 2. Shape Style */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <Box className="h-4 w-4 text-indigo-600" />
              <span>2. รูปทรงกล่อง (Box Shape Style)</span>
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {BOX_SHAPE_OPTIONS.map((opt) => {
                const selected = effectiveAppearance.shapeStyle === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => applyPatch({ shapeStyle: opt.value })}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900">
                        {opt.labelTh}
                      </span>
                      {selected && (
                        <Check className="h-4 w-4 shrink-0 text-blue-600" />
                      )}
                    </div>
                    <span className="mt-1 text-[11px] leading-snug text-slate-500">
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Surface Pattern */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <Sparkles className="h-4 w-4 text-amber-600" />
              <span>3. ลวดลายพื้นผิว (Surface Pattern)</span>
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {BOX_SURFACE_OPTIONS.map((opt) => {
                const selected = effectiveAppearance.surfacePattern === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => applyPatch({ surfacePattern: opt.value })}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-900">
                        {opt.labelTh}
                      </span>
                      {selected && (
                        <Check className="h-4 w-4 shrink-0 text-blue-600" />
                      )}
                    </div>
                    <span className="mt-1 text-[11px] leading-snug text-slate-500">
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Colors & Label Band */}
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <Palette className="h-4 w-4 text-emerald-600" />
              <span>4. สีหลัก สีแถบคาด และป้ายฉลาก (Colors &amp; Label Band)</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* Primary Color */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="primary-color-picker"
                    className="text-xs font-bold text-slate-800"
                  >
                    สีตัวกล่องหลัก (Primary Color)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="primary-color-picker"
                      type="color"
                      value={effectiveAppearance.primaryColor}
                      onChange={(e) =>
                        applyPatch({ primaryColor: e.target.value })
                      }
                      className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                    <span className="font-mono text-[11px] font-semibold uppercase text-slate-600">
                      {effectiveAppearance.primaryColor}
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {INDUSTRIAL_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => applyPatch({ primaryColor: hex })}
                      title={hex}
                      className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
                        effectiveAppearance.primaryColor.toLowerCase() ===
                        hex.toLowerCase()
                          ? 'border-blue-600 ring-2 ring-blue-500/40'
                          : 'border-black/15'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`เลือกสีหลัก ${hex}`}
                    />
                  ))}
                </div>
              </div>

              {/* Accent Color */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="accent-color-picker"
                    className="text-xs font-bold text-slate-800"
                  >
                    สีแถบป้าย / ขอบคาด (Accent Color)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="accent-color-picker"
                      type="color"
                      value={effectiveAppearance.accentColor}
                      onChange={(e) =>
                        applyPatch({ accentColor: e.target.value })
                      }
                      className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                    <span className="font-mono text-[11px] font-semibold uppercase text-slate-600">
                      {effectiveAppearance.accentColor}
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => applyPatch({ accentColor: hex })}
                      title={hex}
                      className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
                        effectiveAppearance.accentColor.toLowerCase() ===
                        hex.toLowerCase()
                          ? 'border-blue-600 ring-2 ring-blue-500/40'
                          : 'border-black/15'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`เลือกสีแถบ ${hex}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Label Band Toggle */}
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs transition-colors hover:bg-slate-50">
              <div>
                <div className="font-bold text-slate-800">
                  แสดงแถบ Label &amp; บาร์โค้ดมาตรฐานบนด้านหน้ากล่อง (Show Label Band)
                </div>
                <div className="text-[11px] text-slate-500">
                  เมื่อไม่ได้อัปโหลดรูปด้านหน้า จะสร้างสติกเกอร์รหัส SKU และแถบสีด้านหน้าอัตโนมัติ
                </div>
              </div>
              <input
                type="checkbox"
                checked={effectiveAppearance.showLabelBand}
                onChange={(e) =>
                  applyPatch({ showLabelBand: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
            </label>
          </div>
        </div>

        {/* Right Column: Live 3D Turntable Preview */}
        <div className="xl:col-span-5">
          <div className="sticky top-20 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  ตัวอย่างกล่อง 3 มิติแบบเรียลไทม์ (Live 3D Preview)
                </h3>
                <p className="text-[11px] text-slate-500">
                  คลิกลากเพื่อหมุนดูรอบกล่อง 360° และเลื่อนลูกกลิ้งเพื่อซูม
                </p>
              </div>
              <span className="rounded-lg bg-slate-900 px-2 py-1 font-mono text-[11px] font-bold text-white">
                {previewDims.width.toFixed(2)}×{previewDims.length.toFixed(2)}×
                {previewDims.height.toFixed(2)}m
              </span>
            </div>

            <Box3DPreview
              appearance={effectiveAppearance}
              category={activeCategory}
              sku={activeSkuCode || `${activeCategory}-SAMPLE`}
              width={previewDims.width}
              length={previewDims.length}
              height={previewDims.height}
              heightClassName="h-[340px]"
            />

            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-blue-900">
              <div className="font-bold">
                ทิศทางบาร์โค้ดและป้ายฉลาก (Outward Label Rule)
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-blue-800">
                ด้านหน้า (<strong>Front / Label</strong>) จะหันออกขอบ Pallet เสมอในการจัดเรียง 3D เพื่อให้พนักงานคลังสินค้าสแกนบาร์โค้ดจากภายนอกได้ทุกกล่อง
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <div className="text-slate-400">พื้นผิวด้านหน้า (Front)</div>
                <div className="mt-0.5 font-bold text-slate-800">
                  {effectiveAppearance.frontImageUrl
                    ? 'รูปภาพจริง (Custom Photo)'
                    : 'Procedural Label Sticker'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <div className="text-slate-400">พื้นผิวด้านข้าง (Side)</div>
                <div className="mt-0.5 font-bold text-slate-800">
                  {effectiveAppearance.sideImageUrl
                    ? 'รูปภาพจริง (Custom Photo)'
                    : effectiveAppearance.surfacePattern}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
