import {
  DEFAULT_TRUCK_SETTINGS,
  getMaxPalletsPerTruck,
  type BinTimeRoundPlan,
  type MovedOrderSummary,
  type PalletSettings,
  type ResolvedOrderItem,
} from '../types/milkrun';
import type { PalletPatternTemplate } from '../types/palletPattern';
import { packBinTimeRound } from './loadBalancer';
import {
  getEffectivePackingSettings,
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
  const is4W = settings.vehicleType === '4w';
  const palletCap = Math.max(1, getSingleOrderPalletCapacity(order, settings));
  const layerCap = Math.max(1, getSingleOrderLayerCapacity(order, settings));
  const cands: number[] = [];

  if (!is4W) {
    const fullPallet = Math.min(order.qtyBox, palletCap);
    if (fullPallet > 0) cands.push(fullPallet);
  }

  const oneLayer = Math.min(order.qtyBox, layerCap);
  if (oneLayer > 0 && !cands.includes(oneLayer)) cands.push(oneLayer);

  if (is4W && oneLayer > 4) {
    const halfLayer = Math.max(1, Math.floor(oneLayer / 2));
    if (!cands.includes(halfLayer)) cands.push(halfLayer);
  }

  if (order.qtyBox < palletCap && !cands.includes(order.qtyBox)) {
    cands.push(order.qtyBox);
  }
  return cands;
}

/**
 * Trial packs per balancing step. Every trial repacks the whole round, so the most promising
 * candidates go first and the rest are skipped once this many have been tried.
 */
const MAX_TRIALS_PER_STEP = 12;

/**
 * Order the indexes of `list` for spilling: boxes on the extra truck(s) first, those on mixed
 * remainder pallets (the leftovers) before full pallets, then everything else.
 */
function spillCandidateOrder(list: ResolvedOrderItem[], plan: BinTimeRoundPlan): number[] {
  const rank = new Map<string, number>();
  for (const pallet of plan.pallets) {
    if (pallet.truckNumber <= 1) continue;
    const r = pallet.isMixedRemainder ? 0 : 1;
    for (const layer of pallet.layers) {
      for (const box of layer.boxes) {
        rank.set(box.orderId, Math.min(rank.get(box.orderId) ?? 2, r));
      }
    }
  }
  return list
    .map((order, idx) => ({ idx, r: rank.get(order.id) ?? 2 }))
    .sort((a, b) => a.r - b.r || a.idx - b.idx)
    .map((c) => c.idx);
}

/**
 * Sequentially balance all Bin Time rounds (sorted chronologically) for both 6W and 4W trucks:
 * - Target: 1 truck per Bin Time round.
 * - For each round i = 0 .. N-2:
 *   1) Overflow (trucksUsed > 1): spill excess orders forward into round i+1 until round i fits
 *      in 1 truck, preferring whichever group (stackable vs topOnly) exceeds 1-truck balance.
 *   2) Under-full (6W: totalPallets < capacity; 4W: overallUtilizationPct < 92): pull orders
 *      backward from round i+1 into round i WITHOUT exceeding 1 truck.
 * - Final round (N-1): packs remaining orders; if trucksUsed > 1, flags extraTruckRecommended = true.
 */
