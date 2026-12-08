import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Layers,
  LayoutGrid,
  Package,
  Ruler,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BoxAppearanceStore } from '../../types/appearance';
import {
  BOX_CATEGORY_META,
  BoxCategory,
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  PalletPlan,
  PalletType,
  PlacedBox,
} from '../../types/milkrun';
import { Pallet2DLayerView } from './Pallet2DLayerView';
import { Pallet3DView } from './Pallet3DView';

export interface PalletInspectorProps {
  pallet: PalletPlan | null;
  allPallets: PalletPlan[];
  onSelectPallet: (palletNumber: number) => void;
  appearanceStore?: BoxAppearanceStore;
}

type InspectorViewMode = 'split' | '3d' | '2d';

const PALLET_TYPE_LABEL: Record<
  PalletType,
  { th: string; en: string; badgeClass: string }
> = {
  MIXED: {
    th: 'MIXED (TP-Box + Top)',
    en: 'MIXED',
    badgeClass: 'bg-[#edf4fc] text-[#153e75] border-[#5a8fd0]',
  },
  BLACK_ONLY: {
    th: 'TP-Box Only',
    en: 'BLACK_ONLY',
    badgeClass: 'bg-[#363b42] text-white border-[#1f2227]',
  },
  TOP_ONLY: {
    th: 'TOP Only',
    en: 'TOP_ONLY',
    badgeClass: 'bg-[#fffbe6] text-amber-900 border-amber-400',
  },
};

