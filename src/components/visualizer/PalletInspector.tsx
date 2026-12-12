import { ChoiceField } from '../shared/ChoiceField';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Box,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Layers,
  LayoutGrid,
  Lock,
  Package,
  Ruler,
} from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import { createT } from '../../i18n/translations';
import type {
  PalletPlan,
  PalletSettings,
  PlacedBox,
} from '../../types/milkrun';
import { Pallet2DLayerView } from './Pallet2DLayerView';
import { Pallet3DView } from './Pallet3DView';
import { getEffectiveSettingsForPlan } from './textureFactory';

export interface PalletInspectorProps {
  pallet: PalletPlan | null;
  allPallets: PalletPlan[];
  settings: PalletSettings;
  onSelectPallet: (palletNumber: number) => void;
  lang: Lang;
  darkMode?: boolean;
}

type InspectorViewMode = 'split' | '3d' | '2d';

export const PalletInspector: React.FC<PalletInspectorProps> = ({
  pallet,
  allPallets,
  settings: rawSettings,
  onSelectPallet,
  lang,
  darkMode = false,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
  const settings = useMemo(
    () => getEffectiveSettingsForPlan(pallet, rawSettings),
    [pallet, rawSettings],
  );
  const [viewMode, setViewMode] = useState<InspectorViewMode>('split');
  const [activeLayerTab, setActiveLayerTab] = useState<number | 'all'>(0);
  const [syncLayerHighlight, setSyncLayerHighlight] = useState<boolean>(false);
  const [selectedBox, setSelectedBox] = useState<PlacedBox | null>(null);

  useEffect(() => {
    setActiveLayerTab(0);
    setSelectedBox(null);
    setSyncLayerHighlight(false);
  }, [pallet?.palletNumber]);

  const currentIdx = useMemo(() => {
    if (!pallet) return -1;
    return allPallets.findIndex((p) => p.palletNumber === pallet.palletNumber);
  }, [pallet, allPallets]);

  const avgAreaUtilizationPct = useMemo(() => {
    if (!pallet || pallet.layers.length === 0) return 0;
    const sum = pallet.layers.reduce((acc, l) => acc + l.areaUtilizationPct, 0);
    return sum / pallet.layers.length;
  }, [pallet]);

  if (!pallet) {
    return (
      <section className="panel-card p-6 text-center text-slate-500 dark:text-slate-400">
        <Package className="mx-auto mb-1.5 h-6 w-6 text-slate-300 dark:text-slate-600" />
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t('clickPalletHint')}
        </p>
      </section>
    );
  }

  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < allPallets.length - 1;
  const highlightedLayerFor3D =
    syncLayerHighlight && typeof activeLayerTab === 'number'
      ? activeLayerTab
      : null;

  const layersTopToBottom = [...pallet.layers].reverse();

  return (
    <section className="panel-card overflow-hidden">
      {/* Simple Clean Header Bar */}
      <div className="panel-header flex-wrap gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex min-w-0 max-w-full items-center gap-0.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 rounded-lg">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() =>
                hasPrev && onSelectPallet(allPallets[currentIdx - 1].palletNumber)
              }
              className="p-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer rounded-md"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <ChoiceField
              aria-label={t('palletInspector')}
              value={pallet.palletNumber}
              onValueChange={(nextValue) => onSelectPallet(Number(nextValue))}
              className="bg-transparent px-2 py-0.5 font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              {allPallets.map((p) => (
                <option
                  key={p.palletNumber}
                  value={p.palletNumber}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {p.isFloorZone
                    ? `Truck #${p.truckNumber} (${t('floorZone')})`
                    : `P#${p.palletNumber} • ${t('bayLabel')} #${p.bayNumber} • ${t('tierLabel')} ${p.tier}`}
                </option>
              ))}
            </ChoiceField>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() =>
                hasNext && onSelectPallet(allPallets[currentIdx + 1].palletNumber)
              }
              className="p-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 cursor-pointer rounded-md"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="bg-teal-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white rounded-md">
            {pallet.isFloorZone
              ? t('floorZone')
              : `${t('bayLabel')} #${pallet.bayNumber} • ${t('tierLabel')} ${pallet.tier}`}
          </span>

          <span className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-800 dark:text-slate-100 rounded-md">
            {pallet.primaryBoxType}
          </span>

          {pallet.deliveryPoint && (
            <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              {pallet.deliveryPoint}
            </span>
          )}

          {pallet.isMixedRemainder && (
            <span className="border border-teal-200 dark:border-teal-700 bg-teal-50 dark:bg-teal-950 px-2 py-0.5 text-[11px] font-bold text-teal-700 dark:text-teal-300 rounded-md">
              {t('mixedRemainder')}
            </span>
          )}

          {pallet.noPalletStack && !pallet.isFloorZone && (
            <span className="inline-flex items-center gap-1 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 rounded-md">
              <Lock className="h-3 w-3" />
              {t('noStackBadge')}
            </span>
          )}

          {pallet.hasMovedItems && (
            <span className="inline-flex items-center gap-1 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300 rounded-md">
              <ArrowRightLeft className="h-3 w-3" />
              {t('movedBadge')}
            </span>
          )}
        </div>

        {/* View Mode Toggles */}
        <div className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
              viewMode === 'split'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>3D + 2D</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
              viewMode === '3d'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>3D</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
              viewMode === '2d'
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>2D</span>
          </button>
        </div>
      </div>

      {/* Ultra-Simple 4-Metric Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-3 sm:grid-cols-4">
        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('simpleHeight')}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
            {pallet.totalHeightWithBase.toFixed(2)}m{' '}
            <span className="text-xs font-normal text-slate-400">
              / {settings.palletMaxTotalHeight.toFixed(2)}m
            </span>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('simpleBoxes')}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
            {pallet.boxCount}{' '}
            <span className="text-xs font-normal text-slate-400">
              ({pallet.layers.length} {t('simpleLayer')})
            </span>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('simpleArea')}
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-teal-600 dark:text-teal-400">
            {avgAreaUtilizationPct.toFixed(0)}%
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('supplier')}
          </div>
          <div className="mt-0.5 wrap-anywhere text-xs font-bold text-slate-800 dark:text-slate-100">
            {pallet.suppliers.length > 0 ? pallet.suppliers.join(', ') : '—'}
          </div>
        </div>
      </div>

      {/* Main 3D / 2D Views */}
      <div className="p-3">
        {viewMode === 'split' && typeof activeLayerTab === 'number' && (
          <div className="mb-2.5 flex flex-wrap gap-2 items-center justify-between border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-[11px] text-slate-700 dark:text-slate-200 rounded-lg">
            <span className="inline-flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5 text-slate-500" />
              {t('simpleLayer')} <strong>{activeLayerTab + 1}</strong>
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={syncLayerHighlight}
                onChange={(e) => setSyncLayerHighlight(e.target.checked)}
                className="h-3.5 w-3.5 accent-teal-600"
              />
              3D Highlight
            </label>
          </div>
        )}

        <div
          className={
            viewMode === 'split'
              ? 'grid grid-cols-1 gap-3 xl:grid-cols-2 xl:items-stretch'
              : 'grid grid-cols-1 gap-3'
          }
        >
          {(viewMode === 'split' || viewMode === '3d') && (
            <Pallet3DView
              pallet={pallet}
              settings={rawSettings}
              highlightedLayerIndex={highlightedLayerFor3D}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
              compact={viewMode === 'split'}
              lang={lang}
              darkMode={darkMode}
            />
          )}

          {(viewMode === 'split' || viewMode === '2d') && (
            <Pallet2DLayerView
              pallet={pallet}
              settings={rawSettings}
              activeLayerIndex={activeLayerTab}
              onLayerChange={(next) => setActiveLayerTab(next)}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
              lang={lang}
              darkMode={darkMode}
            />
          )}
        </div>

        {/* Clean Simplified Layer Table */}
        <div className="panel-card mt-3 overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {t('simpleLayer')} ({pallet.layers.length})
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('simpleLayer')}</th>
                  <th>{t('colBoxType')}</th>
                  <th className="text-right">{t('simpleHeight')} (m)</th>
                  <th>{t('simpleBoxes')}</th>
                  <th className="text-right">{t('simpleArea')}</th>
                </tr>
              </thead>
              <tbody>
                {layersTopToBottom.map((layer) => {
                  const isActive = activeLayerTab === layer.layerIndex;
                  const boxNoCounts = new Map<
                    string,
                    { count: number; color: string }
                  >();
                  let movedCount = 0;
                  for (const b of layer.boxes) {
                    const prev = boxNoCounts.get(b.boxNo);
                    if (prev) prev.count++;
                    else boxNoCounts.set(b.boxNo, { count: 1, color: b.color });
                    if (b.movedFromBinTime) movedCount++;
                  }

                  return (
                    <tr
                      key={layer.layerIndex}
                      onClick={() => {
                        setActiveLayerTab(layer.layerIndex);
                        if (viewMode === '3d') {
                          setSyncLayerHighlight(true);
                        }
                      }}
                      className={`cursor-pointer ${
                        isActive ? '!bg-teal-50/70 dark:!bg-teal-950/40' : ''
                      }`}
                    >
                      <td className="font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {t('simpleLayer')} {layer.layerIndex + 1}
                        {layer.unevenSupport && <span className="ml-2 text-amber-700 dark:text-amber-300">
                          {lang === 'th' ? 'รองรับต่างระดับ' : 'Uneven support'}
                        </span>}
                      </td>
                      <td className="font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {layer.boxType}
                      </td>
                      <td className="text-right font-mono font-semibold whitespace-nowrap">
                        {layer.height.toFixed(2)}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          {Array.from(boxNoCounts.entries()).map(
                            ([bNo, info]) => (
                              <span
                                key={bNo}
                                className="inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800 dark:text-slate-100 rounded-md"
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: info.color }}
                                />
                                {bNo} ×{info.count}
                              </span>
                            ),
                          )}
                          {movedCount > 0 && (
                            <span className="inline-flex max-w-full flex-wrap items-center gap-0.5 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 rounded-md">
                              <ArrowRightLeft className="h-2.5 w-2.5" />×
                              {movedCount}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="text-right font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {layer.areaUtilizationPct.toFixed(0)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
