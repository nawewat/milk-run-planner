import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  Ruler,
  Search,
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

const STANDARD_DIMS_BY_CATEGORY: Record<
  BoxCategory,
  { width: number; length: number; height: number }
> = {
  BLACK: { width: 0.55, length: 0.40, height: 0.25 },
  CB1: { width: 0.55, length: 0.40, height: 0.32 },
  FB1: { width: 0.27, length: 0.35, height: 0.21 },
  FC1: { width: 0.54, length: 0.35, height: 0.21 },
  FV1: { width: 0.35, length: 0.27, height: 0.21 },
  FZ1: { width: 0.35, length: 0.54, height: 0.21 },
  SN1: { width: 0.35, length: 0.28, height: 0.09 },
};

const INDUSTRIAL_SWATCHES = [
  '#3f434a',
  '#1f2937',
  '#b98b4f',
  '#5b1a7a',
  '#c978cc',
  '#b842b4',
  '#e62e9c',
  '#eab308',
  '#2563eb',
  '#16a34a',
];

const ACCENT_SWATCHES = [
  '#f2d01e',
  '#f59e0b',
  '#1c1d20',
  '#7a562a',
  '#93c5fd',
  '#ffffff',
];

interface TextureUploadSlotProps {
  title: string;
  imageUrl?: string;
  placeholderPath: string;
  onFileSelected: (file: File) => void;
  onPathApplied: (path: string) => void;
  onClear: () => void;
  isBusy: boolean;
}

