import { BoxItem, LoadPlanResult } from '../types/milkrun';
import { buildCoreLoadPlan } from './loadBalancer';
import { TaggedBoxItem } from './palletizer';
import { applyRecommendations, buildRecommendation } from './recommender';

/**
 * Main client-side entry point for the Milk Run 3D Palletization,
 * Mixed-Pallet Load Balancing, and <90% Smart Recommendation Engine.
 *
 * Enforces all physical and business constraints:
 * - Pallet deck: 1.10 m (W) x 1.20 m (L), Base: 0.13 m, Net Stackable H: 1.10 m (Total <= 1.23 m)
 * - Truck capacity: 20 Pallets/Truck arranged as 10 floor bays (2x5) x 2 vertical tiers (Tier 1 & Tier 2)
 * - 2D X-Y rotation only (height H is never rotated)
 * - Outward-facing perimeter/2-row label rule (every box touches at least one outer pallet edge)
 * - BLACK (TP-Box): multi-layer stackable & load-bearing base
 * - CB1, FB1, FC1, FV1, FZ1, SN1: strictly max 1 layer per pallet, always top-most, never double-stacked
 * - Utilization formula: overallUtilizationPct = round1(palletSlotUtilizationPct * 0.65 + avgPalletHeightUtilizationPct * 0.35)
 * - Recommendation triggers when overallUtilizationPct < 90% (or palletSlotUtilizationPct < 90% with next-cycle items available)
 */
export function calculateMilkRunPlan(
  items: BoxItem[],
  fromNextCycleIds?: ReadonlySet<string>
): LoadPlanResult {
  const currentTagged: TaggedBoxItem[] = items
    .filter((item) => item.cycle === 'current')
    .map((item) => ({
      item,
      fromNextCycle: Boolean(fromNextCycleIds?.has(item.id)),
    }));

  const corePlan = buildCoreLoadPlan(currentTagged);
  const recommendation = buildRecommendation(items, corePlan);

  return {
    ...corePlan,
    recommendation,
  };
}

export { applyRecommendations };

export {
  validateBoxItemFit,
  getSingleSkuLayerCapacity,
  isBoxWithinPalletBounds,
  isTouchingOuterEdge,
  boxesOverlap2D,
} from './palletizer';

export { buildCoreLoadPlan } from './loadBalancer';
export { buildRecommendation } from './recommender';
