import {
  DEFAULT_TRUCK_SETTINGS,
  getMaxPalletsPerTruck,
  type BinTimeRoundPlan,
  type MovedOrderSummary,
  type PalletSettings,
  type ResolvedOrderItem,
} from '../types/milkrun';
import { packBinTimeRound } from './loadBalancer';
import {
  getSingleOrderLayerCapacity,
  getSingleOrderPalletCapacity,
} from './palletizer';

function parseBinTimeMinutes(binTime: string): number {
  const match = binTime.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return Number.POSITIVE_INFINITY;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return Number.POSITIVE_INFINITY;
  return h * 60 + m;
}

export function compareBinTimes(a: string, b: string): number {
  const am = parseBinTimeMinutes(a);
  const bm = parseBinTimeMinutes(b);
  if (am !== bm) return am - bm;
  return a.localeCompare(b);
}

function recordMoveSummary(
  list: MovedOrderSummary[],
  order: ResolvedOrderItem,
  qtyBox: number,
  fromBinTime: string,
  toBinTime: string
): void {
  const existing = list.find(
    (m) =>
      m.fgCode === order.fgCode &&
      m.boxNo === order.boxNo &&
      m.fromBinTime === fromBinTime &&
      m.toBinTime === toBinTime
  );
  if (existing) {
    existing.qtyBox += qtyBox;
  } else {
    list.push({
      fgCode: order.fgCode,
      partName: order.partName,
      boxNo: order.boxNo,
      boxType: order.boxType,
      qtyBox,
      fromBinTime,
      toBinTime,
    });
  }
}

function buildSimulatedWithoutChunk(
  list: ResolvedOrderItem[],
  idx: number,
  removeQty: number
): ResolvedOrderItem[] {
  const next: ResolvedOrderItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (i !== idx) {
      next.push(item);
    } else if (item.qtyBox > removeQty) {
      next.push({ ...item, qtyBox: item.qtyBox - removeQty });
    }
  }
  return next;
}

function buildSimulatedWithChunk(
  list: ResolvedOrderItem[],
  source: ResolvedOrderItem,
  addQty: number,
  fromBinTime: string,
  toBinTime: string,
  tempId: string
): ResolvedOrderItem[] {
  return [
    ...list,
    {
      ...source,
      id: tempId,
      qtyBox: addQty,
      binTime: toBinTime,
      movedFromBinTime: fromBinTime,
    },
  ];
}

function getChunkCandidates(
  order: ResolvedOrderItem,
  settings: PalletSettings
): number[] {
  const palletCap = Math.max(1, getSingleOrderPalletCapacity(order, settings));
  const layerCap = Math.max(1, getSingleOrderLayerCapacity(order, settings));
  const cands: number[] = [];

  const fullPallet = Math.min(order.qtyBox, palletCap);
  if (fullPallet > 0) cands.push(fullPallet);

  const oneLayer = Math.min(order.qtyBox, layerCap);
  if (oneLayer > 0 && !cands.includes(oneLayer)) cands.push(oneLayer);

  if (order.qtyBox < palletCap && !cands.includes(order.qtyBox)) {
    cands.push(order.qtyBox);
  }
  return cands;
}

/**
 * Sequentially balance all Bin Time rounds (sorted chronologically):
 * - Target: 1 truck per Bin Time round (capacity = floorBays * palletTiers).
 * - For each round i = 0 .. N-2:
 *   1) Overflow (trucksUsed > 1): spill excess orders forward into round i+1 until round i fits
 *      in 1 truck, preferring whichever pallet group (stackable vs topOnly) exceeds 1-truck balance.
 *   2) Under-full (trucksUsed <= 1 and totalPallets < capacity): pull orders backward from round i+1
 *      into round i to fill toward 100% WITHOUT exceeding 1 truck, prioritizing stackable (TP-Box)
 *      when lower slots are needed and topOnly (CB1/Color) when Tier 2 slots above TP-Box are open.
 * - Final round (N-1): packs remaining orders; if trucksUsed > 1, flags extraTruckRecommended = true.
 */
