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
import { compute6WDeckGrid, getMaxPalletsPerTruck } from '../../types/milkrun';

export interface TruckLayoutViewProps {
  pallets: PalletPlan[];
  trucksUsed: number;
  settings: PalletSettings;
  selectedPalletNumber: number | null;
  onSelectPallet: (palletNumber: number) => void;
  lang: Lang;
  highlightedSupplier?: string | null;
  darkMode?: boolean;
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
  highlightedSupplier = null,
}) => {
  const t = useMemo(() => createT(lang), [lang]);
  const is4W = settings.vehicleType === '4w';
  const truckCount = Math.max(1, trucksUsed);
  const deck = compute6WDeckGrid(settings.truck6W, settings.palletWidth, settings.palletLength);
  const bayRows = Math.max(1, Math.min(deck.rows, settings.floorBays));
  const floorBays = Math.min(settings.floorBays, deck.rows * deck.columns);
  const tiers = Math.max(1, Math.floor(settings.palletTiers));
  const bayCols = Math.max(1, Math.ceil(floorBays / bayRows));
  const maxPalletsPerTruck = getMaxPalletsPerTruck(settings);

  const truckNumbers = Array.from({ length: truckCount }, (_, i) => i + 1);
  const tierNumbers = Array.from({ length: tiers }, (_, i) => i + 1);
  const colIndices = Array.from({ length: bayCols }, (_, i) => i);

  // 4-Wheel Direct Floor Load View
  if (is4W) {
    return (
      <section className="panel-card overflow-hidden">
        <div className="panel-header flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {t('vehicle4W')} ({settings.truck4W.width.toFixed(2)} ×{' '}
              {settings.truck4W.length.toFixed(2)} ×{' '}
              {settings.truck4W.height.toFixed(2)}m)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {truckNumbers.map((truckNum) => {
            const floorPlan =
              pallets.find((p) => p.truckNumber === truckNum) ?? null;

            if (!floorPlan) {
              return (
                <div
                  key={truckNum}
                  className="border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl text-center text-xs text-slate-400"
                >
                  Truck #{truckNum} —
                </div>
              );
            }

            const isSelected = selectedPalletNumber === floorPlan.palletNumber;
            const matchesSupplier =
              !highlightedSupplier ||
              floorPlan.suppliers.includes(highlightedSupplier);
            const heightPct = Math.min(
              100,
              Math.max(0, Math.round(floorPlan.heightUtilizationPct)),
            );

            return (
              <button
                key={truckNum}
                type="button"
                onClick={() => onSelectPallet(floorPlan.palletNumber)}
                className={`flex flex-col gap-2.5 border bg-white dark:bg-slate-900 p-3.5 text-left rounded-xl transition-all cursor-pointer hover:border-teal-400 ${
                  isSelected
                    ? 'border-teal-600 ring-2 ring-teal-600/25'
                    : 'border-slate-200 dark:border-slate-700'
                } ${!matchesSupplier ? 'opacity-35' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className="bg-teal-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white rounded-md">
                    4W Truck #{truckNum}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {floorPlan.boxCount} {t('simpleBoxes')}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>
                    {t('simpleLayer')}: <strong>{floorPlan.layers.length}</strong>
                  </span>
                  <span className="font-mono">
                    {t('simpleHeight')}:{' '}
                    <strong>{floorPlan.totalHeightWithBase.toFixed(2)}m</strong> /{' '}
                    {settings.truck4W.height.toFixed(2)}m
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full bg-teal-600 rounded-full"
                    style={{ width: `${heightPct}%` }}
                  />
                </div>

                {floorPlan.suppliers.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {floorPlan.suppliers.map((sup) => (
                      <span
                        key={sup}
                        className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-md border ${
                          highlightedSupplier === sup
                            ? 'border-teal-500 bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {sup}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const renderTierGrid = (
    truckNum: number,
    tier: number,
    truckPallets: PalletPlan[],
  ) => {
    const byBay = new Map<number, PalletPlan>();
    const lowerNoStackBays = new Set<number>();

    for (const p of truckPallets) {
      if (p.tier === tier) byBay.set(p.bayNumber, p);
      if (p.tier < tier && p.noPalletStack) lowerNoStackBays.add(p.bayNumber);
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
        className="border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 rounded-xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 px-3 py-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
          <span>{tierTitle}</span>
          <span className="font-mono text-slate-600 dark:text-slate-300">
            {tierCount}/{floorBays}
          </span>
        </div>

        <div className="overflow-x-auto p-2">
          <div className="flex min-w-[360px] items-stretch gap-1">
            <div className="flex w-9 shrink-0 flex-col items-center justify-center border border-slate-700 bg-slate-800 text-[9px] font-bold text-white rounded-md">
              <Truck className="h-3.5 w-3.5 text-sky-300 mb-0.5" />
              <span>CAB</span>
            </div>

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

              {Array.from({ length: bayRows }, (_, row) => row).map((rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${bayCols}, minmax(0, 1fr))`,
                  }}
                >
                  {colIndices.map((colIdx) => {
                    const bayNum = colIdx * bayRows + rowIdx + 1;
                    if (bayNum > floorBays) {
                      return (
                        <div
                          key={`na-${bayNum}`}
                          className="h-[78px] rounded-lg bg-slate-100/60 dark:bg-slate-800/30"
                        />
                      );
                    }

                    const pallet = byBay.get(bayNum) ?? null;

                    if (!pallet) {
                      const blockedByLower = lowerNoStackBays.has(bayNum);
                      return (
                        <div
                          key={`empty-t${tier}-b${bayNum}`}
                          className={`flex h-[78px] flex-col items-center justify-center border border-dashed rounded-lg select-none ${
                            blockedByLower
                              ? 'border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/60 text-slate-400'
                          }`}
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
                    const matchesSupplier =
                      !highlightedSupplier ||
                      pallet.suppliers.includes(highlightedSupplier);
                    const heightPct = Math.min(
                      100,
                      Math.max(0, Math.round(pallet.heightUtilizationPct)),
                    );

                    return (
                      <button
                        key={pallet.palletNumber}
                        type="button"
                        onClick={() => onSelectPallet(pallet.palletNumber)}
                        title={`P#${pallet.palletNumber} • ${t('bayLabel')} #${pallet.bayNumber} • ${t('tierLabel')} ${pallet.tier} • ${pallet.primaryBoxType}`}
                        className={`relative flex min-h-[78px] min-w-0 flex-col justify-between border bg-white dark:bg-slate-900 p-1.5 text-left transition-all cursor-pointer rounded-lg hover:bg-teal-50/50 dark:hover:bg-slate-800 ${
                          isSelected
                            ? 'border-teal-600 ring-2 ring-teal-600/25 z-10'
                            : highlightedSupplier && matchesSupplier
                              ? 'border-teal-500 ring-1 ring-teal-400/50'
                              : pallet.hasMovedItems
                                ? 'border-amber-400 dark:border-amber-600'
                                : 'border-slate-200 dark:border-slate-700'
                        } ${!matchesSupplier ? 'opacity-30' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-0.5">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-900/20"
                              style={{ backgroundColor: dotColor }}
                            />
                            P{pallet.palletNumber}
                          </span>

                          <span className="inline-flex items-center gap-0.5">
                            {pallet.hasMovedItems && (
                              <ArrowRightLeft className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                            )}
                            {pallet.noPalletStack && (
                              <Lock className="h-2.5 w-2.5 text-amber-600 dark:text-amber-400" />
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                          <span className="min-w-0 [overflow-wrap:anywhere] font-semibold text-slate-700 dark:text-slate-300">
                            {pallet.isMixedRemainder
                              ? 'MIX'
                              : pallet.primaryBoxType}
                          </span>
                          <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                            B{bayNum}
                          </span>
                        </div>

                        <div>
                          <div className="mb-0.5 flex items-center justify-between text-[9px] font-mono text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-0.5">
                              <Layers className="h-2.5 w-2.5" />
                              {pallet.layers.length}
                            </span>
                            <span>{pallet.totalHeightWithBase.toFixed(2)}m</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className="h-full rounded-full"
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

            <div className="flex w-7 shrink-0 items-center justify-center border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-500 dark:text-slate-400 rounded-md">
              REAR
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="panel-card overflow-hidden">
      <div className="panel-header flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            {t('view2DGrid')} ({floorBays} {t('bayLabel')} × {tiers}{' '}
            {t('tierLabel')} = {maxPalletsPerTruck})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-normal text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            {t('noStackBadge')}
          </span>
          <span className="inline-flex items-center gap-1">
            <ArrowRightLeft className="h-3 w-3 text-amber-600 dark:text-amber-400" />
            {t('movedBadge')}
          </span>
        </div>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800 p-3 space-y-4">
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
                  <span className="bg-teal-600 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white rounded-md">
                    Truck #{truckNum}
                  </span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                    {truckPallets.length}/{maxPalletsPerTruck} ({slotPct}%)
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <Package className="h-3.5 w-3.5" />
                    {totalBoxes} {t('simpleBoxes')}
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
