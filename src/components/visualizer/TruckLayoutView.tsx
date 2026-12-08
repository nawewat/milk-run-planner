import React from 'react';
import {
  ArrowRight,
  Image as ImageIcon,
  Layers,
  Package,
  Sparkles,
  Truck,
} from 'lucide-react';
import type { BoxAppearanceStore } from '../../types/appearance';
import { resolveBoxAppearance } from '../../types/appearance';
import {
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PalletPlan,
  PalletType,
  TRUCK_MAX_PALLETS,
} from '../../types/milkrun';

export interface TruckLayoutViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  appearanceStore?: BoxAppearanceStore;
}

const PALLET_TYPE_STYLES: Record<
  PalletType,
  {
    cardBg: string;
    cardBorder: string;
    barColor: string;
    tagBg: string;
    shortTh: string;
    shortEn: string;
  }
> = {
  MIXED: {
    cardBg: 'bg-indigo-50/95 hover:bg-indigo-100/90',
    cardBorder: 'border-indigo-400',
    barColor: 'bg-indigo-600',
    tagBg: 'bg-indigo-700 text-white',
    shortTh: 'ผสม',
    shortEn: 'MIX',
  },
  BLACK_ONLY: {
    cardBg: 'bg-slate-800 hover:bg-slate-700 text-white',
    cardBorder: 'border-slate-900',
    barColor: 'bg-sky-400',
    tagBg: 'bg-slate-950 text-slate-100',
    shortTh: 'ดำล้วน',
    shortEn: 'BLK',
  },
  TOP_ONLY: {
    cardBg: 'bg-amber-50 hover:bg-amber-100/90',
    cardBorder: 'border-amber-400',
    barColor: 'bg-amber-600',
    tagBg: 'bg-amber-700 text-white',
    shortTh: 'บนเท่านั้น',
    shortEn: 'TOP',
  },
};