export function balanceBinTimeRounds(
  validOrders: ResolvedOrderItem[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  savedPatterns: PalletPatternTemplate[] = []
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

  const is4W = settings.vehicleType === '4w';
  const eff = getEffectivePackingSettings(settings);
  const floorBays = Math.max(1, Math.floor(eff.floorBays));
  const palletTiers = Math.max(1, Math.floor(eff.palletTiers));
  const maxPerTruck = getMaxPalletsPerTruck(eff);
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

    let planI = packBinTimeRound(
      roundOrders[i],
      currBt,
      settings,
      [],
      [],
      savedPatterns
    );

    // Phase A0: when the round needs more than one truck, move every box loaded on the
    // extra truck(s) on to the next round in one go, instead of one trial-packed chunk per step.
    if (planI.trucksUsed > 1) {
      const extraQty = new Map<string, number>();
      for (const pallet of planI.pallets) {
        if (pallet.truckNumber <= 1) continue;
        for (const layer of pallet.layers) {
          for (const box of layer.boxes) {
            extraQty.set(box.orderId, (extraQty.get(box.orderId) ?? 0) + 1);
          }
        }
      }
      if (extraQty.size > 0) {
        for (let idx = roundOrders[i].length - 1; idx >= 0; idx--) {
          const qty = extraQty.get(roundOrders[i][idx].id);
          if (qty) commitTransfer(i, i + 1, idx, qty, spilledByRound[i]);
        }
        planI = packBinTimeRound(roundOrders[i], currBt, settings, [], [], savedPatterns);
      }
    }

    // Phase A: Spill excess orders forward (i -> i+1) if round i overflows 1 truck
    for (let step = 0; step < 80 && planI.trucksUsed > 1; step++) {
      if (roundOrders[i].length === 0) break;

      const topCount = planI.pallets.filter((p) => p.noPalletStack).length;
      const stackCount = planI.pallets.length - topCount;
      const preferSpillTop = is4W
        ? true
        : palletTiers >= 2
          ? topCount > floorBays ||
            (topCount > stackCount && stackCount <= floorBays)
          : topCount > stackCount;

      let bestSpill: {
        itemIdx: number;
        qty: number;
        plan: BinTimeRoundPlan;
        score: number;
      } | null = null;

      let trials = 0;
      for (const idx of spillCandidateOrder(roundOrders[i], planI)) {
        if (trials >= MAX_TRIALS_PER_STEP && (bestSpill || trials >= 2 * MAX_TRIALS_PER_STEP)) break;
        const ord = roundOrders[i][idx];
        const palletCap = Math.max(
          1,
          getSingleOrderPalletCapacity(ord, settings)
        );
        const chunks = getChunkCandidates(ord, settings);

        for (const qty of chunks) {
          trials++;
          const simOrders = buildSimulatedWithoutChunk(
            roundOrders[i],
            idx,
            qty
          );
          const sim = packBinTimeRound(simOrders, currBt, settings);

          const reducedTrucks = sim.trucksUsed < planI.trucksUsed;
          const reducedPallets = sim.totalPallets < planI.totalPallets;
          const reduced4WHeight =
            is4W &&
            sim.trucksUsed <= planI.trucksUsed &&
            sim.avgPalletHeightUtilizationPct <
              planI.avgPalletHeightUtilizationPct - 0.1;

          if (!reducedTrucks && !reducedPallets && !reduced4WHeight) continue;

          const matchesGroup = ord.noPalletStack === preferSpillTop;
          const groupBonus = matchesGroup ? 400 : 0;
          const fitsOneTruck = sim.trucksUsed <= 1;
          const fitScore = fitsOneTruck
            ? 10000 + sim.totalPallets * 50 + sim.overallUtilizationPct
            : (planI.totalPallets - sim.totalPallets) * 80 -
              sim.trucksUsed * 500 +
              (is4W ? sim.overallUtilizationPct : 0);
          const fullPalletBonus = !is4W && qty === palletCap ? 30 : 0;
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
    const isUnderFull = (p: BinTimeRoundPlan): boolean =>
      is4W
        ? p.trucksUsed <= 1 && p.overallUtilizationPct < 92
        : p.trucksUsed <= 1 && p.totalPallets < maxPerTruck;

    for (
      let step = 0;
      step < 80 && isUnderFull(planI) && roundOrders[i + 1].length > 0;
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

      // Orders that fill the gap the round needs most (stackable bases or top-only loads) go first.
      const wantsTop = !is4W && !needStackable && hasOpenTopSlots;
      const pullOrder = roundOrders[i + 1]
        .map((ord, idx) => ({ idx, match: is4W ? !ord.noPalletStack : ord.noPalletStack === wantsTop }))
        // Never pull back what this round has just passed on.
        .filter((c) => roundOrders[i + 1][c.idx].movedFromBinTime !== currBt)
        .sort((a, b) => Number(b.match) - Number(a.match) || a.idx - b.idx)
        .map((c) => c.idx);
      let trials = 0;
      for (const idx of pullOrder) {
        if (trials >= MAX_TRIALS_PER_STEP && (bestPull || trials >= 2 * MAX_TRIALS_PER_STEP)) break;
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
          trials++;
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
          if (!is4W) {
            if (planI.availableLowerSlots > 0 && !ord.noPalletStack) {
              priorityBonus = 700;
            } else if (needStackable && !ord.noPalletStack) {
              priorityBonus = 500;
            } else if (!needStackable && hasOpenTopSlots && ord.noPalletStack) {
              priorityBonus = 500;
            } else if (hasOpenTopSlots && ord.noPalletStack) {
              priorityBonus = 300;
            }
          } else if (!ord.noPalletStack) {
            // For 4W floor loading, pulling stackable base items first preserves headroom
            priorityBonus = 150;
          }

          const fullPalletBonus = !is4W && qty === palletCap ? 40 : 0;
          const score =
            priorityBonus +
            fullPalletBonus +
            sim.overallUtilizationPct * 10 +
            sim.avgPalletHeightUtilizationPct;

          if (!bestPull || score > bestPull.score) {
            bestPull = { itemIdx: idx, qty, plan: sim, score };
          }
          break;
        }
      }

      if (!bestPull) break;
      commitTransfer(i + 1, i, bestPull.itemIdx, bestPull.qty, pulledByRound[i]);
      planI = bestPull.plan;
    }
  }

  return binTimes.map((bt, idx) =>
    packBinTimeRound(
      roundOrders[idx],
      bt,
      settings,
      pulledByRound[idx],
      spilledByRound[idx],
      savedPatterns
    )
  );
}
