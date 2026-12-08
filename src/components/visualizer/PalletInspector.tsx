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
import { getNetStackableHeight } from '../../types/milkrun';
import { Pallet2DLayerView } from './Pallet2DLayerView';
import { Pallet3DView } from './Pallet3DView';
import { getEffectiveBaseHeight } from './textureFactory';

export interface PalletInspectorProps {
  pallet: PalletPlan | null;
  allPallets: PalletPlan[];
  settings: PalletSettings;
  onSelectPallet: (palletNumber: number) => void;
  lang: Lang;
}

type InspectorViewMode = 'split' | '3d' | '2d';

export const PalletInspector: React.FC<PalletInspectorProps> = ({
  pallet,
  allPallets,
  settings,
  onSelectPallet,
  lang,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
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
      <section className="panel-card p-6 text-center text-slate-500">
        <Package className="mx-auto mb-1.5 h-6 w-6 text-slate-300" />
        <p className="text-xs font-semibold text-slate-600">
          {t('selectPalletHint')}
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
  const baseH = getEffectiveBaseHeight(settings);
  const netMax = getNetStackableHeight(settings);

  return (
    <section className="panel-card overflow-hidden">
      {/* Header Bar */}
      <div className="panel-header flex-wrap">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 border border-slate-300 bg-white p-0.5 rounded-[3px]">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() =>
                hasPrev && onSelectPallet(allPallets[currentIdx - 1].palletNumber)
              }
              className="p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer rounded-[2px]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <select
              aria-label={t('palletInspector')}
              value={pallet.palletNumber}
              onChange={(e) => onSelectPallet(Number(e.target.value))}
              className="bg-white px-2 py-0.5 font-mono text-xs font-bold text-slate-900 focus:outline-none cursor-pointer"
            >
              {allPallets.map((p) => (
                <option key={p.palletNumber} value={p.palletNumber}>
                  P#{p.palletNumber} (T{p.truckNumber} • B#{p.bayNumber} • Tier{' '}
                  {p.tier})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() =>
                hasNext && onSelectPallet(allPallets[currentIdx + 1].palletNumber)
              }
              className="p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-35 cursor-pointer rounded-[2px]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="bg-indigo-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white rounded-md">
            {t('bayLabel')} #{pallet.bayNumber} • {t('tierLabel')} {pallet.tier}
          </span>

          <span className="border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-800 rounded-[3px]">
            {pallet.primaryBoxType}
          </span>

          {pallet.isMixedRemainder && (
            <span className="border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800 rounded-[3px]">
              {t('mixedRemainder')}
            </span>
          )}

          {pallet.noPalletStack && (
            <span className="inline-flex items-center gap-1 border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 rounded-[3px]">
              <Lock className="h-3 w-3" />
              {t('noStackBadge')}
            </span>
          )}

          {pallet.hasMovedItems && (
            <span className="inline-flex items-center gap-1 border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 rounded-[3px]">
              <ArrowRightLeft className="h-3 w-3" />
              {t('movedBadge')}
            </span>
          )}
        </div>

        {/* View Mode Toggles */}
        <div className="inline-flex items-center gap-0.5 border border-slate-200 bg-slate-50 p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
              viewMode === 'split'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-white'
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
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-white'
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
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>2D</span>
          </button>
        </div>
      </div>

      {/* Compact Metadata Strip */}
      <div className="grid grid-cols-2 gap-2 border-b border-[#e2e8f0] bg-[#f8fafc] p-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Bin Time
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.binTime} • T{pallet.truckNumber}
          </div>
        </div>

        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
            <span>Net H</span>
            <span className="font-mono text-[#1d4ed8]">
              {pallet.heightUtilizationPct.toFixed(0)}%
            </span>
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.usedHeight.toFixed(2)} / {netMax.toFixed(2)}m
          </div>
        </div>

        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="text-[10px] font-semibold text-slate-500">
            {settings.usePalletBase ? `Total (+${baseH.toFixed(2)}m)` : 'Total (Floor)'}
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.totalHeightWithBase.toFixed(2)} /{' '}
            {settings.palletMaxTotalHeight.toFixed(2)}m
          </div>
        </div>

        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Volume %
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.volumeUtilizationPct.toFixed(1)}%
          </div>
        </div>

        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Area %
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {avgAreaUtilizationPct.toFixed(1)}%
          </div>
        </div>

        <div className="border border-[#d0d7de] bg-white px-2.5 py-1.5 rounded-[3px]">
          <div className="text-[10px] font-semibold text-slate-500">
            {t('totalBoxes')}
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.boxCount} / {pallet.layers.length}L
          </div>
        </div>
      </div>

      {/* Main 3D / 2D Views */}
      <div className="p-3">
        {viewMode === 'split' && typeof activeLayerTab === 'number' && (
          <div className="mb-2.5 flex items-center justify-between border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1 text-[11px] text-slate-700 rounded-[3px]">
            <span className="inline-flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5 text-slate-500" />
              {t('layerLabel')} <strong>L{activeLayerTab + 1}</strong>
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={syncLayerHighlight}
                onChange={(e) => setSyncLayerHighlight(e.target.checked)}
                className="h-3.5 w-3.5 accent-indigo-600"
              />
              3D Highlight
            </label>
          </div>
        )}

        <div
          className={
            viewMode === 'split'
              ? 'grid grid-cols-1 gap-3 xl:grid-cols-2'
              : 'grid grid-cols-1 gap-3'
          }
        >
          {(viewMode === 'split' || viewMode === '3d') && (
            <Pallet3DView
              pallet={pallet}
              settings={settings}
              highlightedLayerIndex={highlightedLayerFor3D}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
              compact={viewMode === 'split'}
              lang={lang}
            />
          )}

          {(viewMode === 'split' || viewMode === '2d') && (
            <Pallet2DLayerView
              pallet={pallet}
              settings={settings}
              activeLayerIndex={activeLayerTab}
              onLayerChange={(next) => setActiveLayerTab(next)}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
              lang={lang}
            />
          )}
        </div>

        {/* Dense Layer Stack Breakdown Table */}
        <div className="panel-card mt-3 overflow-hidden">
          <div className="panel-header">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[#1d4ed8]" />
              <span>Layer Stack (Top → Base)</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t('layerLabel')}</th>
                  <th>{t('colBoxType')}</th>
                  <th>Z (Net / Floor)</th>
                  <th className="text-right">H (m)</th>
                  <th>Boxes</th>
                  <th className="text-right">Area %</th>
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
                    if (prev) {
                      prev.count++;
                    } else {
                      boxNoCounts.set(b.boxNo, { count: 1, color: b.color });
                    }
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
                        isActive ? '!bg-blue-50' : ''
                      }`}
                    >
                      <td className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        L{layer.layerIndex + 1}
                      </td>
                      <td className="font-semibold text-slate-700 whitespace-nowrap">
                        {layer.boxType}
                      </td>
                      <td className="font-mono whitespace-nowrap">
                        {layer.zStart.toFixed(2)}–
                        {(layer.zStart + layer.height).toFixed(2)}m
                        <span className="ml-1 text-slate-400">
                          ({(baseH + layer.zStart).toFixed(2)}–
                          {(baseH + layer.zStart + layer.height).toFixed(2)}m)
                        </span>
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
                                className="inline-flex items-center gap-1 border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800 rounded-[2px]"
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
                            <span className="inline-flex items-center gap-0.5 border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 rounded-[2px]">
                              <ArrowRightLeft className="h-2.5 w-2.5" />×
                              {movedCount}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {layer.areaUtilizationPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}

                {settings.usePalletBase && (
                  <tr className="!bg-amber-50/50 text-amber-950">
                    <td className="font-mono font-bold whitespace-nowrap">
                      BASE
                    </td>
                    <td className="font-semibold whitespace-nowrap">
                      Pallet Deck ({settings.palletWidth.toFixed(2)}×
                      {settings.palletLength.toFixed(2)}m)
                    </td>
                    <td className="font-mono whitespace-nowrap">
                      0.00–{baseH.toFixed(2)}m
                    </td>
                    <td className="text-right font-mono font-semibold whitespace-nowrap">
                      {baseH.toFixed(2)}
                    </td>
                    <td>4-Way Base</td>
                    <td className="text-right font-mono">100.0%</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
