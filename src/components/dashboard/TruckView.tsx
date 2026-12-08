import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, LayoutGrid } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type { MilkRunPlanResult, PalletSettings } from '../../types/milkrun';
import {
  PalletInspector,
  Truck3DView,
  TruckLayoutView,
} from '../visualizer';

export interface TruckViewProps {
  plan: MilkRunPlanResult;
  settings: PalletSettings;
  selectedBinTime: string;
  lang: Lang;
  onSelectBinTime: (binTime: string) => void;
}

export const TruckView: React.FC<TruckViewProps> = ({
  plan,
  settings,
  selectedBinTime,
  lang,
  onSelectBinTime,
}) => {
  const t = createT(lang);
  const inspectorRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [selectedPalletNumber, setSelectedPalletNumber] = useState<
    number | null
  >(1);

  const activeRound = useMemo(
    () =>
      plan.rounds.find((r) => r.binTime === selectedBinTime) ??
      plan.rounds[0] ??
      null,
    [plan.rounds, selectedBinTime]
  );

  useEffect(() => {
    if (!activeRound || activeRound.pallets.length === 0) {
      setSelectedPalletNumber(null);
      return;
    }
    if (
      !activeRound.pallets.some((p) => p.palletNumber === selectedPalletNumber)
    ) {
      setSelectedPalletNumber(activeRound.pallets[0].palletNumber);
    }
  }, [activeRound, selectedPalletNumber]);

  const selectedPallet = useMemo(() => {
    if (!activeRound) return null;
    return (
      activeRound.pallets.find((p) => p.palletNumber === selectedPalletNumber) ??
      activeRound.pallets[0] ??
      null
    );
  }, [activeRound, selectedPalletNumber]);

  const handleSelectPalletFrom3D = (palletNumber: number) => {
    setSelectedPalletNumber(palletNumber);
    window.setTimeout(() => {
      inspectorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  if (!activeRound) {
    return (
      <div className="panel-card py-16 text-center text-xs text-slate-400">
        —
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Bar: Bin Time Round Pills + 3D/2D Toggle */}
      <div className="no-print panel-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-500">
            {t('colBinTime')}:
          </span>
          {plan.rounds.map((r) => {
            const active = r.binTime === activeRound.binTime;
            return (
              <button
                key={r.binTime}
                type="button"
                onClick={() => onSelectBinTime(r.binTime)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{r.binTime}</span>
                <span
                  className={`text-[10.5px] ${
                    active ? 'text-indigo-200' : 'text-slate-500'
                  }`}
                >
                  {r.totalPallets}P
                </span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('3d')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              viewMode === '3d'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>{t('view3DTruck')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('2d')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              viewMode === '2d'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>{t('view2DGrid')}</span>
          </button>
        </div>
      </div>

      {/* Full-Width 3D Wing-Truck or 2D Floor Map */}
      {viewMode === '3d' ? (
        <Truck3DView
          pallets={activeRound.pallets}
          trucksUsed={activeRound.trucksUsed}
          settings={settings}
          selectedPalletNumber={selectedPallet?.palletNumber ?? null}
          onSelectPallet={handleSelectPalletFrom3D}
          lang={lang}
        />
      ) : (
        <TruckLayoutView
          pallets={activeRound.pallets}
          trucksUsed={activeRound.trucksUsed}
          settings={settings}
          selectedPalletNumber={selectedPallet?.palletNumber ?? null}
          onSelectPallet={setSelectedPalletNumber}
          lang={lang}
        />
      )}

      {/* Pallet Inspector */}
      <div ref={inspectorRef} className="scroll-mt-16">
        <PalletInspector
          pallet={selectedPallet}
          allPallets={activeRound.pallets}
          settings={settings}
          onSelectPallet={setSelectedPalletNumber}
          lang={lang}
        />
      </div>
    </div>
  );
};
