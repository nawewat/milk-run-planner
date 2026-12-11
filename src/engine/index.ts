import type { BoxMasterRecord } from '../types/boxMaster';
import { resolveOrderRows, type FgMasterRecord } from '../types/fgMaster';
import {
  DEFAULT_4W_SETTINGS,
  DEFAULT_6W_SETTINGS,
  DEFAULT_TRUCK_SETTINGS,
  type MilkRunPlanResult,
  type OrderRow,
  type PalletSettings,
} from '../types/milkrun';
import type { PalletPatternTemplate } from '../types/palletPattern';
import { balanceBinTimeRounds } from './binTimeBalancer';
import { partitionPlaceableOrders, round1 } from './palletizer';

/**
 * Main client-side entry point for the Phase 6 Milk Run Load Planning & 3D Palletization Engine.
 *
 * Supports both:
 * - 6W Pallet Truck ('6w'): Tightly touching centered outer-ring pallet packing (zero center gap),
 *   1 Box Type per pallet + remainder consolidation, and 2-tier-first bay allocation.
 * - 4W Closed Box Truck ('4w'): Direct floor loading inside truck4W (default 1.70x3.00x1.70m,
 *   no pallets), zero air gaps, stacking noPalletStack=false bases below noPalletStack=true tops.
 */
export function calculateMilkRunPlan(
  orders: OrderRow[],
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  savedPatterns: PalletPatternTemplate[] = []
): MilkRunPlanResult {
  const t4 = settings.truck4W ?? DEFAULT_4W_SETTINGS;
  const t6 = settings.truck6W ?? DEFAULT_6W_SETTINGS;
  const normalizedSettings: PalletSettings = {
    vehicleName: settings.vehicleName,
    floorWheelArches: settings.floorWheelArches,
    vehicleType: settings.vehicleType === '4w' ? '4w' : '6w',
    truck4W: {
      width: Math.max(0.3, t4.width),
      length: Math.max(0.3, t4.length),
      height: Math.max(0.3, t4.height),
    },
    truck6W: {
      width: Math.max(0.5, t6.width),
      length: Math.max(0.5, t6.length),
      height: Math.max(0.5, t6.height),
    },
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

  const ordersByDate = new Map<string, typeof valid>();
  for (const order of valid) {
    const date = order.date ?? '';
    const day = ordersByDate.get(date) ?? [];
    day.push(order);
    ordersByDate.set(date, day);
  }
  const rounds = [...ordersByDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, day]) =>
      balanceBinTimeRounds(day, normalizedSettings, savedPatterns)
        .map((round) => ({ ...round, date: date || undefined }))
    );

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
  getEffectivePackingSettings,
  validateOrderItemFit,
  partitionPlaceableOrders,
  getSingleOrderLayerCapacity,
  getSingleOrderPalletCapacity,
  isBoxWithinPalletBounds,
  isTouchingOuterEdge,
  isBoxOutwardFacing,
  chooseOutwardLabelEdge,
  boxesOverlap2D,
  buildPalletDraftsForRound,
} from './palletizer';

export { allocatePalletsToTrucks, packBinTimeRound } from './loadBalancer';
export { balanceBinTimeRounds, compareBinTimes } from './binTimeBalancer';
export {
  simulateMixedPallet,
  applySavedPatternsToOrders,
  type SimulationResult,
} from './patternSimulator';
