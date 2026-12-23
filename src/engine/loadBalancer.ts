import { isRackType } from '../types/rack';
import { keepsBlackAtBottom, loadRank } from './blackBoxRule';
import { findPalletStackBlock } from './palletStacking';
import {
  DEFAULT_TRUCK_SETTINGS,
  getMaxPalletsPerTruck,
  getNetStackableHeight,
  getVehicleFloorSettings,
  type BinTimeRoundPlan,
  type MovedOrderSummary,
  type PalletLayer,
  type PalletPlan,
  type PalletSettings,
  type ResolvedOrderItem,
} from '../types/milkrun';
import type { PalletPatternTemplate } from '../types/palletPattern';
import { applySavedPatternsToOrders } from './patternSimulator';
import {
  blocksPalletOnTop,
  buildPalletDraftsForRound,
  getEffectivePackingSettings,
  materializeLayerBoxes,
  round1,
  round3,
  type PalletDraft,
} from './palletizer';

interface PositionedDraft {
  truckNumber: number;
  bayNumber: number;
  tier: number;
  draft: PalletDraft;
}

/**
 * Allocate PalletDrafts across trucks while strictly enforcing:
 * - For '4w' (Closed Box Truck, Direct Floor Load): each draft is 1 4W truck (bay 1, tier 1, isFloorZone: true).
 * - For '6w' (Pallet Truck, floorBays x palletTiers):
 *   2-TIER-FIRST FILLING ORDER from Bay 1 onward:
 *   1) Form complete T-tier stacks pairing (T-1) stackable bases + 1 topOnly pallet on top (Bays 1..k).
 *   2) While >= T stackables remain, form complete T-tier all-stackable stacks (TP-Box x T) in next bays
 *      BEFORE placing any single-tier floor pallets!
 *   3) Place any < T leftover stackables on Tier 1..m of the next bay (pairing 1 topOnly above if available).
 *   4) Place any remaining topOnly pallets alone on empty Tier 1 bays (upper tiers strictly blocked;
 *      increments availableLowerSlots when T >= 2).
 *   Black boxes (TP-Box) never ride above another box type of the same delivery point.
 *   ZERO noPalletStack pallet ever has another pallet stacked at tier > itsTier in the same bay.
 */