export const TruckLayoutView: React.FC<TruckLayoutViewProps> = ({
  pallets,
  trucksUsed,
  selectedPalletNumber,
  onSelectPallet,
  appearanceStore,
}) => {
  const truckCount = Math.max(1, trucksUsed);
  const truckNumbers = Array.from({ length: truckCount }, (_, i) => i + 1);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Header + Color Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 border border-sky-400/30">
            <Truck className="h-4.5 w-4.5" />
          </span>
          <div>
            <h3 className="text-sm font-bold tracking-tight">
              ผังการจัดเรียงพาเลทบนรถบรรทุก (Truck 20-Pallet Floor Plan)
            </h3>
            <p className="text-[11px] text-slate-300">
              1 คัน = 2 แถว × 10 ช่อง (20 Pallets, วางชั้นเดียว Single-Tier) •
              คลิกที่พาเลทเพื่อตรวจสอบแบบ 3D / 2D
            </p>
          </div>
        </div>

        {/* Legend Pills */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500 border border-indigo-200" />
            ผสม (BLACK + Top)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-700 border border-slate-400" />
            กล่องดำล้วน (Black-Only)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500 border border-amber-200" />
            ชั้นบนเท่านั้น (CB1/สี)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-400/20 px-2 py-1 text-amber-200 border border-amber-400/40">
            <Sparkles className="h-3 w-3 text-amber-300" />
            มีสินค้าดึงรอบถัดไป (Next Cycle)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1 text-slate-300">
            <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-400" />
            ช่องว่าง (Empty)
          </span>
        </div>
      </div>

      {/* Truck Cards */}
      <div className="divide-y divide-slate-200 p-4 space-y-5">
        {truckNumbers.map((truckNum) => {
          const truckPallets = pallets
            .filter((p) => p.truckNumber === truckNum)
            .sort((a, b) => a.palletNumber - b.palletNumber);

          const slotPct = Math.round(
            (truckPallets.length / TRUCK_MAX_PALLETS) * 100,
          );
          const avgHeightPct =
            truckPallets.length > 0
              ? Math.round(
                  truckPallets.reduce((s, p) => s + p.heightUtilizationPct, 0) /
                    truckPallets.length,
                )
              : 0;
          const totalBoxesOnTruck = truckPallets.reduce(
            (s, p) => s + p.boxCount,
            0,
          );
          const nextCyclePalletCount = truckPallets.filter(
            (p) => p.hasNextCycleItems,
          ).length;

          return (
            <div key={truckNum} className="pt-1 first:pt-0">
              {/* Truck Subheader */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                    Truck #{truckNum}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    {truckPallets.length} / {TRUCK_MAX_PALLETS} Pallets (
                    {slotPct}%)
                  </span>
                  <span className="text-xs text-slate-400">•</span>
                  <span className="text-xs text-slate-600">
                    Avg Height: <strong>{avgHeightPct}%</strong>
                  </span>
                  <span className="text-xs text-slate-400">•</span>
                  <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                    <Package className="h-3.5 w-3.5 text-slate-500" />
                    {totalBoxesOnTruck} กล่อง
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {nextCyclePalletCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <Sparkles className="h-3 w-3" />
                      {nextCyclePalletCount} Pallets มีสินค้า Next Cycle
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      slotPct >= 90
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}
                  >
                    {slotPct >= 90 ? 'เต็มประสิทธิภาพ' : 'ยังมีช่องว่าง'}
                  </span>
                </div>
              </div>

              {/* Scrollable Truck Floor Plan Diagram */}
              <div className="overflow-x-auto pb-1">
                <div className="flex min-w-[880px] items-stretch gap-0">
                  {/* Truck Cab (Left / Front) */}
                  <div className="relative flex w-24 shrink-0 flex-col items-center justify-between rounded-l-3xl border-2 border-r-0 border-slate-700 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-900 p-2.5 text-white shadow-inner">
                    <div className="text-[10px] font-bold tracking-wider text-sky-300 uppercase">
                      FRONT
                    </div>
                    {/* Windshield graphic */}
                    <div className="my-1 flex w-full flex-col items-center gap-1.5">
                      <div className="h-14 w-10 rounded-l-xl border-2 border-sky-300/60 bg-sky-900/60 flex items-center justify-center">
                        <Truck className="h-5 w-5 text-sky-300" />
                      </div>
                      <span className="text-[10px] font-bold text-slate-200">
                        หัวรถ (CAB)
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 text-[9px] text-slate-400">
                      <span>Bay 1</span>
                      <ArrowRight className="h-2.5 w-2.5" />
                    </div>
                  </div>

                  {/* Cargo Bay (2 Rows x 10 Columns = 20 Single-Tier Slots) */}
                  <div className="flex-1 border-y-2 border-x-2 border-slate-700 bg-slate-100 p-2.5">
                    {/* Column Bay Header (Bay 1 .. Bay 10) */}
                    <div className="mb-1.5 grid grid-cols-10 gap-1.5 px-0.5">
                      {Array.from({ length: 10 }, (_, col) => (
                        <div
                          key={col}
                          className="text-center font-mono text-[10px] font-semibold text-slate-500"
                        >
                          Bay {col + 1}
                        </div>
                      ))}
                    </div>

                    {/* 2 Rows */}
                    <div className="space-y-1.5">
                      {[0, 1].map((rowIdx) => (
                        <div key={rowIdx} className="grid grid-cols-10 gap-1.5">
                          {Array.from({ length: 10 }, (_, colIdx) => {
                            // Sequential loading order: Bay 1 = slots 0,1; Bay 2 = slots 2,3 ...
                            const slotIndex = colIdx * 2 + rowIdx;
                            const pallet = truckPallets[slotIndex] ?? null;

                            if (!pallet) {
                              return (
                                <div
                                  key={`empty-${slotIndex}`}
                                  className="flex h-24 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-white/60 text-slate-400 select-none"
                                  title={`Truck #${truckNum} • Slot ${slotIndex + 1} (ว่าง)`}
                                >
                                  <span className="font-mono text-[10px] font-semibold">
                                    S{slotIndex + 1}
                                  </span>
                                  <span className="mt-0.5 text-[10px]">
                                    ว่าง
                                  </span>
                                </div>
                              );
                            }

                            const style = PALLET_TYPE_STYLES[pallet.palletType];
                            const isSelected =
                              selectedPalletNumber === pallet.palletNumber;
                            const isDarkCard =
                              pallet.palletType === 'BLACK_ONLY';
                            const heightPct = Math.min(
                              100,
                              Math.max(0, Math.round(pallet.heightUtilizationPct)),
                            );
                            const hasCustomPhoto = appearanceStore
                              ? pallet.layers.some((layer) =>
                                  layer.boxes.some((box) => {
                                    const app = resolveBoxAppearance(
                                      box.category,
                                      box.sku,
                                      appearanceStore,
                                    );
                                    return Boolean(
                                      app.frontImageUrl || app.sideImageUrl,
                                    );
                                  }),
                                )
                              : false;

                            return (
                              <button
                                key={pallet.palletNumber}
                                type="button"
                                onClick={() =>
                                  onSelectPallet(pallet.palletNumber)
                                }
                                title={`Pallet #${pallet.palletNumber} (${pallet.palletType}) • Height ${pallet.totalHeightWithBase.toFixed(2)}m / ${PALLET_MAX_TOTAL_HEIGHT}m (${heightPct}%) • ${pallet.boxCount} boxes`}
                                className={`group relative flex h-24 flex-col justify-between rounded-lg border-2 p-1.5 text-left transition-all cursor-pointer ${style.cardBg} ${
                                  isSelected
                                    ? 'border-sky-500 ring-2 ring-sky-400 ring-offset-1 shadow-md -translate-y-0.5 z-10'
                                    : pallet.hasNextCycleItems
                                      ? 'border-amber-500 ring-1 ring-amber-300'
                                      : style.cardBorder
                                }`}
                              >
                                {/* Top Row: Pallet # + Next Cycle Star */}
                                <div className="flex items-center justify-between gap-0.5">
                                  <span
                                    className={`font-mono text-xs font-extrabold ${
                                      isDarkCard
                                        ? 'text-white'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    P{pallet.palletNumber}
                                  </span>
                                  {pallet.hasNextCycleItems ? (
                                    <span
                                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-xs"
                                      title="มีสินค้าดึงจากรอบถัดไป (Next Cycle)"
                                    >
                                      <Sparkles className="h-2.5 w-2.5" />
                                    </span>
                                  ) : (
                                    <span
                                      className={`rounded px-1 py-0.5 text-[9px] leading-none font-bold ${style.tagBg}`}
                                    >
                                      {style.shortEn}
                                    </span>
                                  )}
                                </div>

                                {/* Middle Info: Layers & Boxes */}
                                <div
                                  className={`flex items-center justify-between text-[10px] ${
                                    isDarkCard
                                      ? 'text-slate-300'
                                      : 'text-slate-600'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-0.5">
                                    <Layers className="h-2.5 w-2.5" />
                                    {pallet.layers.length}L
                                    {hasCustomPhoto && (
                                      <ImageIcon
                                        className="ml-0.5 h-2.5 w-2.5 text-sky-500"
                                        aria-label="Custom box photo active"
                                      />
                                    )}
                                  </span>
                                  <span className="font-mono font-semibold">
                                    {pallet.totalHeightWithBase.toFixed(2)}m
                                  </span>
                                </div>

                                {/* Bottom Height Fill Bar */}
                                <div>
                                  <div
                                    className={`mb-0.5 flex items-center justify-between text-[9px] font-mono ${
                                      isDarkCard
                                        ? 'text-slate-300'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    <span>H</span>
                                    <span className="font-bold">
                                      {heightPct}%
                                    </span>
                                  </div>
                                  <div
                                    className={`h-1.5 w-full overflow-hidden rounded-full ${
                                      isDarkCard
                                        ? 'bg-slate-600'
                                        : 'bg-slate-200'
                                    }`}
                                  >
                                    <div
                                      className={`h-full rounded-full transition-all ${style.barColor}`}
                                      style={{ width: `${heightPct}%` }}
                                    />
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>

                    {/* Floor Footer Scale */}
                    <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500 px-0.5">
                      <span>Row A (ด้านซ้าย) / Row B (ด้านขวา)</span>
                      <span>
                        ความสูงสุทธิสูงสุด {PALLET_NET_HEIGHT.toFixed(2)}m
                        (รวมฐาน {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)}m) •
                        วางชั้นเดียว
                      </span>
                    </div>
                  </div>

                  {/* Rear Loading Door (Right) */}
                  <div className="flex w-16 shrink-0 flex-col items-center justify-between rounded-r-xl border-2 border-l-0 border-slate-700 bg-amber-50/90 p-2 text-slate-800">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-amber-800">
                      REAR
                    </span>
                    <div className="flex flex-col items-center gap-1 text-center">
                      <div className="h-12 w-1.5 rounded-full bg-amber-500/80" />
                      <span className="text-[10px] font-bold leading-tight text-slate-700">
                        ประตูท้าย
                      </span>
                    </div>
                    <span className="text-[9px] font-semibold text-amber-700">
                      LOAD
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