export const PalletInspector: React.FC<PalletInspectorProps> = ({
  pallet,
  allPallets,
  onSelectPallet,
  appearanceStore,
}) => {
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
      <section className="erp-panel p-8 text-center text-slate-500">
        <Package className="mx-auto mb-1.5 h-7 w-7 text-[#9ab6d8]" />
        <p className="text-xs font-semibold text-[#153e75]">
          เลือกพาเลทจากผังรถเพื่อตรวจสอบชั้นวาง 3D / 2D
        </p>
      </section>
    );
  }

  const typeInfo = PALLET_TYPE_LABEL[pallet.palletType];
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < allPallets.length - 1;
  const highlightedLayerFor3D =
    syncLayerHighlight && typeof activeLayerTab === 'number'
      ? activeLayerTab
      : null;

  const layersTopToBottom = [...pallet.layers].reverse();

  return (
    <section className="erp-panel overflow-hidden">
      {/* ERP Header: Pallet Selector + Bay/Tier Badge + View Switcher */}
      <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-0.5 border border-[#9ab6d8] bg-white p-0.5 rounded-[2px]">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() =>
                hasPrev && onSelectPallet(allPallets[currentIdx - 1].palletNumber)
              }
              className="p-1 text-[#153e75] hover:bg-[#e8f1fb] disabled:opacity-35 cursor-pointer rounded-[2px]"
              title="Prev Pallet"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <select
              aria-label="Select Pallet"
              value={pallet.palletNumber}
              onChange={(e) => onSelectPallet(Number(e.target.value))}
              className="bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#153e75] focus:outline-none cursor-pointer"
            >
              {allPallets.map((p) => (
                <option key={p.palletNumber} value={p.palletNumber}>
                  P#{p.palletNumber} (T{p.truckNumber} • Bay #{p.bayNumber} •
                  Tier {p.tier})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() =>
                hasNext && onSelectPallet(allPallets[currentIdx + 1].palletNumber)
              }
              className="p-1 text-[#153e75] hover:bg-[#e8f1fb] disabled:opacity-35 cursor-pointer rounded-[2px]"
              title="Next Pallet"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="border border-[#154e9a] bg-[#1a5eb8] px-2 py-0.5 font-mono text-[11px] font-bold text-white rounded-[2px]">
            Bay #{pallet.bayNumber} • Tier {pallet.tier} (
            {pallet.tier === 1 ? 'ล่าง' : 'บน'})
          </span>

          <span
            className={`border px-2 py-0.5 text-[11px] font-bold rounded-[2px] ${typeInfo.badgeClass}`}
          >
            {typeInfo.th}
          </span>

          {pallet.hasNextCycleItems && (
            <span className="inline-flex items-center gap-1 border border-amber-400 bg-[#fffbe6] px-2 py-0.5 text-[11px] font-bold text-amber-900 rounded-[2px]">
              <Sparkles className="h-3 w-3 text-amber-600" />
              Next Cycle
            </span>
          )}
        </div>

        {/* View Mode Toggles */}
        <div className="inline-flex items-center gap-0.5 border border-[#9ab6d8] bg-white p-0.5 rounded-[2px]">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
              viewMode === 'split'
                ? 'bg-[#1a5eb8] text-white'
                : 'text-[#153e75] hover:bg-[#e8f1fb]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>3D + 2D</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
              viewMode === '3d'
                ? 'bg-[#1a5eb8] text-white'
                : 'text-[#153e75] hover:bg-[#e8f1fb]'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>3D Full</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-[2px] cursor-pointer ${
              viewMode === '2d'
                ? 'bg-[#1a5eb8] text-white'
                : 'text-[#153e75] hover:bg-[#e8f1fb]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>2D Map</span>
          </button>
        </div>
      </div>

      {/* Dense ERP Metadata Strip */}
      <div className="grid grid-cols-2 gap-2 border-b border-[#b8cce4] bg-[#f4f8fc] p-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Position
          </div>
          <div className="font-mono text-xs font-bold text-[#153e75]">
            T{pallet.truckNumber} • B#{pallet.bayNumber} • Tier {pallet.tier}
          </div>
        </div>

        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
            <span>Net Height</span>
            <span className="font-mono text-[#1a5eb8]">
              {pallet.heightUtilizationPct.toFixed(0)}%
            </span>
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.usedHeight.toFixed(2)} / {PALLET_NET_HEIGHT.toFixed(2)}m
          </div>
        </div>

        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Total (+0.13m Base)
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.totalHeightWithBase.toFixed(2)} /{' '}
            {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m
          </div>
        </div>

        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Volume Util.
          </div>
          <div className="font-mono text-xs font-bold text-[#153e75]">
            {pallet.volumeUtilizationPct.toFixed(1)}%
          </div>
        </div>

        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Avg Layer Area
          </div>
          <div className="font-mono text-xs font-bold text-[#153e75]">
            {avgAreaUtilizationPct.toFixed(1)}%
          </div>
        </div>

        <div className="border border-[#b8cce4] bg-white px-2.5 py-1.5 rounded-[2px]">
          <div className="text-[10px] font-semibold text-slate-500">
            Boxes / Layers
          </div>
          <div className="font-mono text-xs font-bold text-slate-900">
            {pallet.boxCount} boxes / {pallet.layers.length}L
          </div>
        </div>
      </div>

      {/* 3D & 2D Views */}
      <div className="p-3">
        {viewMode === 'split' && typeof activeLayerTab === 'number' && (
          <div className="mb-2.5 flex items-center justify-between border border-[#b8cce4] bg-[#f4f8fc] px-2.5 py-1 text-[11px] text-[#153e75] rounded-[2px]">
            <span className="inline-flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5" />
              Active 2D: <strong>Layer {activeLayerTab + 1}</strong>
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold">
              <input
                type="checkbox"
                checked={syncLayerHighlight}
                onChange={(e) => setSyncLayerHighlight(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1a5eb8]"
              />
              Highlight Layer in 3D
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
              appearanceStore={appearanceStore}
              highlightedLayerIndex={highlightedLayerFor3D}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
              compact={viewMode === 'split'}
            />
          )}

          {(viewMode === 'split' || viewMode === '2d') && (
            <Pallet2DLayerView
              pallet={pallet}
              appearanceStore={appearanceStore}
              activeLayerIndex={activeLayerTab}
              onLayerChange={(next) => setActiveLayerTab(next)}
              selectedBoxId={selectedBox?.id ?? null}
              onSelectBox={setSelectedBox}
            />
          )}
        </div>

        {/* Dense ERP Layer Stack Breakdown Table */}
        <div className="erp-panel mt-3 overflow-hidden">
          <div className="erp-panel-header flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[#153e75]" />
            <span>Layer Stack Breakdown (Top → Base)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Layer</th>
                  <th>Stack Role</th>
                  <th>Z Range (Net / Floor)</th>
                  <th className="text-right">Height</th>
                  <th>Containers</th>
                  <th className="text-right">Area %</th>
                </tr>
              </thead>
              <tbody>
                {layersTopToBottom.map((layer) => {
                  const isFragile = layer.categoryGroup === 'FRAGILE';
                  const isActive = activeLayerTab === layer.layerIndex;
                  const categoryCounts = layer.boxes.reduce<
                    Partial<Record<BoxCategory, number>>
                  >((acc, b) => {
                    acc[b.category] = (acc[b.category] ?? 0) + 1;
                    return acc;
                  }, {});
                  const nextCycleCount = layer.boxes.filter(
                    (b) => b.fromNextCycle,
                  ).length;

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
                        isActive ? '!bg-[#dceafb]' : ''
                      }`}
                    >
                      <td className="font-mono font-bold text-[#153e75] whitespace-nowrap">
                        L{layer.layerIndex + 1}
                        {layer.layerIndex === pallet.layers.length - 1 && (
                          <span className="ml-1 border border-[#9ab6d8] bg-[#e8f1fb] px-1 text-[9px] font-bold">
                            TOP
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[11px] font-semibold rounded-[2px] ${
                            isFragile
                              ? 'border-[#e6cb7a] bg-[#fffbe6] text-[#5c4500]'
                              : 'border-[#b8cce4] bg-[#eef4fb] text-[#153e75]'
                          }`}
                        >
                          {isFragile ? (
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                          ) : (
                            <ShieldCheck className="h-3 w-3 text-[#153e75]" />
                          )}
                          {isFragile ? 'Top-Only (ห้ามซ้อน)' : 'TP-Box Base'}
                        </span>
                      </td>

                      <td className="font-mono whitespace-nowrap">
                        {layer.zStart.toFixed(2)}–
                        {(layer.zStart + layer.height).toFixed(2)}m
                        <span className="ml-1 text-slate-500">
                          (
                          {(PALLET_BASE_HEIGHT + layer.zStart).toFixed(2)}–
                          {(
                            PALLET_BASE_HEIGHT +
                            layer.zStart +
                            layer.height
                          ).toFixed(2)}
                          m)
                        </span>
                      </td>

                      <td className="text-right font-mono font-semibold whitespace-nowrap">
                        {layer.height.toFixed(2)}m
                      </td>

                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-semibold">
                            {layer.boxes.length}:
                          </span>
                          {(
                            Object.entries(categoryCounts) as [
                              BoxCategory,
                              number,
                            ][]
                          ).map(([cat, count]) => (
                            <span
                              key={cat}
                              className={`border px-1.5 py-0.5 text-[10px] font-bold rounded-[2px] ${BOX_CATEGORY_META[cat].badgeClass}`}
                            >
                              {BOX_CATEGORY_META[cat].shortLabel} ×{count}
                            </span>
                          ))}
                          {nextCycleCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 border border-amber-400 bg-[#fffbe6] px-1.5 py-0.5 text-[10px] font-bold text-amber-900 rounded-[2px]">
                              <Sparkles className="h-2.5 w-2.5" />
                              Next ×{nextCycleCount}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="text-right font-mono font-bold text-[#153e75] whitespace-nowrap">
                        {layer.areaUtilizationPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}

                <tr className="!bg-[#fdf6e7] text-amber-950">
                  <td className="font-mono font-bold whitespace-nowrap">BASE</td>
                  <td className="font-semibold whitespace-nowrap">
                    Pallet Deck ({PALLET_WIDTH.toFixed(2)}×
                    {PALLET_LENGTH.toFixed(2)}m)
                  </td>
                  <td className="font-mono whitespace-nowrap">
                    0.00–{PALLET_BASE_HEIGHT.toFixed(2)}m
                  </td>
                  <td className="text-right font-mono font-semibold whitespace-nowrap">
                    {PALLET_BASE_HEIGHT.toFixed(2)}m
                  </td>
                  <td>4-Way Industrial Pallet Base</td>
                  <td className="text-right font-mono">100.0%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