export function allocatePalletsToTrucks(
  drafts: PalletDraft[],
  binTime: string,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): {
  pallets: PalletPlan[];
  trucksUsed: number;
  availableLowerSlots: number;
} {
  if (drafts.length === 0) {
    return { pallets: [], trucksUsed: 0, availableLowerSlots: 0 };
  }

  const is4W = settings.vehicleType === '4w';
  const eff = getEffectivePackingSettings(settings);
  const floorBays = Math.max(1, Math.floor(eff.floorBays));
  const palletTiers = Math.max(1, Math.floor(eff.palletTiers));
  const baseH = eff.usePalletBase ? eff.palletBaseHeight : 0;


  const sortDrafts = (list: PalletDraft[]): PalletDraft[] =>
    [...list].sort((a, b) => {
      if (a.hasMovedItems !== b.hasMovedItems) {
        return a.hasMovedItems ? 1 : -1;
      }
      if (Math.abs(b.usedHeight - a.usedHeight) > 0.01) {
        return b.usedHeight - a.usedHeight;
      }
      return b.layers.length - a.layers.length;
    });

  const positioned: PositionedDraft[] = [];
  let truckNumber = 0;
  let availableLowerSlots = 0;

  if (is4W) {
    const sorted = sortDrafts(drafts);
    for (let i = 0; i < sorted.length; i++) {
      truckNumber = i + 1;
      positioned.push({
        truckNumber,
        bayNumber: 1,
        tier: 1,
        draft: sorted[i],
      });
    }
  } else {
    const checkedDrafts = drafts.filter(draft => !draft.isFloorZone).map((draft) => ({
      ...draft, noPalletStack: blocksPalletOnTop(draft.layers),
    }));
    const stackables = sortDrafts(checkedDrafts.filter((d) => !d.noPalletStack));
    const topOnlys = sortDrafts(checkedDrafts.filter((d) => d.noPalletStack));
    const ranks = new Map(checkedDrafts.map((draft) => [draft, loadRank(draft)]));
    const rankOf = (draft: PalletDraft) => ranks.get(draft)!;
    // Black tops accept fewer bases, so when types are mixed they choose theirs first.
    const mixedTypes = new Set(ranks.values()).size > 1;
    /** Same pallets with black at the bottom, or undefined when no order allows it. */
    const arrange = (indices: number[], top?: PalletDraft): number[] | undefined => {
      const ordered = [...indices].sort((a, b) => rankOf(stackables[a]) - rankOf(stackables[b]) || a - b);
      const stack = ordered.map((index) => stackables[index]);
      return keepsBlackAtBottom(top ? [...stack, top] : stack) ? ordered : undefined;
    };

    while (stackables.length > 0 || topOnlys.length > 0) {
      truckNumber++;
      const bayColumns: PalletDraft[][] = Array.from(
        { length: floorBays },
        () => []
      );
      let bay = 0;

      if (palletTiers === 1) {
        // Single-tier truck: fill stackables then topOnlys sequentially from Bay 1
        while (bay < floorBays && stackables.length > 0) {
          bayColumns[bay].push(stackables.shift()!);
          bay++;
        }
        while (bay < floorBays && topOnlys.length > 0) {
          bayColumns[bay].push(topOnlys.shift()!);
          bay++;
        }
      } else {
        // Multi-tier truck (T >= 2): ALWAYS fill full T-tier stacks first from Bay 1 onward!

        const heightLimit = settings.truck6W.height;
        const height = (draft: PalletDraft) => draft.usedHeight + baseH;
        // Pair the tallest compatible base with each cap to reserve shorter bases for taller loads.
        const takePair = (top?: PalletDraft): number[] | undefined => {
          const ranked = stackables.map((_, index) => index)
            .sort((a, b) => height(stackables[b]) - height(stackables[a]));
          if (top) {
            const base = ranked.find((index) =>
              height(stackables[index]) + height(top) <= heightLimit + 1e-6 && arrange([index], top));
            return base === undefined ? undefined : [base];
          }
          const last = ranked.length - 1;
          for (let first = 0; first < last; first++) {
            if (height(stackables[ranked[first]]) + height(stackables[ranked[last]]) > heightLimit + 1e-6) {
              continue;
            }
            for (let partner = first + 1; partner <= last; partner++) {
              if (height(stackables[ranked[first]]) + height(stackables[ranked[partner]]) > heightLimit + 1e-6) continue;
              const pair = arrange([ranked[first], ranked[partner]]);
              if (pair) return pair;
            }
          }
          return undefined;
        };
        const takeStack = (count: number, top?: PalletDraft): number[] | undefined => {
          if (stackables.length < count) return undefined;
          const ranked = stackables.map((_, index) => index)
            .sort((a, b) => height(stackables[a]) - height(stackables[b]));
          const first = Array.from({ length: count }, (_, index) => index);
          const fits = (indices: number[]) =>
            indices.reduce((sum, index) => sum + height(stackables[index]), top ? height(top) : 0)
              <= heightLimit + 1e-6;
          const inOrder = fits(first) ? arrange(first, top) : undefined;
          if (inOrder) return inOrder;
          // Shortest pallets that can share one bay.
          let shortest: number[] = [];
          for (const index of ranked) {
            if (shortest.length === count) break;
            shortest = arrange([...shortest, index], top) ?? shortest;
          }
          return shortest.length === count && fits(shortest) ? shortest : undefined;
        };
        const load = (indices: number[], top?: PalletDraft) => {
          bayColumns[bay].push(...indices.map((index) => stackables[index]));
          for (const index of [...indices].sort((a, b) => b - a)) stackables.splice(index, 1);
          if (top) bayColumns[bay].push(top);
          bay++;
        };

        // Fill the tallest permitted number of tiers first, preferring a top-only cap.
        for (let tiers = palletTiers; tiers >= 2 && bay < floorBays; tiers--) {
          if (tiers === 2) topOnlys.sort((a, b) => height(b) - height(a));
          if (mixedTypes) topOnlys.sort((a, b) => Number(rankOf(a) === 2) - Number(rankOf(b) === 2));
          for (let index = 0; index < topOnlys.length && bay < floorBays;) {
            const top = topOnlys[index];
            const base = tiers === 2 ? takePair(top) : takeStack(tiers - 1, top);
            if (base) {
              load(base, top);
              topOnlys.splice(index, 1);
            } else {
              index++;
            }
          }
          while (bay < floorBays) {
            const stack = tiers === 2 ? takePair() : takeStack(tiers);
            if (!stack) break;
            load(stack);
          }
        }
        while (bay < floorBays && stackables.length) load([0]);

        // Step 4: Place any remaining topOnly pallets alone on empty Tier 1 bays (upper tiers strictly empty)
        while (bay < floorBays && topOnlys.length > 0) {
          bayColumns[bay].push(topOnlys.shift()!);
          availableLowerSlots++;
          bay++;
        }
      }

      // Keep each feasible stack intact. Group equally sized positions by Dock for loading.
      bayColumns.sort((a, b) =>
        b.length - a.length ||
        Number(Boolean(b.at(-1)?.noPalletStack)) - Number(Boolean(a.at(-1)?.noPalletStack)) ||
        (a[0]?.deliveryPoint ?? '').localeCompare(b[0]?.deliveryPoint ?? '') ||
        (a.at(-1)?.deliveryPoint ?? '').localeCompare(b.at(-1)?.deliveryPoint ?? '')
      );

      // Emit positioned drafts ordered by tier asc, bayNumber asc (consistent pallet numbering)
      for (let tierIdx = 0; tierIdx < palletTiers; tierIdx++) {
        for (let b = 0; b < floorBays; b++) {
          const draft = bayColumns[b][tierIdx];
          if (draft) {
            positioned.push({
              truckNumber,
              bayNumber: b + 1,
              tier: tierIdx + 1,
              draft,
            });
          }
        }
      }
    }
  }

  if (!is4W) {
    for (const draft of drafts.filter(draft => draft.isFloorZone)) {
      positioned.push({ truckNumber: ++truckNumber, bayNumber: 1, tier: 1, draft });
    }
  }

  // Materialize PalletPlan objects with exact Z coordinates, suppliers, and utilization metrics
  const pallets: PalletPlan[] = positioned.map((entry, idx) => {
    const palletNumber = idx + 1;
    const { truckNumber: tNum, bayNumber, tier, draft } = entry;

    const layers: PalletLayer[] = [];
    let zCursor = 0;
    let totalBoxVolume = 0;
    let boxCount = 0;
    let hasMovedItems = false;
    // 6W pallets are re-checked from their final layers; floor loads keep their draft flag.
    let noPalletStack = is4W || draft.isFloorZone ? draft.noPalletStack : false;
    const supplierSet = new Set<string>();

    for (let li = 0; li < draft.layers.length; li++) {
      const built = draft.layers[li];
      const placedBoxes = materializeLayerBoxes(
        built,
        binTime,
        palletNumber,
        li,
        zCursor
      );

      for (const pb of placedBoxes) {
        totalBoxVolume += pb.width * pb.length * pb.height;
        boxCount++;
        if (pb.movedFromBinTime) hasMovedItems = true;
        if (pb.noPalletStack) noPalletStack = true;
        if (pb.supplier) supplierSet.add(pb.supplier);
      }

      layers.push({
        layerIndex: li,
        zStart: round3(zCursor),
        height: built.height,
        boxType: built.boxType,
        boxes: placedBoxes,
        areaUtilizationPct: built.areaUtilizationPct,
        unevenSupport: built.unevenSupport,
      });

      zCursor = round3(zCursor + built.height);
    }

    const envelope = draft.isFloorZone ? getVehicleFloorSettings(settings) : eff;
    const netH = getNetStackableHeight(envelope);
    const deckNetVolume = envelope.palletWidth * envelope.palletLength * netH;
    const usedHeight = round3(zCursor);
    const totalHeightWithBase = round3(usedHeight + (draft.isFloorZone ? 0 : baseH));
    const heightUtilizationPct =
      netH > 0 ? Math.min(100, round1((usedHeight / netH) * 100)) : 0;
    const volumeUtilizationPct =
      deckNetVolume > 0
        ? Math.min(100, round1((totalBoxVolume / deckNetVolume) * 100))
        : 0;

    const stackBlockReason = is4W ? undefined : findPalletStackBlock(layers);
    noPalletStack ||= Boolean(stackBlockReason);
    return {
      palletNumber,
      truckNumber: tNum,
      bayNumber,
      tier,
      binTime,
      deliveryPoint: draft.deliveryPoint,
      primaryBoxType: draft.primaryBoxType,
      isMixedRemainder: draft.isMixedRemainder,
      noPalletStack,
      stackBlockReason,
      ...(is4W || draft.isFloorZone ? { isFloorZone: true } : {}),
      suppliers: Array.from(supplierSet).sort(),
      layers,
      usedHeight,
      totalHeightWithBase,
      heightUtilizationPct,
      volumeUtilizationPct,
      boxCount,
      hasMovedItems,
    };
  });

  return {
    pallets,
    trucksUsed: truckNumber,
    availableLowerSlots,
  };
}