export function balanceBinTimeRounds(
  validOrders: ResolvedOrderItem[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): BinTimeRoundPlan[] {
  if (validOrders.length === 0) return [];

  const byTime = new Map<string, ResolvedOrderItem[]>();
  for (const order of validOrders) {
    const bt = order.binTime.trim() || '08:00';
    const arr = byTime.get(bt);
    const cloned: ResolvedOrderItem = { ...order, binTime: bt };
    if (arr) arr.push(cloned);
    else byTime.set(bt, [cloned]);
  }

  const binTimes = Array.from(byTime.keys()).sort(compareBinTimes);
  const roundOrders: ResolvedOrderItem[][] = binTimes.map(
    (bt) => byTime.get(bt) ?? []
  );
  const pulledByRound: MovedOrderSummary[][] = binTimes.map(() => []);
  const spilledByRound: MovedOrderSummary[][] = binTimes.map(() => []);

  const floorBays = Math.max(1, Math.floor(settings.floorBays));
  const palletTiers = Math.max(1, Math.floor(settings.palletTiers));
  const maxPerTruck = getMaxPalletsPerTruck(settings);
  let moveSeq = 1;

  const commitTransfer = (
    fromIdx: number,
    toIdx: number,
    itemIdx: number,
    moveQty: number,
    summaryBucket: MovedOrderSummary[]
  ): void => {
    const sourceList = roundOrders[fromIdx];
    const targetList = roundOrders[toIdx];
    const source = sourceList[itemIdx];
    const actualQty = Math.min(source.qtyBox, moveQty);
    if (actualQty <= 0) return;

    const fromBt = binTimes[fromIdx];
    const toBt = binTimes[toIdx];

    if (actualQty >= source.qtyBox) {
      sourceList.splice(itemIdx, 1);
    } else {
      sourceList[itemIdx] = {
        ...source,
        qtyBox: source.qtyBox - actualQty,
      };
    }

    targetList.push({
      ...source,
      id: `${source.id}-mv${moveSeq++}`,
      qtyBox: actualQty,
      binTime: toBt,
      movedFromBinTime: fromBt,
    });

    recordMoveSummary(summaryBucket, source, actualQty, fromBt, toBt);
  };

  // Sequential balancing pass for rounds 0 .. N-2
  for (let i = 0; i < binTimes.length - 1; i++) {
    const currBt = binTimes[i];
    const nextBt = binTimes[i + 1];

    let planI = packBinTimeRound(roundOrders[i], currBt, settings);

    // Phase A: Spill excess orders forward (i -> i+1) if round i overflows 1 truck
    for (let step = 0; step < 80 && planI.trucksUsed > 1; step++) {
      if (roundOrders[i].length === 0) break;

      const topCount = planI.pallets.filter((p) => p.noPalletStack).length;
      const stackCount = planI.pallets.length - topCount;
      // For >= 2 tiers, > floorBays topOnly pallets physically cannot fit in 1 truck
      const preferSpillTop =
        palletTiers >= 2
          ? topCount > floorBays ||
            (topCount > stackCount && stackCount <= floorBays)
          : topCount > stackCount;

      let bestSpill: {
        itemIdx: number;
        qty: number;
        plan: BinTimeRoundPlan;
        score: number;
      } | null = null;

      for (let idx = 0; idx < roundOrders[i].length; idx++) {
        const ord = roundOrders[i][idx];
        const palletCap = Math.max(
          1,
          getSingleOrderPalletCapacity(ord, settings)
        );
        const chunks = getChunkCandidates(ord, settings);

        for (const qty of chunks) {
          const simOrders = buildSimulatedWithoutChunk(
            roundOrders[i],
            idx,
            qty
          );
          const sim = packBinTimeRound(simOrders, currBt, settings);

          const reducedTrucks = sim.trucksUsed < planI.trucksUsed;
          const reducedPallets = sim.totalPallets < planI.totalPallets;
          if (!reducedTrucks && !reducedPallets) continue;

          const matchesGroup = ord.noPalletStack === preferSpillTop;
          const groupBonus = matchesGroup ? 400 : 0;
          const fitsOneTruck = sim.trucksUsed <= 1;
          // If it fits 1 truck, strongly prefer keeping round i closest to maxPerTruck (don't over-spill!)
          // If still > 1 truck, prefer reducing totalPallets cleanly by 1 full pallet chunk
          const fitScore = fitsOneTruck
            ? 10000 + sim.totalPallets * 50 + sim.overallUtilizationPct
            : (planI.totalPallets - sim.totalPallets) * 80 -
              sim.trucksUsed * 500;
          const fullPalletBonus = qty === palletCap ? 30 : 0;
          const score = fitScore + groupBonus + fullPalletBonus;

          if (!bestSpill || score > bestSpill.score) {
            bestSpill = { itemIdx: idx, qty, plan: sim, score };
          }
        }
      }

      if (!bestSpill) break;
      commitTransfer(i, i + 1, bestSpill.itemIdx, bestSpill.qty, spilledByRound[i]);
      planI = bestSpill.plan;
    }

    // Phase B: Pull orders backward (i+1 -> i) if round i fits in 1 truck with spare capacity
    for (
      let step = 0;
      step < 80 &&
      planI.trucksUsed <= 1 &&
      planI.totalPallets < maxPerTruck &&
      roundOrders[i + 1].length > 0;
      step++
    ) {
      const topCount = planI.pallets.filter((p) => p.noPalletStack).length;
      const stackCount = planI.pallets.length - topCount;
      const needStackable =
        planI.availableLowerSlots > 0 || stackCount < floorBays;
      const hasOpenTopSlots = palletTiers >= 2 && topCount < stackCount;

      let bestPull: {
        itemIdx: number;
        qty: number;
        plan: BinTimeRoundPlan;
        score: number;
      } | null = null;

      for (let idx = 0; idx < roundOrders[i + 1].length; idx++) {
        const ord = roundOrders[i + 1][idx];
        const palletCap = Math.max(
          1,
          getSingleOrderPalletCapacity(ord, settings)
        );
        const chunks = getChunkCandidates(ord, settings);

        for (const qty of chunks) {
          const simOrders = buildSimulatedWithChunk(
            roundOrders[i],
            ord,
            qty,
            nextBt,
            currBt,
            `sim-pull-${idx}-${qty}`
          );
          const sim = packBinTimeRound(simOrders, currBt, settings);

          // Strict guard: NEVER overflow round i past 1 truck!
          if (sim.trucksUsed > 1 || sim.totalPallets > maxPerTruck) continue;

          const improvedPallets = sim.totalPallets > planI.totalPallets;
          const improvedUtil =
            sim.overallUtilizationPct > planI.overallUtilizationPct + 0.05;
          const improvedHeight =
            sim.overallUtilizationPct >= planI.overallUtilizationPct &&
            sim.avgPalletHeightUtilizationPct >
              planI.avgPalletHeightUtilizationPct + 0.05;

          if (!improvedPallets && !improvedUtil && !improvedHeight) continue;

          let priorityBonus = 0;
          if (planI.availableLowerSlots > 0 && !ord.noPalletStack) {
            // Sliding a TP-Box pallet underneath a solo topOnly pallet frees a full slot!
            priorityBonus = 700;
          } else if (needStackable && !ord.noPalletStack) {
            priorityBonus = 500;
          } else if (!needStackable && hasOpenTopSlots && ord.noPalletStack) {
            priorityBonus = 500;
          } else if (hasOpenTopSlots && ord.noPalletStack) {
            priorityBonus = 300;
          }

          const fullPalletBonus = qty === palletCap ? 40 : 0;
          const score =
            priorityBonus +
            fullPalletBonus +
            sim.overallUtilizationPct * 10 +
            sim.avgPalletHeightUtilizationPct;

          if (!bestPull || score > bestPull.score) {
            bestPull = { itemIdx: idx, qty, plan: sim, score };
          }
          // Largest valid chunk for this order succeeded cleanly without overflowing 1 truck
          break;
        }
      }

      if (!bestPull) break;
      commitTransfer(i + 1, i, bestPull.itemIdx, bestPull.qty, pulledByRound[i]);
      planI = bestPull.plan;
    }
  }

  // Materialize final BinTimeRoundPlans for all rounds (including final round N-1)
  return binTimes.map((bt, idx) =>
    packBinTimeRound(
      roundOrders[idx],
      bt,
      settings,
      pulledByRound[idx],
      spilledByRound[idx]
    )
  );
}
