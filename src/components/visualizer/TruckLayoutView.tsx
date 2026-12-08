import React from 'react';
import {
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
  PalletPlan,
  PalletType,
  TRUCK_FLOOR_BAYS,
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
    shortEn: string;
  }
> = {
  MIXED: {
    cardBg: 'bg-[#edf4fc] hover:bg-[#dceafb]',
    cardBorder: 'border-[#5a8fd0]',
    barColor: 'bg-[#1a5eb8]',
    tagBg: 'bg-[#1a5eb8] text-white',
    shortEn: 'MIX',
  },
  BLACK_ONLY: {
    cardBg: 'bg-[#363b42] hover:bg-[#2a2e34] text-white',
    cardBorder: 'border-[#1f2227]',
    barColor: 'bg-sky-400',
    tagBg: 'bg-[#111317] text-slate-100',
    shortEn: 'TP',
  },
  TOP_ONLY: {
    cardBg: 'bg-[#fdf6e7] hover:bg-[#faeccb]',
    cardBorder: 'border-[#c6923a]',
    barColor: 'bg-[#b4741a]',
    tagBg: 'bg-[#9a5f10] text-white',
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

  const renderTierGrid = (
    truckNum: number,
    tier: 1 | 2,
    tierPallets: PalletPlan[],
  ) => {
    const byBay = new Map<number, PalletPlan>();
    for (const p of tierPallets) {
      byBay.set(p.bayNumber, p);
    }

    return (
      <div className="border border-[#b8cce4] bg-[#f8fbfe] rounded-[2px] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#b8cce4] bg-[#dce9f9] px-2.5 py-1.5 text-[11px] font-bold text-[#153e75]">
          <span>
            {tier === 1
              ? 'ชั้นล่าง — Tier 1 (Bay 1–10)'
              : 'ชั้นบน — Tier 2 (Bay 1–10)'}
          </span>
          <span className="font-mono">
            {tierPallets.length}/{TRUCK_FLOOR_BAYS}
          </span>
        </div>

        <div className="p-2">
          <div className="flex items-stretch gap-1">
            {/* Compact CAB indicator */}
            <div className="flex w-10 shrink-0 flex-col items-center justify-center border border-[#7c9ec8] bg-[#1e3a5f] text-[9px] font-bold text-white rounded-[2px]">
              <Truck className="h-3.5 w-3.5 text-sky-300 mb-0.5" />
              <span>CAB</span>
            </div>

            {/* 2 rows x 5 columns = 10 Bays */}
            <div className="flex-1 space-y-1">
              <div className="grid grid-cols-5 gap-1">
                {[1, 2, 3, 4, 5].map((col) => (
                  <div
                    key={col}
                    className="text-center font-mono text-[10px] font-semibold text-slate-500"
                  >
                    C{col}
                  </div>
                ))}
              </div>

              {[0, 1].map((rowIdx) => (
                <div key={rowIdx} className="grid grid-cols-5 gap-1">
                  {[0, 1, 2, 3, 4].map((colIdx) => {
                    const bayNum = colIdx * 2 + rowIdx + 1; // 1..10
                    const pallet = byBay.get(bayNum) ?? null;

                    if (!pallet) {
                      return (
                        <div
                          key={`empty-t${tier}-b${bayNum}`}
                          className="flex h-[74px] flex-col items-center justify-center border border-dashed border-[#b8cce4] bg-white text-slate-400 rounded-[2px] select-none"
                          title={`Truck #${truckNum} • Tier ${tier} • Bay #${bayNum} (Empty)`}
                        >
                          <span className="font-mono text-[10px] font-semibold">
                            B{bayNum}
                          </span>
                          <span className="text-[9px]">ว่าง</span>
                        </div>
                      );
                    }

                    const style = PALLET_TYPE_STYLES[pallet.palletType];
                    const isSelected =
                      selectedPalletNumber === pallet.palletNumber;
                    const isDarkCard = pallet.palletType === 'BLACK_ONLY';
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
                        onClick={() => onSelectPallet(pallet.palletNumber)}
                        title={`P#${pallet.palletNumber} • Bay #${pallet.bayNumber} • Tier ${pallet.tier} • ${pallet.totalHeightWithBase.toFixed(2)}m / ${PALLET_MAX_TOTAL_HEIGHT}m`}
                        className={`relative flex h-[74px] flex-col justify-between border p-1.5 text-left transition-all cursor-pointer rounded-[2px] ${style.cardBg} ${
                          isSelected
                            ? 'border-[#0284c7] ring-2 ring-[#38bdf8] z-10'
                            : pallet.hasNextCycleItems
                              ? 'border-amber-500 ring-1 ring-amber-300'
                              : style.cardBorder
                        }`}
                      >
                        <div className="flex items-center justify-between gap-0.5">
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              isDarkCard ? 'text-white' : 'text-[#153e75]'
                            }`}
                          >
                            P{pallet.palletNumber}
                            <span className="ml-0.5 text-[9px] opacity-75">
                              /B{bayNum}
                            </span>
                          </span>
                          {pallet.hasNextCycleItems ? (
                            <Sparkles className="h-3 w-3 text-amber-400 shrink-0" />
                          ) : (
                            <span
                              className={`px-1 py-0.5 text-[8px] leading-none font-bold rounded-[2px] ${style.tagBg}`}
                            >
                              {style.shortEn}
                            </span>
                          )}
                        </div>

                        <div
                          className={`flex items-center justify-between text-[10px] ${
                            isDarkCard ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          <span className="inline-flex items-center gap-0.5">
                            <Layers className="h-2.5 w-2.5" />
                            {pallet.layers.length}L
                            {hasCustomPhoto && (
                              <ImageIcon className="ml-0.5 h-2.5 w-2.5 text-sky-500" />
                            )}
                          </span>
                          <span className="font-mono font-semibold">
                            {pallet.totalHeightWithBase.toFixed(2)}m
                          </span>
                        </div>

                        <div
                          className={`h-1.5 w-full overflow-hidden rounded-[1px] ${
                            isDarkCard ? 'bg-slate-600' : 'bg-[#d7e5f5]'
                          }`}
                        >
                          <div
                            className={`h-full ${style.barColor}`}
                            style={{ width: `${heightPct}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Compact REAR indicator */}
            <div className="flex w-8 shrink-0 items-center justify-center border border-[#d6b872] bg-[#fffbe6] text-[9px] font-bold text-[#7a5800] rounded-[2px]">
              REAR
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="erp-panel overflow-hidden">
      {/* ERP Header + Compact Legend */}
      <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-[#153e75]" />
          <span>2D Truck Floor Map — 10 Bays × 2 Tiers (20 Pallets/Truck)</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-normal">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 border border-[#5a8fd0] bg-[#edf4fc]" />
            MIX
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 border border-[#1f2227] bg-[#363b42]" />
            TP-Box
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 border border-[#c6923a] bg-[#fdf6e7]" />
            TOP
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
            <Sparkles className="h-3 w-3" />
            Next
          </span>
        </div>
      </div>

      {/* Truck 2-Tier Grids */}
      <div className="divide-y divide-[#b8cce4] p-3 space-y-4">
        {truckNumbers.map((truckNum) => {
          const truckPallets = pallets.filter((p) => p.truckNumber === truckNum);
          const tier1 = truckPallets.filter((p) => p.tier === 1);
          const tier2 = truckPallets.filter((p) => p.tier === 2);
          const slotPct = Math.round(
            (truckPallets.length / TRUCK_MAX_PALLETS) * 100,
          );
          const totalBoxes = truckPallets.reduce((s, p) => s + p.boxCount, 0);

          return (
            <div key={truckNum} className="pt-2 first:pt-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-2">
                  <span className="bg-[#1a5eb8] px-2 py-0.5 font-mono text-[11px] font-bold text-white rounded-[2px]">
                    Truck #{truckNum}
                  </span>
                  <span className="font-mono font-bold text-[#153e75]">
                    {truckPallets.length}/{TRUCK_MAX_PALLETS} Pallets ({slotPct}%)
                  </span>
                  <span className="text-slate-400">|</span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Package className="h-3.5 w-3.5" />
                    {totalBoxes} boxes
                  </span>
                </div>
                <span
                  className={`border px-2 py-0.5 text-[11px] font-bold rounded-[2px] ${
                    slotPct >= 90
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                      : 'border-amber-400 bg-[#fffbe6] text-amber-900'
                  }`}
                >
                  {slotPct >= 90 ? 'Optimal ≥ 90%' : 'Under 90%'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {renderTierGrid(truckNum, 1, tier1)}
                {renderTierGrid(truckNum, 2, tier2)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
