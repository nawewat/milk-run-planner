import React from 'react';
import { Box, RotateCcw, Truck } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import {
  getMaxPalletsPerTruck,
  getNetStackableHeight,
  type PalletSettings,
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

  return (
    <div className="mx-auto max-w-2xl space-y-4">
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

        <div className="divide-y divide-slate-100">
          {/* Section 1: Truck Layout */}
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-50 text-indigo-600">
                <Truck className="h-3.5 w-3.5" />
              </span>
              <span>{t('truckDimensions')}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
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
                <label className="mb-1 block text-xs font-medium text-slate-600">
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
                <div className="mb-1 text-xs font-medium text-slate-600">
                  {t('maxPalletsPerTruck')}
                </div>
                <div className="flex h-[30px] items-center rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 font-mono text-xs font-bold text-indigo-700">
                  {maxPallets} {t('palletsUnit')}
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Pallet Dimensions & Floor Load Toggle */}
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-50 text-sky-600">
                <Box className="h-3.5 w-3.5" />
              </span>
              <span>{t('palletDimensions')}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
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
                <label className="mb-1 block text-xs font-medium text-slate-600">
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
                <label className="mb-1 block text-xs font-medium text-slate-600">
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

            {/* Use Pallet Base vs Floor Load */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="grid grid-cols-1 items-center gap-3.5 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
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
                  <label className="mb-1 block text-[11px] font-medium text-slate-500">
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
                    className="input-compact font-mono font-bold disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-medium text-slate-500">
                    {t('netStackHeight')}
                  </div>
                  <div className="flex h-[30px] items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 font-mono text-xs font-bold text-emerald-700">
                    {netHeight.toFixed(2)} m
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
