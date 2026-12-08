import React, { useMemo } from 'react';
import {
  ArrowRightLeft,
  Layers,
  Lock,
  Package,
  Truck,
} from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import { createT } from '../../i18n/translations';
import type { PalletPlan, PalletSettings } from '../../types/milkrun';
import { getMaxPalletsPerTruck } from '../../types/milkrun';

export interface TruckLayoutViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  settings: PalletSettings;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  lang: Lang;
}

function getPalletPrimaryColor(pallet: PalletPlan): string {
  for (const layer of pallet.layers) {
    if (layer.boxes.length > 0) {
      return layer.boxes[0].color;
    }
  }
  return '#475569';
}

export const TruckLayoutView: React.FC<TruckLayoutViewProps> = ({
  pallets,
  trucksUsed,
  settings,
  selectedPalletNumber,
  onSelectPallet,
  lang,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
  const truckCount = Math.max(1, trucksUsed);
  const floorBays = Math.max(1, Math.floor(settings.floorBays));
  const tiers = Math.max(1, Math.floor(settings.palletTiers));
  const bayCols = Math.max(1, Math.ceil(floorBays / 2));
  const maxPalletsPerTruck = getMaxPalletsPerTruck(settings);

  const truckNumbers = Array.from({ length: truckCount }, (_, i) => i + 1);
  const tierNumbers = Array.from({ length: tiers }, (_, i) => i + 1);
  const colIndices = Array.from({ length: bayCols }, (_, i) => i);

  const renderTierGrid = (
    truckNum: number,
    tier: number,
    truckPallets: PalletPlan[],
  ) => {
    const byBay = new Map<number, PalletPlan>();
    const lowerNoStackBays = new Set<number>();

    for (const p of truckPallets) {
      if (p.tier === tier) {
        byBay.set(p.bayNumber, p);
      }
      if (p.tier < tier && p.noPalletStack) {
        lowerNoStackBays.add(p.bayNumber);
      }
    }

    const tierCount = byBay.size;
    const tierTitle =
      tier === 1
        ? t('lowerTier')
        : tier === 2
          ? t('upperTier')
          : `${t('tierLabel')} ${tier}`;

    return (
      <div
        key={`t${truckNum}-tier${tier}`}
        className="border border-slate-200 bg-slate-50/70 rounded-xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3 py-2 text-[11px] font-bold text-slate-700">
          <span>{tierTitle}</span>
          <span className="font-mono text-slate-600">
            {tierCount}/{floorBays}
          </span>
        </div>

        <div className="overflow-x-auto p-2">
          <div className="flex min-w-[360px] items-stretch gap-1">
            {/* Compact CAB marker */}
            <div className="flex w-9 shrink-0 flex-col items-center justify-center border border-slate-700 bg-slate-800 text-[9px] font-bold text-white rounded-[3px]">
              <Truck className="h-3.5 w-3.5 text-sky-300 mb-0.5" />
              <span>CAB</span>
            </div>

            {/* Dynamic 2 x ceil(floorBays/2) Grid */}
            <div className="flex-1 space-y-1">
              <div
                className="grid gap-1"
                style={{
                  gridTemplateColumns: `repeat(${bayCols}, minmax(0, 1fr))`,
                }}
              >
                {colIndices.map((c) => (
                  <div
                    key={c}
                    className="text-center font-mono text-[10px] font-semibold text-slate-400"
                  >
                    C{c + 1}
                  </div>
                ))}
              </div>

              {[0, 1].map((rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${bayCols}, minmax(0, 1fr))`,
                  }}
                >
                  {colIndices.map((colIdx) => {
                    const bayNum = colIdx * 2 + rowIdx + 1;
                    if (bayNum > floorBays) {
                      return (
                        <div
                          key={`na-${bayNum}`}
                          className="h-[78px] rounded-[3px] bg-slate-100/60"
                        />
                      );
                    }

                    const pallet = byBay.get(bayNum) ?? null;

                    if (!pallet) {
                      const blockedByLower = lowerNoStackBays.has(bayNum);
                      return (
                        <div
                          key={`empty-t${tier}-b${bayNum}`}
                          className={`flex h-[78px] flex-col items-center justify-center border border-dashed rounded-[3px] select-none ${
                            blockedByLower
                              ? 'border-amber-300 bg-amber-50/70 text-amber-700'
                              : 'border-slate-300 bg-white text-slate-400'
                          }`}
                          title={
                            blockedByLower
                              ? `${t('bayLabel')} #${bayNum} (${t('noStackBadge')})`
                              : `${t('bayLabel')} #${bayNum}`
                          }
                        >
                          <span className="font-mono text-[10px] font-semibold">
                            B{bayNum}
                          </span>
                          {blockedByLower ? (
                            <Lock className="mt-0.5 h-3 w-3 text-amber-500" />
                          ) : (
                            <span className="text-[9px]">—</span>
                          )}
                        </div>
                      );
                    }

                    const dotColor = getPalletPrimaryColor(pallet);
                    const isSelected =
                      selectedPalletNumber === pallet.palletNumber;
                    const heightPct = Math.min(
                      100,
                      Math.max(0, Math.round(pallet.heightUtilizationPct)),
                    );

                    return (
                      <button
                        key={pallet.palletNumber}
                        type="button"
                        onClick={() => onSelectPallet(pallet.palletNumber)}
                        title={`P#${pallet.palletNumber} • ${t('bayLabel')} #${pallet.bayNumber} • ${t('tierLabel')} ${pallet.tier} • ${pallet.primaryBoxType} • ${pallet.totalHeightWithBase.toFixed(2)}m`}
                        className={`relative flex h-[78px] flex-col justify-between border bg-white p-1.5 text-left transition-all cursor-pointer rounded-lg hover:bg-indigo-50/50 ${
                          isSelected
                            ? 'border-indigo-600 ring-2 ring-indigo-600/25 z-10'
                            : pallet.hasMovedItems
                              ? 'border-amber-400'
                              : 'border-slate-200'
                        }`}
                      >
                        {/* Top row: Pallet # + Lock/Moved */}
                        <div className="flex items-center justify-between gap-0.5">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-900">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900/20"
                              style={{ backgroundColor: dotColor }}
                            />
                            P{pallet.palletNumber}
                          </span>

                          <span className="inline-flex items-center gap-0.5">
                            {pallet.hasMovedItems && (
                              <ArrowRightLeft className="h-2.5 w-2.5 text-amber-600" />
                            )}
                            {pallet.noPalletStack && (
                              <Lock className="h-2.5 w-2.5 text-amber-600" />
                            )}
                          </span>
                        </div>

                        {/* Middle row: boxType + mixed tag */}
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="truncate font-semibold text-slate-700">
                            {pallet.isMixedRemainder
                              ? 'MIX'
                              : pallet.primaryBoxType}
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-500">
                            B{bayNum}
                          </span>
                        </div>

                        {/* Bottom: height + fill bar */}
                        <div>
                          <div className="mb-0.5 flex items-center justify-between text-[9px] font-mono text-slate-500">
                            <span className="inline-flex items-center gap-0.5">
                              <Layers className="h-2.5 w-2.5" />
                              {pallet.layers.length}L
                            </span>
                            <span>{pallet.totalHeightWithBase.toFixed(2)}m</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-[1px] bg-slate-200">
                            <div
                              className="h-full"
                              style={{
                                width: `${heightPct}%`,
                                backgroundColor: dotColor,
                              }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Compact REAR marker */}
            <div className="flex w-7 shrink-0 items-center justify-center border border-slate-300 bg-slate-100 text-[9px] font-bold text-slate-500 rounded-[3px]">
              REAR
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="panel-card overflow-hidden">
      <div className="panel-header flex-wrap">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-indigo-600" />
          <span className="font-semibold text-slate-800">
            {t('view2DGrid')} ({floorBays} {t('bayLabel')} × {tiers}{' '}
            {t('tierLabel')} = {maxPalletsPerTruck})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-normal text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3 text-amber-600" />
            {t('noStackBadge')}
          </span>
          <span className="inline-flex items-center gap-1">
            <ArrowRightLeft className="h-3 w-3 text-amber-600" />
            {t('movedBadge')}
          </span>
        </div>
      </div>

      <div className="divide-y divide-[#e2e8f0] p-3 space-y-4">
        {truckNumbers.map((truckNum) => {
          const truckPallets = pallets.filter((p) => p.truckNumber === truckNum);
          const slotPct = Math.round(
            (truckPallets.length / maxPalletsPerTruck) * 100,
          );
          const totalBoxes = truckPallets.reduce((s, p) => s + p.boxCount, 0);

          return (
            <div key={truckNum} className="pt-2 first:pt-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="bg-indigo-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white rounded-md">
                    Truck #{truckNum}
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {truckPallets.length}/{maxPalletsPerTruck} ({slotPct}%)
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Package className="h-3.5 w-3.5" />
                    {totalBoxes} {t('boxesUnit')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {tierNumbers.map((tierNum) =>
                  renderTierGrid(truckNum, tierNum, truckPallets),
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
