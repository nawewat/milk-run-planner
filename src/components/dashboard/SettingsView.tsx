import React, { useState } from 'react';
import { Box, Palette, Plus, RotateCcw, Trash2, Truck } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import {
  applyPalletPreset,
  compute6WLayoutFromDims,
  DEFAULT_PALLET_PRESETS,
  getMaxPalletsPerTruck,
  getNetStackableHeight,
  type PalletPreset,
  type PalletScreenSides,
  type PalletSettings,
  type PalletStyle,
  type VehicleType,
} from '../../types/milkrun';

export interface SettingsViewProps {
  settings: PalletSettings;
  lang: Lang;
  onUpdateSettings: (patch: Partial<PalletSettings>) => void;
  onResetSettings: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  lang,
  onUpdateSettings,
  onResetSettings,
}) => {
  const t = createT(lang);
  const maxPallets = getMaxPalletsPerTruck(settings);
  const netHeight = getNetStackableHeight(settings);
  const presets =
    settings.palletPresets && settings.palletPresets.length > 0
      ? settings.palletPresets
      : DEFAULT_PALLET_PRESETS;
  const activeStyle: PalletStyle = settings.palletStyle ?? 'wood';
  const activeBg = settings.palletColor ?? (activeStyle === 'plastic' ? '#1e293b' : '#c48f52');
  const activeTextColor = settings.palletScreenTextColor ?? '#ffffff';
  const activeScreen: PalletScreenSides = settings.palletScreen ?? {
    front: '',
    back: '',
    left: '',
    right: '',
  };
  const [newPresetName, setNewPresetName] = useState<string>('');

  const updateScreenSide = (side: keyof PalletScreenSides, val: string) => {
    onUpdateSettings({
      palletScreen: { ...activeScreen, [side]: val },
    });
  };

  const handleApplyAllSides = () => {
    const val =
      activeScreen.front ||
      activeScreen.back ||
      activeScreen.left ||
      activeScreen.right ||
      'TGT1-G';
    onUpdateSettings({
      palletScreen: { front: val, back: val, left: val, right: val },
    });
  };

  const handleSavePreset = () => {
    const name = newPresetName.trim();
    if (!name) return;
    const newPreset: PalletPreset = {
      id: `preset-${Date.now()}`,
      name,
      style: activeStyle,
      width: settings.palletWidth,
      length: settings.palletLength,
      baseHeight: settings.palletBaseHeight,
      maxTotalHeight: settings.palletMaxTotalHeight,
      bgColor: activeBg,
      textColor: activeTextColor,
      screen: { ...activeScreen },
    };
    const nextPresets = [...presets, newPreset];
    onUpdateSettings({
      palletPresets: nextPresets,
      selectedPalletPresetId: newPreset.id,
    });
    setNewPresetName('');
  };

  const handleDeletePreset = (id: string) => {
    const nextPresets = presets.filter((p) => p.id !== id);
    if (nextPresets.length === 0) return;
    const nextSelected =
      settings.selectedPalletPresetId === id
        ? nextPresets[0].id
        : settings.selectedPalletPresetId;
    onUpdateSettings({
      palletPresets: nextPresets,
      selectedPalletPresetId: nextSelected,
    });
  };

  const handleVehicleType = (vehicleType: VehicleType) => {
    onUpdateSettings({ vehicleType });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {/* Vehicle Type Card (6W Pallet vs 4W Floor Box Truck) */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{t('settingsTitle')}</span>
          <button
            type="button"
            onClick={onResetSettings}
            className="btn-flat py-1 text-[11.5px]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
            <span>{t('resetDefaults')}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {/* Vehicle Type Selector */}
          <div className="space-y-3 p-5">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t('vehicleType')}
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleVehicleType('6w')}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  settings.vehicleType === '6w'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600 dark:bg-indigo-950/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Truck className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {t('vehicle6W')}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {settings.floorBays}B × {settings.palletTiers}T = {maxPallets}P
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleVehicleType('4w')}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  settings.vehicleType === '4w'
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600 dark:bg-indigo-950/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                  <Truck className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {t('vehicle4W')}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {settings.truck4W.width.toFixed(2)} ×{' '}
                    {settings.truck4W.length.toFixed(2)} ×{' '}
                    {settings.truck4W.height.toFixed(2)} m
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 4-Wheel Closed Box Truck Dimensions (No Pallet) */}
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
                <Truck className="h-3.5 w-3.5" />
              </span>
              <span>{t('truck4WDimensions')}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colWidth')}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.00"
                  max="2.50"
                  value={settings.truck4W.width}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 1.0 && val <= 2.5) {
                      onUpdateSettings({
                        truck4W: {
                          ...settings.truck4W,
                          width: Math.round(val * 100) / 100,
                        },
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colLength')}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.50"
                  max="6.00"
                  value={settings.truck4W.length}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 1.5 && val <= 6.0) {
                      onUpdateSettings({
                        truck4W: {
                          ...settings.truck4W,
                          length: Math.round(val * 100) / 100,
                        },
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colHeight')}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.00"
                  max="2.50"
                  value={settings.truck4W.height}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 1.0 && val <= 2.5) {
                      onUpdateSettings({
                        truck4W: {
                          ...settings.truck4W,
                          height: Math.round(val * 100) / 100,
                        },
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>
            </div>
          </div>

          {/* 6-Wheel Truck Dimensions (Auto-calculates Bays & Tiers) */}
          <div className="space-y-3.5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                  <Truck className="h-3.5 w-3.5" />
                </span>
                <span>{t('truck6WDimensions')}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const calc = compute6WLayoutFromDims(
                    settings.truck6W,
                    settings.palletWidth,
                    settings.palletLength,
                    settings.palletMaxTotalHeight
                  );
                  onUpdateSettings({
                    floorBays: calc.floorBays,
                    palletTiers: calc.palletTiers,
                  });
                }}
                className="btn-flat py-1 text-[11px] text-indigo-600 dark:text-indigo-400"
              >
                <span>{t('autoCalcBaysTiers')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colWidth')}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.20"
                  max="3.00"
                  value={settings.truck6W.width}
                  onChange={(e) => {
                    const width = Math.max(1.2, Math.min(3.0, Number(e.target.value) || 2.3));
                    const next6W = { ...settings.truck6W, width };
                    const calc = compute6WLayoutFromDims(
                      next6W,
                      settings.palletWidth,
                      settings.palletLength,
                      settings.palletMaxTotalHeight
                    );
                    onUpdateSettings({
                      truck6W: next6W,
                      floorBays: calc.floorBays,
                      palletTiers: calc.palletTiers,
                    });
                  }}
                  className="input-compact font-mono font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colLength')}
                </label>
                <input
                  type="number"
                  step="0.10"
                  min="2.50"
                  max="14.00"
                  value={settings.truck6W.length}
                  onChange={(e) => {
                    const length = Math.max(2.5, Math.min(14.0, Number(e.target.value) || 7.5));
                    const next6W = { ...settings.truck6W, length };
                    const calc = compute6WLayoutFromDims(
                      next6W,
                      settings.palletWidth,
                      settings.palletLength,
                      settings.palletMaxTotalHeight
                    );
                    onUpdateSettings({
                      truck6W: next6W,
                      floorBays: calc.floorBays,
                      palletTiers: calc.palletTiers,
                    });
                  }}
                  className="input-compact font-mono font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('colHeight')}
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="1.20"
                  max="3.50"
                  value={settings.truck6W.height}
                  onChange={(e) => {
                    const height = Math.max(1.2, Math.min(3.5, Number(e.target.value) || 2.3));
                    const next6W = { ...settings.truck6W, height };
                    const calc = compute6WLayoutFromDims(
                      next6W,
                      settings.palletWidth,
                      settings.palletLength,
                      settings.palletMaxTotalHeight
                    );
                    onUpdateSettings({
                      truck6W: next6W,
                      floorBays: calc.floorBays,
                      palletTiers: calc.palletTiers,
                    });
                  }}
                  className="input-compact font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* 6-Wheel Truck Layout */}
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                <Truck className="h-3.5 w-3.5" />
              </span>
              <span>
                {t('truckDimensions')} ({t('vehicle6W')})
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('floorBays')}
                </label>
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
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('palletTiers')}
                </label>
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
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('maxPalletsPerTruck')}
                </div>
                <div className="flex h-[30px] items-center rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 font-mono text-xs font-bold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {maxPallets} {t('palletsUnit')}
                </div>
              </div>
            </div>
          </div>

          {/* 6-Wheel Pallet Dimensions & Base Toggle */}
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <Box className="h-3.5 w-3.5" />
              </span>
              <span>{t('palletDimensions')}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('palletWidth')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.40"
                  max="2.40"
                  value={settings.palletWidth}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0.4 && val <= 2.4) {
                      onUpdateSettings({
                        palletWidth: Math.round(val * 100) / 100,
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('palletLength')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.40"
                  max="2.40"
                  value={settings.palletLength}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0.4 && val <= 2.4) {
                      onUpdateSettings({
                        palletLength: Math.round(val * 100) / 100,
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('palletMaxHeight')}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.50"
                  max="2.50"
                  value={settings.palletMaxTotalHeight}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= 0.5 && val <= 2.5) {
                      onUpdateSettings({
                        palletMaxTotalHeight: Math.round(val * 100) / 100,
                      });
                    }
                  }}
                  className="input-compact font-mono font-bold"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="grid grid-cols-1 items-center gap-3.5 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.usePalletBase}
                    onChange={(e) =>
                      onUpdateSettings({ usePalletBase: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>
                    {settings.usePalletBase
                      ? t('usePalletBase')
                      : t('floorLoadMode')}
                  </span>
                </label>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t('palletBaseHeight')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.00"
                    max="0.30"
                    disabled={!settings.usePalletBase}
                    value={settings.palletBaseHeight}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0 && val <= 0.3) {
                        onUpdateSettings({
                          palletBaseHeight: Math.round(val * 100) / 100,
                        });
                      }
                    }}
                    className="input-compact font-mono font-bold disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-900 dark:disabled:text-slate-600"
                  />
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t('netStackHeight')}
                  </div>
                  <div className="flex h-[30px] items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 font-mono text-xs font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {netHeight.toFixed(2)} m
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pallet Type, Color & Side Screen Config */}
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400">
                  <Palette className="h-3.5 w-3.5" />
                </span>
                <span>
                  {lang === 'th'
                    ? 'ประเภทพาเลท, สี และ Screen ด้านข้าง'
                    : 'Pallet Type, Colors & Side Screen'}
                </span>
              </div>
            </div>

            {/* Preset Selector + Save New Preset */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'th' ? 'เลือกประเภทพาเลทที่บันทึกไว้' : 'Saved Pallet Type'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={settings.selectedPalletPresetId ?? presets[0]?.id}
                    onChange={(e) => {
                      const found = presets.find((p) => p.id === e.target.value);
                      if (found) {
                        onUpdateSettings(applyPalletPreset(settings, found));
                      }
                    }}
                    className="input-compact flex-1 font-medium"
                  >
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.width.toFixed(2)}×{p.length.toFixed(2)}m)
                      </option>
                    ))}
                  </select>
                  {presets.length > 1 && settings.selectedPalletPresetId && (
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(settings.selectedPalletPresetId!)}
                      className="rounded-lg border border-slate-200 px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                      title={lang === 'th' ? 'ลบประเภทพาเลทนี้' : 'Delete Preset'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'th' ? 'บันทึกเป็นประเภทใหม่' : 'Save as New Pallet Type'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder={lang === 'th' ? 'เช่น พาเลทพลาสติก TGT1-G' : 'e.g. Plastic TGT1-G'}
                    className="input-compact flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleSavePreset}
                    disabled={!newPresetName.trim()}
                    className="btn-primary py-1 text-xs disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{lang === 'th' ? 'เพิ่ม' : 'Add'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Style Toggle: Wood vs Plastic */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    palletStyle: 'wood',
                    palletColor: '#c48f52',
                  })
                }
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  activeStyle === 'wood'
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-800 ring-1 ring-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                🪵 {lang === 'th' ? 'พาเลทไม้ (Wood)' : 'Wooden Pallet'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    palletStyle: 'plastic',
                    palletColor: '#1e293b',
                  })
                }
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  activeStyle === 'plastic'
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-800 ring-1 ring-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                🧱 {lang === 'th' ? 'พาเลทพลาสติก (Plastic)' : 'Plastic Pallet'}
              </button>
            </div>

            {/* Background Color & Screen Text Color */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th' ? 'สีพื้นหลังพาเลท' : 'Pallet Background Color'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="color"
                    value={activeBg}
                    onChange={(e) => onUpdateSettings({ palletColor: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                  />
                  {['#1e293b', '#0f172a', '#c48f52', '#1d4ed8', '#15803d', '#b91c1c'].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ palletColor: c })}
                        className={`h-6 w-6 rounded border transition ${
                          activeBg.toLowerCase() === c
                            ? 'ring-2 ring-indigo-500 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th' ? 'สีตัวอักษร Screen' : 'Screen Text Color'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="color"
                    value={activeTextColor}
                    onChange={(e) =>
                      onUpdateSettings({ palletScreenTextColor: e.target.value })
                    }
                    className="h-7 w-9 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                  />
                  {['#ffffff', '#facc15', '#38bdf8', '#4ade80', '#f87171', '#0f172a'].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ palletScreenTextColor: c })}
                        className={`h-6 w-6 rounded border transition ${
                          activeTextColor.toLowerCase() === c
                            ? 'ring-2 ring-indigo-500 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Centered Side Screen Text Inputs */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th'
                    ? 'ข้อความ Screen ตรงกลางแต่ละด้าน (เช่น TGT1-G)'
                    : 'Centered Side Screen Text (e.g. TGT1-G)'}
                </span>
                <button
                  type="button"
                  onClick={handleApplyAllSides}
                  className="btn-flat py-0.5 text-[11px]"
                >
                  {lang === 'th' ? 'ใช้ข้อความนี้ทุกด้าน' : 'Apply to All Sides'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    ['front', 'Front'],
                    ['back', 'Back'],
                    ['left', 'Left'],
                    ['right', 'Right'],
                  ] as const
                ).map(([side, label]) => (
                  <div key={side}>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {label}
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={activeScreen[side]}
                      onChange={(e) => updateScreenSide(side, e.target.value)}
                      placeholder="TGT1-G"
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