/**
 * Pack all valid orders of a single Bin Time round into a complete BinTimeRoundPlan.
 */
export function packBinTimeRound(
  validOrders: ResolvedOrderItem[],
  binTime: string,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  pulledFromNext: MovedOrderSummary[] = [],
  spilledToNext: MovedOrderSummary[] = [],
  savedPatterns: PalletPatternTemplate[] = []
): BinTimeRoundPlan {
  const is4W = settings.vehicleType === '4w';
  const eff = getEffectivePackingSettings(settings);
  const { patternDrafts, remainingOrders } = applySavedPatternsToOrders(
    validOrders.filter(order => !isRackType(order.boxType)),
    savedPatterns,
    settings
  );
  const standardDrafts = buildPalletDraftsForRound(
    [...remainingOrders, ...validOrders.filter(order => isRackType(order.boxType))], settings
  );
  const drafts = [...patternDrafts, ...standardDrafts];
  const { pallets, trucksUsed, availableLowerSlots } = allocatePalletsToTrucks(
    drafts,
    binTime,
    settings
  );

  const totalPallets = pallets.length;
  const maxPerTruck = getMaxPalletsPerTruck(eff);
  const floorLoads = is4W ? [] : pallets.filter(pallet => pallet.isFloorZone);
  const truckCapacityPallets = trucksUsed > 0
    ? (trucksUsed - floorLoads.length) * maxPerTruck + floorLoads.length
    : maxPerTruck;

  const avgPalletHeightUtilizationPct =
    totalPallets === 0
      ? 0
      : round1(
          pallets.reduce((sum, p) => sum + p.heightUtilizationPct, 0) /
            totalPallets
        );

  const avgPalletVolumeUtilizationPct =
    totalPallets === 0
      ? 0
      : round1(
          pallets.reduce((sum, p) => sum + p.volumeUtilizationPct, 0) /
            totalPallets
        );

  // Calculate actual % utilization against 1 single truck capacity (allows > 100% on overflow!)
  const singleTruckNetVol = Math.max(
    0.01,
    eff.palletWidth * eff.palletLength * getNetStackableHeight(eff)
  );
  const totalBoxVolumeAllPallets = pallets.reduce(
    (sum, p) =>
      sum +
      p.layers.reduce(
        (ls, l) =>
          ls +
          l.boxes.reduce((bs, b) => bs + b.width * b.length * b.height, 0),
        0
      ),
    0
  );

  const palletSlotUtilizationPct =
    totalPallets === 0
      ? 0
      : is4W
        ? round1((totalBoxVolumeAllPallets / singleTruckNetVol) * 100)
        : round1((totalPallets / maxPerTruck) * 100);

  const overallUtilizationPct =
    totalPallets === 0
      ? 0
      : is4W
        ? trucksUsed > 1
          ? round1((totalBoxVolumeAllPallets / singleTruckNetVol) * 100)
          : round1(
              avgPalletVolumeUtilizationPct * 0.6 +
                avgPalletHeightUtilizationPct * 0.4
            )
        : totalPallets > maxPerTruck
          ? round1((totalPallets / maxPerTruck) * 100)
          : round1(
              palletSlotUtilizationPct * 0.65 +
                avgPalletHeightUtilizationPct * 0.35
            );

  const floorAreaPct = floorLoads.reduce((sum, load) => sum + (load.layers[0]?.areaUtilizationPct ?? 0), 0);
  const mixedTruckUtilization = floorLoads.length
    ? round1((floorAreaPct + (totalPallets - floorLoads.length) / Math.max(1, maxPerTruck) * 100) / trucksUsed)
    : overallUtilizationPct;
  const roundSuppliers = new Set<string>();
  const roundDeliveryPoints = new Set<string>();
  for (const p of pallets) {
    for (const sup of p.suppliers) {
      roundSuppliers.add(sup);
    }
    if (p.deliveryPoint) {
      roundDeliveryPoints.add(p.deliveryPoint);
    }
  }

  return {
    binTime,
    vehicleType: settings.vehicleType,
    suppliers: Array.from(roundSuppliers).sort(),
    deliveryPoints: Array.from(roundDeliveryPoints).sort(),
    trucksUsed,
    extraTruckRecommended: trucksUsed > 1,
    totalPallets,
    truckCapacityPallets,
    availableLowerSlots,
    palletSlotUtilizationPct,
    avgPalletHeightUtilizationPct,
    overallUtilizationPct: mixedTruckUtilization,
    pallets,
    pulledFromNext,
    spilledToNext,
  };
}
