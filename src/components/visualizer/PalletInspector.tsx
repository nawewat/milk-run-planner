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
    th: 'พาเลทผสม (BLACK + ชั้นบน)',
    en: 'MIXED',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  BLACK_ONLY: {
    th: 'กล่องดำล้วน (รับน้ำหนัก)',
    en: 'BLACK_ONLY',
    badgeClass: 'bg-slate-800 text-white border-slate-900',
  },
  TOP_ONLY: {
    th: 'ชั้นบนเท่านั้น (CB1/กล่องสี)',
    en: 'TOP_ONLY',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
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
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
        <Package className="mx-auto mb-2 h-8 w-8 text-slate-300" />
        <p className="text-sm font-semibold text-slate-700">
          ยังไม่ได้เลือกพาเลทสำหรับตรวจสอบ
        </p>
        <p className="mt-1 text-xs text-slate-500">
          คลิกที่พาเลทบนผังรถบรรทุกด้านบน หรือเพิ่มรายการกล่องเพื่อเริ่มจำลองการจัดเรียง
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
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Top Bar: Pallet Navigation + View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-slate-800 p-1 border border-slate-700">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() =>
                hasPrev && onSelectPallet(allPallets[currentIdx - 1].palletNumber)
              }
              className="rounded-md p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed"
              title="พาเลทก่อนหน้า"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <select
              aria-label="Select Pallet"
              value={pallet.palletNumber}
              onChange={(e) => onSelectPallet(Number(e.target.value))}
              className="bg-transparent px-2 py-0.5 text-xs font-bold text-white focus:outline-none cursor-pointer"
            >
              {allPallets.map((p) => (
                <option
                  key={p.palletNumber}
                  value={p.palletNumber}
                  className="bg-slate-900 text-white"
                >
                  Pallet #{p.palletNumber} (Truck #{p.truckNumber} •{' '}
                  {p.palletType})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!hasNext}
              onClick={() =>
                hasNext && onSelectPallet(allPallets[currentIdx + 1].palletNumber)
              }
              className="rounded-md p-1 text-slate-200 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed"
              title="พาเลทถัดไป"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${typeInfo.badgeClass}`}
          >
            {typeInfo.th}
          </span>

          {pallet.hasNextCycleItems && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/50 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
              <Sparkles className="h-3 w-3" />
              มีสินค้าดึงรอบถัดไป
            </span>
          )}
        </div>

        {/* View Mode Toggles */}
        <div className="inline-flex items-center rounded-lg bg-slate-800 p-1 border border-slate-700">
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === 'split'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Side-by-Side (3D + 2D)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '3d'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>3D Full</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              viewMode === '2d'
                ? 'bg-sky-500 text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>2D Blueprint</span>
          </button>
        </div>
      </div>

      {/* Metadata KPI Strip */}
      <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Pallet / Truck
          </div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
            P{pallet.palletNumber}{' '}
            <span className="text-xs font-semibold text-slate-500">
              / Truck #{pallet.truckNumber}
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Net Height</span>
            <span className="font-mono text-indigo-700">
              {pallet.heightUtilizationPct.toFixed(0)}%
            </span>
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
            {pallet.usedHeight.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {PALLET_NET_HEIGHT.toFixed(2)}m
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600"
              style={{
                width: `${Math.min(100, Math.max(0, pallet.heightUtilizationPct))}%`,
              }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Total Height (+0.13m Base)
          </div>
          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
            {pallet.totalHeightWithBase.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-emerald-700 font-medium">
            {pallet.totalHeightWithBase <= PALLET_MAX_TOTAL_HEIGHT + 1e-4
              ? '✓ ผ่านเกณฑ์ ≤ 1.23m'
              : '⚠ เกิน 1.23m'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Volume Utilization
          </div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
            {pallet.volumeUtilizationPct.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            ปริมาตรสุทธิ {PALLET_WIDTH}×{PALLET_LENGTH}×{PALLET_NET_HEIGHT}m
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Avg Layer Area
          </div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
            {avgAreaUtilizationPct.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            เฉลี่ยพื้นที่หน้าตัด {pallet.layers.length} ชั้น
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Total Boxes / Layers
          </div>
          <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
            {pallet.boxCount}{' '}
            <span className="text-xs font-semibold text-slate-500">
              กล่อง / {pallet.layers.length} ชั้น
            </span>
          </div>
        </div>
      </div>

      {/* Main 3D / 2D Viewer Canvas Area */}
      <div className="p-4">
        {/* Optional Layer Focus Sync Control in Split Mode */}
        {viewMode === 'split' && typeof activeLayerTab === 'number' && (
          <div className="mb-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Ruler className="h-3.5 w-3.5 text-slate-500" />
              กำลังดู <strong>Layer {activeLayerTab + 1}</strong> ในผัง 2D
            </span>
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={syncLayerHighlight}
                onChange={(e) => setSyncLayerHighlight(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
              />
              ไฮไลต์เฉพาะชั้นนี้ในมุมมอง 3D
            </label>
          </div>
        )}

        <div
          className={
            viewMode === 'split'
              ? 'grid grid-cols-1 gap-4 xl:grid-cols-2'
              : 'grid grid-cols-1 gap-4'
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

        {/* Layer Stack Breakdown Table */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-slate-700" />
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                ตารางโครงสร้างชั้นวางซ้อน (Layer Stack Breakdown — บนลงล่าง)
              </h4>
            </div>
            <span className="text-[11px] text-slate-500">
              คลิกที่แถวเพื่อเปิดแบบ 2D ของชั้นนั้น
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2 text-left font-semibold">ชั้น</th>
                  <th className="px-3.5 py-2 text-left font-semibold">
                    ประเภทชั้น / กฎการซ้อน
                  </th>
                  <th className="px-3.5 py-2 text-left font-semibold">
                    ระดับความสูง (Net / รวมฐาน)
                  </th>
                  <th className="px-3.5 py-2 text-right font-semibold">
                    ความสูงชั้น
                  </th>
                  <th className="px-3.5 py-2 text-left font-semibold">
                    กล่องในชั้น (Categories)
                  </th>
                  <th className="px-3.5 py-2 text-right font-semibold">
                    Area Util.
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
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
                      className={`cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-indigo-50/80'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        Layer {layer.layerIndex + 1}
                        {layer.layerIndex === pallet.layers.length - 1 && (
                          <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            TOP
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            isFragile
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-slate-300 bg-slate-100 text-slate-800'
                          }`}
                        >
                          {isFragile ? (
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                          ) : (
                            <ShieldCheck className="h-3 w-3 text-slate-700" />
                          )}
                          {isFragile
                            ? 'ชั้นบนสุด (ห้ามวางซ้อนทับ: CB1/กล่องสี)'
                            : 'ชั้นกล่องดำ (ฐานรับน้ำหนัก)'}
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                        {layer.zStart.toFixed(2)}–
                        {(layer.zStart + layer.height).toFixed(2)}m
                        <span className="ml-1.5 text-slate-400">
                          (จากพื้น {(PALLET_BASE_HEIGHT + layer.zStart).toFixed(2)}
                          –
                          {(
                            PALLET_BASE_HEIGHT +
                            layer.zStart +
                            layer.height
                          ).toFixed(2)}
                          m)
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {layer.height.toFixed(2)}m
                      </td>

                      <td className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-800">
                            {layer.boxes.length} กล่อง:
                          </span>
                          {(
                            Object.entries(categoryCounts) as [
                              BoxCategory,
                              number,
                            ][]
                          ).map(([cat, count]) => (
                            <span
                              key={cat}
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${BOX_CATEGORY_META[cat].badgeClass}`}
                            >
                              {cat} ×{count}
                            </span>
                          ))}
                          {nextCycleCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              <Sparkles className="h-2.5 w-2.5" />
                              Next ×{nextCycleCount}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {layer.areaUtilizationPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}

                {/* Pallet Base Row */}
                <tr className="bg-amber-50/40 text-amber-950">
                  <td className="px-3.5 py-2 font-mono font-bold whitespace-nowrap">
                    BASE
                  </td>
                  <td className="px-3.5 py-2 font-medium whitespace-nowrap">
                    ฐานพาเลทมาตรฐาน ({PALLET_WIDTH.toFixed(2)} ×{' '}
                    {PALLET_LENGTH.toFixed(2)}m)
                  </td>
                  <td className="px-3.5 py-2 font-mono whitespace-nowrap">
                    0.00–{PALLET_BASE_HEIGHT.toFixed(2)}m (พื้นรถบรรทุก)
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono font-semibold whitespace-nowrap">
                    {PALLET_BASE_HEIGHT.toFixed(2)}m
                  </td>
                  <td className="px-3.5 py-2 text-amber-800">
                    Wooden / Industrial Plastic Deck
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-amber-800">
                    100.0%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
