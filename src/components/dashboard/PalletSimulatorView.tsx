import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Plus,
  RotateCw,
  Save,
  Trash2,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import { simulateMixedPallet } from '../../engine';
import type { BoxMasterRecord } from '../../types/boxMaster';
import type { FgMasterRecord } from '../../types/fgMaster';
import type { PalletSettings } from '../../types/milkrun';
import type {
  PalletPatternItem,
  PalletPatternTemplate,
} from '../../types/palletPattern';
import { PalletInspector } from '../visualizer';

export interface PalletSimulatorViewProps {
  boxMasters: BoxMasterRecord[];
  fgMasters: FgMasterRecord[];
  settings: PalletSettings;
  savedPatterns: PalletPatternTemplate[];
  lang: Lang;
  darkMode: boolean;
  onSavePattern: (pattern: PalletPatternTemplate) => void;
  onDeletePattern: (id: string) => void;
}

export const PalletSimulatorView: React.FC<PalletSimulatorViewProps> = ({
  boxMasters,
  fgMasters,
  settings,
  savedPatterns,
  lang,
  darkMode,
  onSavePattern,
  onDeletePattern,
}) => {
  const t = createT(lang);

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const fg of fgMasters) {
      if (fg.supplier.trim()) set.add(fg.supplier.trim());
    }
    if (set.size === 0) set.add('General');
    return Array.from(set).sort();
  }, [fgMasters]);

  const [supplier, setSupplier] = useState<string>(
    supplierOptions[0] ?? 'General'
  );
  const [deliveryPoint, setDeliveryPoint] = useState<string>('7D');
  const [simItems, setSimItems] = useState<PalletPatternItem[]>(() =>
    boxMasters[0] ? [{ boxNo: boxMasters[0].boxNo, qty: 4, forceRotation: 'auto' }] : []
  );

  const [selectedBoxNo, setSelectedBoxNo] = useState<string>(
    boxMasters[0]?.boxNo ?? ''
  );
  const [addQty, setAddQty] = useState<string>('4');
  const [addRot, setAddRot] = useState<'auto' | '0' | '90'>('auto');
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const activeSavedPattern = useMemo(() => {
    const sk = supplier.trim().toUpperCase();
    const dk = deliveryPoint.trim().toUpperCase();
    return (
      savedPatterns.find(
        (p) =>
          p.supplier.trim().toUpperCase() === sk &&
          p.deliveryPoint.trim().toUpperCase() === dk
      ) ?? null
    );
  }, [savedPatterns, supplier, deliveryPoint]);

  const simResult = useMemo(
    () =>
      simulateMixedPallet(
        simItems,
        boxMasters,
        settings,
        supplier.trim() || 'General',
        deliveryPoint.trim() || '7D'
      ),
    [simItems, boxMasters, settings, supplier, deliveryPoint]
  );

  const boxMap = useMemo(() => {
    const m = new Map<string, BoxMasterRecord>();
    for (const b of boxMasters) {
      m.set(b.boxNo.trim().toUpperCase(), b);
    }
    return m;
  }, [boxMasters]);

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const boxNo = selectedBoxNo.trim();
    const qty = Math.max(1, Math.floor(Number(addQty) || 1));
    if (!boxNo) return;

    setSimItems((prev) => {
      const idx = prev.findIndex(
        (x) =>
          x.boxNo.trim().toUpperCase() === boxNo.toUpperCase() &&
          (x.forceRotation ?? 'auto') === addRot
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + qty };
        return next;
      }
      return [...prev, { boxNo, qty, forceRotation: addRot }];
    });
  };

  const handleQtyDelta = (idx: number, delta: number) => {
    setSimItems((prev) =>
      prev
        .map((it, i) => (i === idx ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const handleToggleRot = (idx: number) => {
    const cycle: Array<'auto' | '0' | '90'> = ['auto', '0', '90'];
    setSimItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const cur = it.forceRotation ?? 'auto';
        const nextRot = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
        return { ...it, forceRotation: nextRot };
      })
    );
  };

  const handleSave = () => {
    const sup = supplier.trim() || 'General';
    const dp = deliveryPoint.trim() || '7D';
    if (simResult.patternBoxes.length === 0) return;

    const pattern: PalletPatternTemplate = {
      id:
        activeSavedPattern?.id ??
        `pat-${sup.replace(/\W+/g, '')}-${dp.replace(/\W+/g, '')}-${Date.now()}`,
      supplier: sup,
      deliveryPoint: dp,
      items: simItems.map((it) => ({ ...it })),
      boxes: simResult.patternBoxes,
      usedHeight: simResult.pallet.usedHeight,
      noPalletStack: simResult.pallet.noPalletStack,
      updatedAt: new Date().toISOString(),
    };
    onSavePattern(pattern);
    setSaveToast(`${sup} • ${dp}`);
    window.setTimeout(() => setSaveToast(null), 2500);
  };

  const handleLoadPattern = (pat: PalletPatternTemplate) => {
    setSupplier(pat.supplier);
    setDeliveryPoint(pat.deliveryPoint);
    setSimItems(pat.items.map((it) => ({ ...it })));
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Supplier + Receiving Point + Save Pattern */}
      <div className="panel-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-44">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {t('supplier')}
              </label>
              <input
                type="text"
                list="sim-supplier-list"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="input-compact font-mono font-semibold"
              />
              <datalist id="sim-supplier-list">
                {supplierOptions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="w-32">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {t('colDeliveryPoint')}
              </label>
              <input
                type="text"
                list="sim-dp-list"
                value={deliveryPoint}
                onChange={(e) => setDeliveryPoint(e.target.value)}
                className="input-compact font-mono font-bold"
              />
              <datalist id="sim-dp-list">
                <option value="7D" />
                <option value="7E" />
              </datalist>
            </div>

            <div className="pb-0.5">
              {activeSavedPattern ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('patternSavedBadge')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  {t('patternNotSavedBadge')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {saveToast && (
              <span className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white">
                ✓ {t('savedOk')} ({saveToast})
              </span>
            )}

            {activeSavedPattern && (
              <button
                type="button"
                onClick={() => onDeletePattern(activeSavedPattern.id)}
                className="btn-flat text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('deletePattern')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={simResult.patternBoxes.length === 0}
              className="btn-primary disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t('savePattern')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Simulator: Left Mixed-SKU Builder | Right Live 3D+2D Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel-card flex flex-col overflow-hidden xl:col-span-4">
          <div className="panel-header">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>{t('simMixedBuilder')}</span>
            </span>
            {simItems.length > 0 && (
              <button
                type="button"
                onClick={() => setSimItems([])}
                className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                {t('clearAll')}
              </button>
            )}
          </div>

          <form
            onSubmit={handleAddItem}
            className="space-y-2.5 border-b border-slate-100 p-3.5 text-xs dark:border-slate-800"
          >
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                {t('colBoxNo')}
              </label>
              <select
                value={selectedBoxNo}
                onChange={(e) => setSelectedBoxNo(e.target.value)}
                className="input-compact font-mono"
              >
                {boxMasters.map((b) => (
                  <option key={b.id} value={b.boxNo}>
                    {b.boxNo} — {b.boxName || b.boxType} ({b.width.toFixed(2)}×
                    {b.length.toFixed(2)}×{b.height.toFixed(2)}m)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  {t('colQtyBox')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  className="input-compact font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  Rotation
                </label>
                <select
                  value={addRot}
                  onChange={(e) =>
                    setAddRot(e.target.value as 'auto' | '0' | '90')
                  }
                  className="input-compact font-mono"
                >
                  <option value="auto">Auto</option>
                  <option value="0">0°</option>
                  <option value="90">90°</option>
                </select>
              </div>
            </div>

            <button type="submit" className="btn-primary w-full justify-center">
              <Plus className="h-3.5 w-3.5" />
              <span>{t('addToPallet')}</span>
            </button>
          </form>

          {/* Items inside simulation */}
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {simItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">—</div>
            ) : (
              simItems.map((it, idx) => {
                const bm = boxMap.get(it.boxNo.trim().toUpperCase());
                return (
                  <div
                    key={`${it.boxNo}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {bm && (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-xs border border-black/20"
                            style={{ backgroundColor: bm.color }}
                          />
                        )}
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {it.boxNo}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          ({bm?.boxType ?? 'Custom'})
                        </span>
                      </div>
                      {bm && (
                        <div className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                          {bm.width.toFixed(2)}×{bm.length.toFixed(2)}×
                          {bm.height.toFixed(2)}m
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleRot(idx)}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        title="Toggle Rotation"
                      >
                        <RotateCw className="mr-0.5 inline h-2.5 w-2.5" />
                        {(it.forceRotation ?? 'auto').toUpperCase()}
                      </button>

                      <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => handleQtyDelta(idx, -1)}
                          className="px-1.5 py-0.5 font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          −
                        </button>
                        <span className="px-2 font-mono font-bold text-slate-900 dark:text-slate-100">
                          {it.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQtyDelta(idx, 1)}
                          className="px-1.5 py-0.5 font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          +
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQtyDelta(idx, -it.qty)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {simResult.unplaced.length > 0 && (
            <div className="border-t border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <div className="flex items-center gap-1 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{t('simOverflowWarn')}</span>
              </div>
              <div className="mt-0.5 font-mono">
                {simResult.unplaced
                  .map((u) => `${u.boxNo}: +${u.unplacedQty}`)
                  .join(', ')}
              </div>
            </div>
          )}
        </div>

        {/* Live Simulated 3D + 2D Pallet Inspector */}
        <div className="xl:col-span-8">
          <PalletInspector
            pallet={simResult.pallet}
            allPallets={[simResult.pallet]}
            settings={settings}
            onSelectPallet={() => undefined}
            darkMode={darkMode}
            lang={lang}
          />
        </div>
      </div>

      {/* Saved Patterns Table */}
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>
            {t('savedPatternsTitle')} ({savedPatterns.length})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table min-w-[640px]">
            <thead>
              <tr>
                <th>{t('supplier')}</th>
                <th>{t('colDeliveryPoint')}</th>
                <th>{t('simMixedBuilder')}</th>
                <th className="text-center">{t('simpleHeight')}</th>
                <th className="text-center">{t('colNoPalletStack')}</th>
                <th className="text-right">{t('colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {savedPatterns.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                savedPatterns.map((pat) => (
                  <tr key={pat.id}>
                    <td className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {pat.supplier}
                    </td>
                    <td>
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {pat.deliveryPoint}
                      </span>
                    </td>
                    <td className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {pat.items.map((it) => `${it.boxNo} ×${it.qty}`).join(', ')}
                    </td>
                    <td className="text-center font-mono text-slate-800 dark:text-slate-200">
                      {pat.usedHeight.toFixed(2)} m
                    </td>
                    <td className="text-center font-mono">
                      {pat.noPalletStack ? '✓' : '—'}
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleLoadPattern(pat)}
                          className="btn-flat py-1 text-[11px]"
                        >
                          {t('loadPattern')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePattern(pat.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
