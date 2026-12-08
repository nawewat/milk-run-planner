import type { BoxMasterRecord } from '../types/boxMaster';
import { resolveOrderRows, type FgMasterRecord } from '../types/fgMaster';
import {
  DEFAULT_TRUCK_SETTINGS,
  type MilkRunPlanResult,
  type OrderRow,
  type PalletSettings,
} from '../types/milkrun';
import { balanceBinTimeRounds } from './binTimeBalancer';
import { partitionPlaceableOrders, round1 } from './palletizer';

/**
 * Main client-side entry point for the Phase 4 Milk Run Load Planning & 3D Palletization Engine.
 *
 * Pipeline:
 * 1. Resolves raw OrderRows against FG Master -> Box Master (with optional yellow-column overrides).
 * 2. Routes missing master mappings or oversized/invalid dimensions into unplacedOrders.
 * 3. Packs each Bin Time round: 1 Box Type per pallet (multi-layer if boxStackable=true,
 *    strictly 1 layer if boxStackable=false), outward-facing perimeter 2D rotation, plus
 *    cross-type partial remainder consolidation inheriting noPalletStack.
 * 4. Places pallets on Floor Bays x Tiers trucks enforcing strict noPalletStack (zero pallets above).
 * 5. Sequentially balances Bin Time rounds (pull backward when under-full, spill forward when > 1 truck,
 *    flagging extraTruckRecommended on the final round if > 1 truck remains).
 */
export function calculateMilkRunPlan(
  orders: OrderRow[],
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): MilkRunPlanResult {
  const normalizedSettings: PalletSettings = {
    floorBays: Math.max(1, Math.floor(settings.floorBays)),
    palletTiers: Math.max(1, Math.floor(settings.palletTiers)),
    palletWidth: settings.palletWidth,
    palletLength: settings.palletLength,
    palletMaxTotalHeight: settings.palletMaxTotalHeight,
    usePalletBase: settings.usePalletBase,
    palletBaseHeight: settings.palletBaseHeight,
  };

  const resolved = resolveOrderRows(orders, fgMasters, boxMasters);
  const { valid, unplaced } = partitionPlaceableOrders(
    resolved,
    normalizedSettings
  );

  const rounds = balanceBinTimeRounds(valid, normalizedSettings);

  let totalTrucks = 0;
  let totalPallets = 0;
  let totalBoxes = 0;
  let extraTrucksNeeded = 0;

  for (const r of rounds) {
    totalTrucks += r.trucksUsed;
    totalPallets += r.totalPallets;
    extraTrucksNeeded += Math.max(0, r.trucksUsed - 1);
    for (const p of r.pallets) {
      totalBoxes += p.boxCount;
    }
  }

  const activeRounds = rounds.filter((r) => r.trucksUsed > 0);
  const avgUtilizationPct =
    activeRounds.length === 0
      ? 0
      : round1(
          activeRounds.reduce((sum, r) => sum + r.overallUtilizationPct, 0) /
            activeRounds.length
        );

  return {
    rounds,
    totalTrucks,
    totalPallets,
    totalBoxes,
    avgUtilizationPct,
    extraTrucksNeeded,
    unplacedOrders: unplaced,
    settings: normalizedSettings,
  };
}

export {
  validateOrderItemFit,
  partitionPlaceableOrders,
  getSingleOrderLayerCapacity,
  getSingleOrderPalletCapacity,
  isBoxWithinPalletBounds,
  isTouchingOuterEdge,
  boxesOverlap2D,
  buildPalletDraftsForRound,
} from './palletizer';

export { allocatePalletsToTrucks, packBinTimeRound } from './loadBalancer';
export { balanceBinTimeRounds, compareBinTimes } from './binTimeBalancer';
