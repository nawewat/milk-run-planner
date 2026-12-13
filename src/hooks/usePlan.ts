import { useEffect, useRef, useState } from 'react';
import { calculateMilkRunPlan } from '../engine';
import type { BoxMasterRecord } from '../types/boxMaster';
import type { FgMasterRecord } from '../types/fgMaster';
import type { MilkRunPlanResult, OrderRow, PalletSettings } from '../types/milkrun';
import type { PalletPatternTemplate } from '../types/palletPattern';

/** Wait this long after the last change before starting a new plan (quick +/- clicks). */
const SETTLE_MS = 150;

/**
 * The load plan for the current data, worked out in a Web Worker. Until the first plan
 * arrives the plan is empty; while a newer one is being worked out the last plan stays
 * on screen and `pending` is true. Without Worker support it is worked out in place.
 */
export function usePlan(
  orders: OrderRow[],
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  settings: PalletSettings,
  savedPatterns: PalletPatternTemplate[],
): { plan: MilkRunPlanResult; pending: boolean } {
  const [plan, setPlan] = useState(() => calculateMilkRunPlan([], [], [], settings, []));
  const [pending, setPending] = useState(true);
  const workerRef = useRef<Worker | null>(null);
  const latestId = useRef(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('../engine/planWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; plan?: MilkRunPlanResult; error?: string }>) => {
      if (event.data.id !== latestId.current) return;
      if (event.data.plan) setPlan(event.data.plan);
      else console.error('Load plan failed:', event.data.error);
      setPending(false);
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const id = ++latestId.current;
    setPending(true);
    const timer = window.setTimeout(() => {
      const args = [orders, fgMasters, boxMasters, settings, savedPatterns] as const;
      const worker = workerRef.current;
      if (worker) {
        worker.postMessage({ id, args });
      } else {
        setPlan(calculateMilkRunPlan(...args));
        setPending(false);
      }
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [orders, fgMasters, boxMasters, settings, savedPatterns]);

  return { plan, pending };
}