const TextureUploadSlot: React.FC<TextureUploadSlotProps> = ({
  title,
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
    if (file) onFileSelected(file);
  };

  return (
    <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#153e75]">{title}</span>
        {resolvedPreview && (
          <button
            type="button"
            onClick={onClear}
            className="erp-btn px-1.5 py-0.5 text-[11px] text-rose-700"
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`mt-2 flex items-center gap-2.5 rounded-[2px] border border-dashed p-2 ${
          isDragging
            ? 'border-[#1a5eb8] bg-[#e5effa]'
            : 'border-[#9ab6d8] bg-white'
        }`}
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-[#b8cce4] bg-slate-100">
          {resolvedPreview ? (
            <img
              src={resolvedPreview}
              alt={title}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon className="h-5 w-5 text-slate-400" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => inputRef.current?.click()}
            className="erp-btn-primary text-[11px]"
          >
            <Upload className="h-3 w-3" />
            <span>{isBusy ? 'Processing...' : 'Upload .png/.jpg/.webp'}</span>
          </button>
          <div className="truncate font-mono text-[10px] text-slate-500">
            {resolvedPreview
              ? imageUrl?.startsWith('data:')
                ? 'Browser photo (≤512px)'
                : imageUrl
              : 'Procedural 3D texture'}
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFileSelected(f);
            if (inputRef.current) inputRef.current.value = '';
          }}
          className="hidden"
          aria-label={title}
        />
      </div>

      <div className="mt-2 flex items-center gap-1">
        <div className="relative flex-1">
          <FolderOpen className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={pathDraft}
            onChange={(e) => setPathDraft(e.target.value)}
            placeholder={placeholderPath}
            className="w-full rounded-[2px] border border-[#9ab6d8] bg-white py-1 pr-2 pl-6 font-mono text-[11px] focus:border-[#1a5eb8] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => onPathApplied(pathDraft.trim())}
          className="erp-btn px-2 py-1 text-[11px]"
        >
          Apply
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

  // Live W x L x H dimension tester state
  const [testWidth, setTestWidth] = useState<string>('0.55');
  const [testLength, setTestLength] = useState<string>('0.40');
  const [testHeight, setTestHeight] = useState<string>('0.25');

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

  useEffect(() => {
    if (initialMode === 'sku' && initialSku) {
      setMode('sku');
      setSelectedSku(initialSku);
    } else if (initialMode === 'category') {
      setMode('category');
      setSelectedCategory(initialCategory);
    }
  }, [initialMode, initialCategory, initialSku]);

  useEffect(() => {
    if (mode === 'sku' && uniqueSkus.length > 0) {
      const exists = uniqueSkus.some((e) => e.sku === selectedSku);
      if (!exists) setSelectedSku(uniqueSkus[0].sku);
    }
  }, [mode, uniqueSkus, selectedSku]);

  const filteredSkus = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return uniqueSkus;
    return uniqueSkus.filter((e) =>
      `${e.sku} ${e.name} ${e.category}`.toLowerCase().includes(q)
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

  // Sync live W x L x H tester whenever selected category/SKU changes
  useEffect(() => {
    if (mode === 'sku' && activeSkuEntry) {
      setTestWidth(activeSkuEntry.width.toFixed(2));
      setTestLength(activeSkuEntry.length.toFixed(2));
      setTestHeight(activeSkuEntry.height.toFixed(2));
      return;
    }
    const std = STANDARD_DIMS_BY_CATEGORY[activeCategory];
    setTestWidth(std.width.toFixed(2));
    setTestLength(std.length.toFixed(2));
    setTestHeight(std.height.toFixed(2));
  }, [mode, activeCategory, activeSkuEntry]);

  const previewWidth = useMemo(() => {
    const n = Number(testWidth);
    return Number.isFinite(n) && n >= 0.05 && n <= 1.2
      ? n
      : STANDARD_DIMS_BY_CATEGORY[activeCategory].width;
  }, [testWidth, activeCategory]);

  const previewLength = useMemo(() => {
    const n = Number(testLength);
    return Number.isFinite(n) && n >= 0.05 && n <= 1.2
      ? n
      : STANDARD_DIMS_BY_CATEGORY[activeCategory].length;
  }, [testLength, activeCategory]);

  const previewHeight = useMemo(() => {
    const n = Number(testHeight);
    return Number.isFinite(n) && n >= 0.05 && n <= 1.1
      ? n
      : STANDARD_DIMS_BY_CATEGORY[activeCategory].height;
  }, [testHeight, activeCategory]);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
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
      showToast(slot === 'front' ? 'Front texture updated' : 'Side texture updated');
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
      showToast(`Reset SKU ${activeSkuEntry.sku}`);
    } else {
      onUpdateCategoryAppearance(selectedCategory, null);
      showToast(`Reset ${BOX_CATEGORY_META[selectedCategory].shortLabel}`);
    }
  };

  const activeMeta = BOX_CATEGORY_META[activeCategory];

  return (
    <section
      aria-label="Container 3D Appearance"
      className="erp-panel overflow-hidden"
    >
      {/* ERP Panel Header */}
      <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
        <span>[MM0203] Container 3D Appearance &amp; Texture Studio (7 Types)</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetTarget}
            className="erp-btn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{mode === 'sku' ? 'Reset SKU' : 'Reset Type'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetAllAppearances();
              showToast('Reset all appearances');
            }}
            className="erp-btn text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Reset All</span>
          </button>
        </div>
      </div>

      {/* Alerts / Toast */}
      {(storageError || uploadError || statusMessage) && (
        <div className="space-y-1.5 border-b border-[#b8cce4] bg-[#f8fbff] px-3 py-2 text-xs">
          {storageError && (
            <div className="flex items-center gap-2 rounded-[2px] border border-rose-400 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{storageError}</span>
            </div>
          )}
          {uploadError && (
            <div className="erp-info-box flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>{uploadError}</span>
            </div>
          )}
          {statusMessage && (
            <div className="flex items-center gap-1.5 rounded-[2px] border border-emerald-400 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>
      )}

      {/* Mode Switcher & 7-Type / SKU Selector */}
      <div className="border-b border-[#b8cce4] bg-[#f3f7fc] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setMode('category')}
              className={mode === 'category' ? 'erp-btn-primary' : 'erp-btn'}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Container Types (7)</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('sku')}
              className={mode === 'sku' ? 'erp-btn-primary' : 'erp-btn'}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Per-SKU ({uniqueSkus.length})</span>
            </button>
          </div>
          <span className="font-mono text-[11px] text-[#2c4e7a]">
            Priority: SKU → Type → Factory Default
          </span>
        </div>

        {mode === 'category' ? (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
            {BOX_CATEGORIES.map((cat) => {
              const meta = BOX_CATEGORY_META[cat];
              const resolved = resolveBoxAppearance(cat, '', appearanceStore);
              const isCustom = hasCustomAppearance(
                cat,
                undefined,
                appearanceStore
              );
              const isSelected = selectedCategory === cat;
              const thumb = resolveAssetUrl(resolved.frontImageUrl);

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`flex flex-col items-start rounded-[2px] border p-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[#1a5eb8] bg-white ring-1 ring-[#1a5eb8]'
                      : 'border-[#b8cce4] bg-white/85 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {meta.shortLabel}
                    </span>
                    {isCustom && (
                      <span
                        title="Custom"
                        className="h-2 w-2 rounded-full bg-[#1a5eb8]"
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex w-full items-center gap-1.5">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-black/15"
                      style={{ backgroundColor: resolved.primaryColor }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={meta.shortLabel}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Box className="h-3.5 w-3.5 text-white/80" />
                      )}
                    </div>
                    <span className="truncate text-[10.5px] font-semibold text-slate-700">
                      {isStackableBase(cat) ? 'Base' : 'Top-Only'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2.5 space-y-2">
            <div className="relative max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Search SKU..."
                className="w-full rounded-[2px] border border-[#9ab6d8] bg-white py-1 pr-2 pl-7 text-xs focus:border-[#1a5eb8] focus:outline-none"
              />
            </div>

            <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-4">
              {filteredSkus.map((entry) => {
                const resolved = resolveBoxAppearance(
                  entry.category,
                  entry.sku,
                  appearanceStore
                );
                const isSelected = activeSkuEntry?.sku === entry.sku;
                const thumb = resolveAssetUrl(resolved.frontImageUrl);

                return (
                  <button
                    key={entry.sku}
                    type="button"
                    onClick={() => setSelectedSku(entry.sku)}
                    className={`flex items-center gap-2 rounded-[2px] border p-1.5 text-left ${
                      isSelected
                        ? 'border-[#1a5eb8] bg-[#e5effa]'
                        : 'border-[#b8cce4] bg-white hover:bg-[#f4f8fd]'
                    }`}
                  >
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-black/15"
                      style={{ backgroundColor: resolved.primaryColor }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={entry.sku}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Box className="h-3.5 w-3.5 text-white/80" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate font-mono text-[11px] font-bold">
                          {entry.sku}
                        </span>
                        <span className="rounded-[2px] bg-slate-200 px-1 font-mono text-[9.5px]">
                          {BOX_CATEGORY_META[entry.category].shortLabel}
                        </span>
                      </div>
                      <div className="truncate text-[10.5px] text-slate-500">
                        {entry.name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Main Workspace: Left Controls + Right 3D Preview & Factory Reference Photo */}
      <div className="grid grid-cols-1 gap-4 p-3.5 xl:grid-cols-12">
        {/* Left: Texture, Shape, Surface & Color Controls */}
        <div className="space-y-3.5 xl:col-span-7">
          {/* Active Target Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#b8cce4] bg-[#eef5fd] px-2.5 py-1.5 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[11px] font-bold ${activeMeta.badgeClass}`}
              >
                {activeMeta.shortLabel}
              </span>
              <strong className="text-[#153e75]">
                {mode === 'sku' && activeSkuEntry
                  ? `${activeSkuEntry.sku} — ${activeSkuEntry.name}`
                  : activeMeta.labelTh}
              </strong>
            </div>
            <span className="font-mono text-[11px] text-slate-600">
              Model: {effectiveAppearance.visualModel ?? 'standard'}
            </span>
          </div>

          {/* Photo Uploads */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <TextureUploadSlot
              title="Front / Label Texture (labelEdge)"
              imageUrl={effectiveAppearance.frontImageUrl}
              placeholderPath={`assets/boxes/${activeMeta.shortLabel}-front.png`}
              isBusy={uploadingSlot === 'front'}
              onFileSelected={(file) => void handleImageUpload('front', file)}
              onPathApplied={(path) => applyPatch({ frontImageUrl: path })}
              onClear={() => applyPatch({ frontImageUrl: '' })}
            />
            <TextureUploadSlot
              title="Side / Body Texture"
              imageUrl={effectiveAppearance.sideImageUrl}
              placeholderPath={`assets/boxes/${activeMeta.shortLabel}-side.png`}
              isBusy={uploadingSlot === 'side'}
              onFileSelected={(file) => void handleImageUpload('side', file)}
              onPathApplied={(path) => applyPatch({ sideImageUrl: path })}
              onClear={() => applyPatch({ sideImageUrl: '' })}
            />
          </div>

          {/* Shape Style */}
          <div>
            <div className="mb-1 text-xs font-bold text-[#153e75]">
              Box Shape Style
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BOX_SHAPE_OPTIONS.map((opt) => {
                const selected = effectiveAppearance.shapeStyle === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => applyPatch({ shapeStyle: opt.value })}
                    className={`rounded-[2px] border px-2.5 py-2 text-left text-xs ${
                      selected
                        ? 'border-[#1a5eb8] bg-[#e5effa] font-bold text-[#103463]'
                        : 'border-[#b8cce4] bg-white text-slate-700 hover:bg-[#f4f8fd]'
                    }`}
                  >
                    {opt.labelTh}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Surface Pattern */}
          <div>
            <div className="mb-1 text-xs font-bold text-[#153e75]">
              Surface Pattern
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BOX_SURFACE_OPTIONS.map((opt) => {
                const selected =
                  effectiveAppearance.surfacePattern === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => applyPatch({ surfacePattern: opt.value })}
                    className={`rounded-[2px] border px-2.5 py-2 text-left text-xs ${
                      selected
                        ? 'border-[#1a5eb8] bg-[#e5effa] font-bold text-[#103463]'
                        : 'border-[#b8cce4] bg-white text-slate-700 hover:bg-[#f4f8fd]'
                    }`}
                  >
                    {opt.labelTh}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary & Accent Color Pickers */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="primary-color-picker"
                  className="font-bold text-[#153e75]"
                >
                  Primary Color
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="primary-color-picker"
                    type="color"
                    value={effectiveAppearance.primaryColor}
                    onChange={(e) =>
                      applyPatch({ primaryColor: e.target.value })
                    }
                    className="h-6 w-8 cursor-pointer rounded-[2px] border border-[#9ab6d8]"
                  />
                  <span className="font-mono text-[11px] uppercase">
                    {effectiveAppearance.primaryColor}
                  </span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {INDUSTRIAL_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyPatch({ primaryColor: hex })}
                    className="h-5 w-5 rounded-[2px] border border-black/20"
                    style={{ backgroundColor: hex }}
                    aria-label={hex}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="accent-color-picker"
                  className="font-bold text-[#153e75]"
                >
                  Accent / Rim Color
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="accent-color-picker"
                    type="color"
                    value={effectiveAppearance.accentColor}
                    onChange={(e) =>
                      applyPatch({ accentColor: e.target.value })
                    }
                    className="h-6 w-8 cursor-pointer rounded-[2px] border border-[#9ab6d8]"
                  />
                  <span className="font-mono text-[11px] uppercase">
                    {effectiveAppearance.accentColor}
                  </span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applyPatch({ accentColor: hex })}
                    className="h-5 w-5 rounded-[2px] border border-black/20"
                    style={{ backgroundColor: hex }}
                    aria-label={hex}
                  />
                ))}
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[2px] border border-[#b8cce4] bg-white px-2.5 py-2 text-xs">
            <span className="font-bold text-[#153e75]">
              Show Standard Label Band / Barcode Sticker
            </span>
            <input
              type="checkbox"
              checked={effectiveAppearance.showLabelBand}
              onChange={(e) =>
                applyPatch({ showLabelBand: e.target.checked })
              }
              className="h-4 w-4 accent-[#1a5eb8]"
            />
          </label>
        </div>

        {/* Right: Live W×L×H Dimension Tester + 3D Preview + Factory Reference Photo */}
        <div className="space-y-3 xl:col-span-5">
          {/* Live W × L × H Dimension Tester */}
          <div className="rounded-[2px] border border-[#b8cce4] bg-[#f3f7fc] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-[#153e75]">
                <Ruler className="h-3.5 w-3.5 text-[#1a5eb8]" />
                <span>Live W × L × H Dimension Tester (m)</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const std = STANDARD_DIMS_BY_CATEGORY[activeCategory];
                  setTestWidth(std.width.toFixed(2));
                  setTestLength(std.length.toFixed(2));
                  setTestHeight(std.height.toFixed(2));
                }}
                className="erp-btn px-1.5 py-0.5 text-[10.5px]"
              >
                Std {activeMeta.shortLabel}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="block">
                <span className="text-[10.5px] font-semibold text-slate-600">
                  W (m)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  max="1.20"
                  value={testWidth}
                  onChange={(e) => setTestWidth(e.target.value)}
                  className="mt-0.5 w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1 font-mono font-bold"
                />
              </label>
              <label className="block">
                <span className="text-[10.5px] font-semibold text-slate-600">
                  L (m)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  max="1.20"
                  value={testLength}
                  onChange={(e) => setTestLength(e.target.value)}
                  className="mt-0.5 w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1 font-mono font-bold"
                />
              </label>
              <label className="block">
                <span className="text-[10.5px] font-semibold text-slate-600">
                  H (m)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  max="1.10"
                  value={testHeight}
                  onChange={(e) => setTestHeight(e.target.value)}
                  className="mt-0.5 w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1 font-mono font-bold"
                />
              </label>
            </div>
          </div>

          {/* Live 3D Box Preview */}
          <div className="rounded-[2px] border border-[#b8cce4] bg-white p-2">
            <Box3DPreview
              appearance={effectiveAppearance}
              category={activeCategory}
              sku={activeSkuCode || `${activeMeta.shortLabel}-DEMO`}
              width={previewWidth}
              length={previewLength}
              height={previewHeight}
              heightClassName="h-[340px]"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
