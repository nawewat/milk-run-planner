import {
  DEFAULT_TRUCK_SETTINGS,
  getMaxPalletsPerTruck,
  getNetStackableHeight,
  type BinTimeRoundPlan,
  type MovedOrderSummary,
  type PalletLayer,
  type PalletPlan,
  type PalletSettings,
  type ResolvedOrderItem,
} from '../types/milkrun';
import {
  buildPalletDraftsForRound,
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
 * Allocate PalletDrafts across trucks of (floorBays x palletTiers) slots while strictly
 * enforcing noPalletStack:
 * - Stackable pallets (noPalletStack === false, e.g. TP-Box) fill Tier 1 first.
 * - Top-only pallets (noPalletStack === true, e.g. CB1, Color Box, mixed remainder with fragile)
 *   sit on upper tiers directly above stackable bases whenever available.
 * - Remaining stackable pallets stack on upper tiers above stackable bases (e.g. TP-Box x 2 tiers).
 * - Excess top-only pallets sit alone on empty Tier 1 bays with upper tiers strictly empty,
 *   incrementing availableLowerSlots (since a stackable TP-Box pallet could slide underneath).
 * - ZERO noPalletStack pallet ever has another pallet stacked at tier > itsTier in the same bay.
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

  const floorBays = Math.max(1, Math.floor(settings.floorBays));
  const palletTiers = Math.max(1, Math.floor(settings.palletTiers));
  const netH = getNetStackableHeight(settings);
  const baseH = settings.usePalletBase ? settings.palletBaseHeight : 0;
  const palletNetVolume = settings.palletWidth * settings.palletLength * netH;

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

  const stackables = sortDrafts(drafts.filter((d) => !d.noPalletStack));
  const topOnlys = sortDrafts(drafts.filter((d) => d.noPalletStack));

  const positioned: PositionedDraft[] = [];
  let truckNumber = 0;
  let availableLowerSlots = 0;

  while (stackables.length > 0 || topOnlys.length > 0) {
    truckNumber++;
    const bayColumns: PalletDraft[][] = Array.from(
      { length: floorBays },
      () => []
    );

    // Step 1: Fill Tier 1 (floor) bays with stackable pallets (TP-Box)
    for (let b = 0; b < floorBays; b++) {
      if (stackables.length === 0) break;
      bayColumns[b].push(stackables.shift()!);
    }

    // Step 2: For 3+ tier trucks, fill intermediate tiers (2 .. palletTiers - 1) with stackables
    for (let tierIdx = 1; tierIdx < palletTiers - 1; tierIdx++) {
      for (let b = 0; b < floorBays; b++) {
        if (stackables.length === 0) break;
        const col = bayColumns[b];
        if (col.length === tierIdx && !col[tierIdx - 1].noPalletStack) {
          col.push(stackables.shift()!);
        }
      }
    }

    // Step 3: Place topOnly (noPalletStack) pallets on upper tier directly above stackable bases
    if (palletTiers >= 2) {
      for (let b = 0; b < floorBays; b++) {
        if (topOnlys.length === 0) break;
        const col = bayColumns[b];
        if (
          col.length >= 1 &&
          col.length < palletTiers &&
          !col[col.length - 1].noPalletStack
        ) {
          col.push(topOnlys.shift()!);
        }
      }
    }

    // Step 4: Stack remaining stackable pallets onto open upper tiers above stackable bases
    for (let tierIdx = 1; tierIdx < palletTiers; tierIdx++) {
      for (let b = 0; b < floorBays; b++) {
        if (stackables.length === 0) break;
        const col = bayColumns[b];
        if (col.length === tierIdx && !col[tierIdx - 1].noPalletStack) {
          col.push(stackables.shift()!);
        }
      }
    }

    // Step 5: Place any remaining topOnly pallets alone on empty Tier 1 bays (upper tiers strictly empty)
    for (let b = 0; b < floorBays; b++) {
      if (topOnlys.length === 0) break;
      const col = bayColumns[b];
      if (col.length === 0) {
        col.push(topOnlys.shift()!);
        if (palletTiers >= 2) {
          availableLowerSlots++;
        }
      }
    }

    // Collect positioned drafts ordered by tier asc, bayNumber asc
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

  // Materialize PalletPlan objects with exact Z coordinates and utilization metrics
  const pallets: PalletPlan[] = positioned.map((entry, idx) => {
    const palletNumber = idx + 1;
    const { truckNumber: tNum, bayNumber, tier, draft } = entry;

    const layers: PalletLayer[] = [];
    let zCursor = 0;
    let totalBoxVolume = 0;
    let boxCount = 0;
    let hasMovedItems = false;
    let noPalletStack = false;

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
      }

      layers.push({
        layerIndex: li,
        zStart: round3(zCursor),
        height: built.height,
        boxType: built.boxType,
        boxes: placedBoxes,
        areaUtilizationPct: built.areaUtilizationPct,
      });

      zCursor = round3(zCursor + built.height);
    }

    const usedHeight = round3(zCursor);
    const totalHeightWithBase = round3(usedHeight + baseH);
    const heightUtilizationPct =
      netH > 0 ? Math.min(100, round1((usedHeight / netH) * 100)) : 0;
    const volumeUtilizationPct =
      palletNetVolume > 0
        ? Math.min(100, round1((totalBoxVolume / palletNetVolume) * 100))
        : 0;

    return {
      palletNumber,
      truckNumber: tNum,
      bayNumber,
      tier,
      binTime,
      primaryBoxType: draft.primaryBoxType,
      isMixedRemainder: draft.isMixedRemainder,
      noPalletStack,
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
  spilledToNext: MovedOrderSummary[] = []
): BinTimeRoundPlan {
  const drafts = buildPalletDraftsForRound(validOrders, settings);
  const { pallets, trucksUsed, availableLowerSlots } = allocatePalletsToTrucks(
    drafts,
    binTime,
    settings
  );

  const totalPallets = pallets.length;
  const maxPerTruck = getMaxPalletsPerTruck(settings);
  const truckCapacityPallets =
    trucksUsed > 0 ? trucksUsed * maxPerTruck : maxPerTruck;

  const palletSlotUtilizationPct =
    totalPallets === 0
      ? 0
      : Math.min(100, round1((totalPallets / truckCapacityPallets) * 100));

  const avgPalletHeightUtilizationPct =
    totalPallets === 0
      ? 0
      : round1(
          pallets.reduce((sum, p) => sum + p.heightUtilizationPct, 0) /
            totalPallets
        );

  const overallUtilizationPct =
    totalPallets === 0
      ? 0
      : Math.min(
          100,
          round1(
            palletSlotUtilizationPct * 0.65 +
              avgPalletHeightUtilizationPct * 0.35
          )
        );

  return {
    binTime,
    trucksUsed,
    extraTruckRecommended: trucksUsed > 1,
    totalPallets,
    truckCapacityPallets,
    availableLowerSlots,
    palletSlotUtilizationPct,
    avgPalletHeightUtilizationPct,
    overallUtilizationPct,
    pallets,
    pulledFromNext,
    spilledToNext,
  };
}
