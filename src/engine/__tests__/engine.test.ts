import { describe, expect, it } from 'vitest';
import {
  BOX_CATEGORIES,
  BoxCategory,
  BoxItem,
  LoadPlanResult,
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  TRUCK_FLOOR_BAYS,
  TRUCK_MAX_PALLETS,
  TRUCK_PALLET_TIERS,
  UTILIZATION_THRESHOLD,
  isStackableBase,
  isTopOnlyCategory,
} from '../../types/milkrun';
import { SAMPLE_PRESETS, clonePresetItems } from '../../data/sampleData';
import {
  applyRecommendations,
  boxesOverlap2D,
  calculateMilkRunPlan,
  isTouchingOuterEdge,
} from '../index';

const BOUND_EPS = 1e-6;

function makeBox(overrides: Partial<BoxItem> & Pick<BoxItem, 'id' | 'sku' | 'category'>): BoxItem {
  return {
    name: overrides.sku,
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 6,
    cycle: 'current',
    ...overrides,
  };
}

/**
 * Exhaustive invariant verifier applied to every single LoadPlanResult in this test suite.
 * Enforces 100% of physical, geometric, and business rules with zero tolerance for violations.
 */
function assertAllInvariants(plan: LoadPlanResult, sourceItems?: BoxItem[]): void {
  const expectedTrucks =
    plan.totalPallets === 0
      ? 0
      : Math.ceil(plan.totalPallets / TRUCK_MAX_PALLETS);
  expect(plan.trucksUsed).toBe(expectedTrucks);
  expect(plan.pallets.length).toBe(plan.totalPallets);

  const placedByItemId = new Map<string, number>();
  const sourceById = new Map<string, BoxItem>();
  if (sourceItems) {
    for (const item of sourceItems) {
      sourceById.set(item.id, item);
    }
  }

  const occupiedSlots = new Set<string>();
  const tier1Bays = new Set<string>();

  for (let pIdx = 0; pIdx < plan.pallets.length; pIdx++) {
    const pallet = plan.pallets[pIdx];
    expect(pallet.palletNumber).toBe(pIdx + 1);
    expect(pallet.truckNumber).toBe(Math.floor(pIdx / TRUCK_MAX_PALLETS) + 1);

    // 10 floor bays x 2 tiers truck allocation invariants
    expect(pallet.bayNumber).toBeGreaterThanOrEqual(1);
    expect(pallet.bayNumber).toBeLessThanOrEqual(TRUCK_FLOOR_BAYS);
    expect(Number.isInteger(pallet.bayNumber)).toBe(true);
    expect(pallet.tier === 1 || pallet.tier === 2).toBe(true);
    expect(pallet.tier).toBeLessThanOrEqual(TRUCK_PALLET_TIERS);

    const slotKey = `${pallet.truckNumber}-${pallet.bayNumber}-${pallet.tier}`;
    expect(occupiedSlots.has(slotKey)).toBe(false);
    occupiedSlots.add(slotKey);

    const bayKey = `${pallet.truckNumber}-${pallet.bayNumber}`;
    if (pallet.tier === 1) {
      tier1Bays.add(bayKey);
    } else {
      // Tier 2 MUST sit directly above an occupied Tier 1 bay
      expect(tier1Bays.has(bayKey)).toBe(true);
    }

    // Height envelope limits (1.10 m net, 1.23 m total with 0.13 m base)
    expect(pallet.usedHeight).toBeGreaterThan(0);
    expect(pallet.usedHeight).toBeLessThanOrEqual(PALLET_NET_HEIGHT + BOUND_EPS);
    expect(pallet.totalHeightWithBase).toBeLessThanOrEqual(
      PALLET_MAX_TOTAL_HEIGHT + BOUND_EPS
    );
    expect(
      Math.abs(pallet.totalHeightWithBase - (pallet.usedHeight + PALLET_BASE_HEIGHT))
    ).toBeLessThanOrEqual(1e-3);

    // Stacking rule: max 1 FRAGILE layer per pallet, strictly top-most
    const fragileLayerIndices = pallet.layers
      .filter((l) => l.categoryGroup === 'FRAGILE')
      .map((l) => l.layerIndex);
    expect(fragileLayerIndices.length).toBeLessThanOrEqual(1);
    if (fragileLayerIndices.length === 1) {
      expect(fragileLayerIndices[0]).toBe(pallet.layers.length - 1);
    }

    let expectedZ = 0;
    let countedBoxes = 0;
    let hasNext = false;

    for (let lIdx = 0; lIdx < pallet.layers.length; lIdx++) {
      const layer = pallet.layers[lIdx];
      expect(layer.layerIndex).toBe(lIdx);
      expect(Math.abs(layer.zStart - expectedZ)).toBeLessThanOrEqual(1e-3);
      expect(layer.boxes.length).toBeGreaterThan(0);

      let maxBoxH = 0;

      for (let i = 0; i < layer.boxes.length; i++) {
        const box = layer.boxes[i];
        countedBoxes++;
        if (box.fromNextCycle) hasNext = true;
        placedByItemId.set(box.itemId, (placedByItemId.get(box.itemId) ?? 0) + 1);

        if (box.height > maxBoxH) maxBoxH = box.height;

        // Category group purity
        if (layer.categoryGroup === 'BLACK') {
          expect(isStackableBase(box.category)).toBe(true);
        } else {
          expect(isTopOnlyCategory(box.category)).toBe(true);
        }

        // Strict pallet 3D boundaries (zero overhang)
        expect(box.x).toBeGreaterThanOrEqual(-BOUND_EPS);
        expect(box.y).toBeGreaterThanOrEqual(-BOUND_EPS);
        expect(box.x + box.width).toBeLessThanOrEqual(PALLET_WIDTH + BOUND_EPS);
        expect(box.y + box.length).toBeLessThanOrEqual(PALLET_LENGTH + BOUND_EPS);
        expect(box.z).toBeGreaterThanOrEqual(-BOUND_EPS);
        expect(Math.abs(box.z - layer.zStart)).toBeLessThanOrEqual(1e-3);
        expect(box.z + box.height).toBeLessThanOrEqual(PALLET_NET_HEIGHT + BOUND_EPS);

        // Outward-facing perimeter rule: every box MUST touch its assigned outer edge
        expect(
          isTouchingOuterEdge(box.x, box.y, box.width, box.length, box.labelEdge)
        ).toBe(true);

        // 2D rotation only — height H is NEVER rotated
        const orig = sourceById.get(box.itemId);
        if (orig) {
          expect(Math.abs(box.height - orig.height)).toBeLessThanOrEqual(BOUND_EPS);
          if (box.rotated) {
            expect(Math.abs(box.width - orig.length)).toBeLessThanOrEqual(BOUND_EPS);
            expect(Math.abs(box.length - orig.width)).toBeLessThanOrEqual(BOUND_EPS);
          } else {
            expect(Math.abs(box.width - orig.width)).toBeLessThanOrEqual(BOUND_EPS);
            expect(Math.abs(box.length - orig.length)).toBeLessThanOrEqual(BOUND_EPS);
          }
        }

        // Zero 2D overlap within the same layer
        for (let j = i + 1; j < layer.boxes.length; j++) {
          const other = layer.boxes[j];
          expect(
            boxesOverlap2D(
              box.x,
              box.y,
              box.width,
              box.length,
              other.x,
              other.y,
              other.width,
              other.length
            )
          ).toBe(false);
        }
      }

      expect(Math.abs(layer.height - maxBoxH)).toBeLessThanOrEqual(1e-3);
      expectedZ = Math.round((expectedZ + layer.height) * 1000) / 1000;
    }

    expect(Math.abs(pallet.usedHeight - expectedZ)).toBeLessThanOrEqual(1e-3);
    expect(pallet.boxCount).toBe(countedBoxes);
    expect(pallet.hasNextCycleItems).toBe(hasNext);
  }

  // Quantity conservation for current-cycle items
  if (sourceItems) {
    const unplacedById = new Map<string, number>();
    for (const u of plan.unplacedItems) {
      unplacedById.set(u.item.id, (unplacedById.get(u.item.id) ?? 0) + u.unplacedQty);
    }

    for (const item of sourceItems) {
      if (item.cycle !== 'current' || item.quantity <= 0) continue;
      const placed = placedByItemId.get(item.id) ?? 0;
      const unplaced = unplacedById.get(item.id) ?? 0;
      expect(placed + unplaced).toBe(Math.floor(item.quantity));
    }
  }
}

describe('Milk Run 3D Palletization & Load Balancing Engine', () => {
  it('handles empty item lists cleanly', () => {
    const plan = calculateMilkRunPlan([]);
    expect(plan.trucksUsed).toBe(0);
    expect(plan.totalPallets).toBe(0);
    expect(plan.overallUtilizationPct).toBe(0);
    expect(plan.pallets).toHaveLength(0);
    expect(plan.unplacedItems).toHaveLength(0);
    expect(plan.recommendation.triggered).toBe(false);
  });

  it('rejects oversized height or footprint into unplacedItems and never rotates height H', () => {
    const items: BoxItem[] = [
      // Tall box (H = 1.15 > 1.10) even though W & L are tiny -> MUST be unplaced (no H rotation)
      makeBox({
        id: 'tall-1',
        sku: 'TALL-01',
        category: 'BLACK',
        width: 0.40,
        length: 0.40,
        height: 1.15,
        quantity: 3,
      }),
      // Footprint too wide in both orientations (1.15 x 1.15 > 1.10 x 1.20)
      makeBox({
        id: 'wide-1',
        sku: 'WIDE-01',
        category: 'CB1',
        width: 1.15,
        length: 1.15,
        height: 0.30,
        quantity: 2,
      }),
      // Fits ONLY when rotated 90° in X-Y plane (1.15 x 0.50 -> 0.50 x 1.15)
      makeBox({
        id: 'rot-1',
        sku: 'ROT-01',
        category: 'BLACK',
        width: 1.15,
        length: 0.50,
        height: 0.30,
        quantity: 2,
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.unplacedItems).toHaveLength(2);
    expect(plan.unplacedItems.map((u) => u.item.id).sort()).toEqual(['tall-1', 'wide-1']);
    expect(plan.totalPallets).toBe(1);
    expect(plan.pallets[0].boxCount).toBe(2);
    for (const box of plan.pallets[0].layers[0].boxes) {
      expect(box.rotated).toBe(true);
      expect(box.width).toBeCloseTo(0.50, 5);
      expect(box.length).toBeCloseTo(1.15, 5);
      expect(box.height).toBeCloseTo(0.30, 5);
    }
  });

  it('uses 2D rotation to maximize boxes per layer while keeping height upright', () => {
    // 0.40 (W) x 0.55 (L): unrotated fits 2x2=4, rotated 90° (0.55 x 0.40) fits 2x3=6 (100% area)
    const items: BoxItem[] = [
      makeBox({
        id: 'opt-rot',
        sku: 'OPT-ROT',
        category: 'BLACK',
        width: 0.40,
        length: 0.55,
        height: 0.25,
        quantity: 6,
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.totalPallets).toBe(1);
    expect(plan.pallets[0].layers).toHaveLength(1);
    expect(plan.pallets[0].layers[0].boxes).toHaveLength(6);
    expect(plan.pallets[0].layers[0].areaUtilizationPct).toBe(100);
    expect(plan.pallets[0].layers[0].boxes.every((b) => b.rotated)).toBe(true);
  });

  it('enforces outward-facing perimeter rule with zero trapped interior boxes even for small boxes', () => {
    // 0.25 x 0.25 boxes: naive grid would place 4x4=16 with 4 trapped interior boxes.
    // Perimeter ring MUST keep every single box touching an outer edge (left/right/front/back).
    const items: BoxItem[] = [
      makeBox({
        id: 'small-1',
        sku: 'SML-25',
        category: 'BLACK',
        width: 0.25,
        length: 0.25,
        height: 0.25,
        quantity: 30,
      }),
      // Medium non-flush width (0.50 x 0.40) must flush right column to x = 1.10 (gap in center)
      makeBox({
        id: 'med-1',
        sku: 'MED-50',
        category: 'FB1',
        width: 0.50,
        length: 0.40,
        height: 0.28,
        quantity: 6,
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    // Every single placed box across all pallets and layers touches an outer edge
    for (const pallet of plan.pallets) {
      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          expect(
            isTouchingOuterEdge(box.x, box.y, box.width, box.length, box.labelEdge)
          ).toBe(true);
        }
      }
    }
  });

  it('strictly prevents double-stacking or placing anything on top of all 6 top-only types (CB1, FB1, FC1, FV1, FZ1, SN1)', () => {
    const fragileCats: BoxCategory[] = BOX_CATEGORIES.filter((c) => c !== 'BLACK');
    expect(fragileCats).toEqual(['CB1', 'FB1', 'FC1', 'FV1', 'FZ1', 'SN1']);

    for (const cat of fragileCats) {
      const items: BoxItem[] = [
        // 12 boxes = 2 full layers of short (0.20 m) fragile boxes -> MUST take 2 separate pallets!
        makeBox({
          id: `f-${cat}`,
          sku: `${cat}-TEST`,
          category: cat,
          width: 0.55,
          length: 0.40,
          height: 0.20,
          quantity: 12,
        }),
        // 6 short BLACK boxes -> MUST sit underneath one of the fragile layers, NEVER on top
        makeBox({
          id: `b-${cat}`,
          sku: `BLK-UNDER-${cat}`,
          category: 'BLACK',
          width: 0.55,
          length: 0.40,
          height: 0.20,
          quantity: 6,
        }),
      ];

      const plan = calculateMilkRunPlan(items);
      assertAllInvariants(plan, items);

      expect(plan.totalPallets).toBe(2);
      const mixedPallets = plan.pallets.filter((p) => p.palletType === 'MIXED');
      const topOnlyPallets = plan.pallets.filter((p) => p.palletType === 'TOP_ONLY');
      expect(mixedPallets).toHaveLength(1);
      expect(topOnlyPallets).toHaveLength(1);
      expect(mixedPallets[0].layers[0].categoryGroup).toBe('BLACK');
      expect(mixedPallets[0].layers[1].categoryGroup).toBe('FRAGILE');
    }
  });

  it('allocates 10 floor bays x 2 tiers per truck with sturdy pallets on Tier 1 and Tier 2 stacked strictly above Tier 1', () => {
    // 5 BLACK_ONLY + 6 MIXED (with FZ1) + 4 TOP_ONLY (with SN1) -> 15 pallets on 1 truck:
    // Actually BLACK will pair under fragile first, so build:
    // 10 fragile layers (6 FZ1 + 4 SN1) + enough BLACK to create 5 BLACK_ONLY + 10 MIXED?
    // Or test pure BLACK_ONLY + TOP_ONLY separation via height:
    // 6 tall FZ1 (0.95 m) + 4 tall SN1 (0.95 m) + 5 BLACK (0.35 m x 3 = 1.05 m -> cannot fit under 0.95 m!)
    // => 5 BLACK_ONLY + 10 TOP_ONLY = 15 pallets!
    const items: BoxItem[] = [
      makeBox({
        id: 't-blk',
        sku: 'TP-STURDY',
        category: 'BLACK',
        width: 0.55,
        length: 0.60,
        height: 0.35,
        quantity: 60, // 15 layers -> 5 BLACK_ONLY pallets (1.05 m each)
      }),
      makeBox({
        id: 't-fz1',
        sku: 'FZ1-TALL',
        category: 'FZ1',
        width: 0.35,
        length: 0.54,
        height: 0.95,
        quantity: 36, // 6 TOP_ONLY pallets (cannot pair with 0.35 m BLACK since 0.95+0.35 > 1.10)
      }),
      makeBox({
        id: 't-sn1',
        sku: 'SN1-TALL',
        category: 'SN1',
        width: 0.35,
        length: 0.28,
        height: 0.95,
        quantity: 40, // 4 TOP_ONLY pallets
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.trucksUsed).toBe(1);
    expect(plan.totalPallets).toBe(15);

    const tier1 = plan.pallets.filter((p) => p.tier === 1);
    const tier2 = plan.pallets.filter((p) => p.tier === 2);
    expect(tier1).toHaveLength(TRUCK_FLOOR_BAYS); // 10 floor bays filled first
    expect(tier2).toHaveLength(5);

    // All 5 sturdy BLACK_ONLY pallets MUST be placed in Tier 1 (bays 1..5)
    expect(tier1.slice(0, 5).every((p) => p.palletType === 'BLACK_ONLY')).toBe(true);
    // All Tier 2 pallets must occupy bays 1..5 directly above Tier 1
    expect(tier2.map((p) => p.bayNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it('maximizes mixed-pallet height utilization (BLACK base + FRAGILE top) and stacks BLACK up to 1.10 m', () => {
    const items: BoxItem[] = [
      // 3 layers of BLACK (3 x 0.25 = 0.75 m) + 1 layer of CB1 (0.32 m) = 1.07 m -> 1 MIXED pallet!
      makeBox({
        id: 'mix-blk',
        sku: 'BLK-MIX',
        category: 'BLACK',
        width: 0.55,
        length: 0.40,
        height: 0.25,
        quantity: 18,
      }),
      makeBox({
        id: 'mix-cb1',
        sku: 'CB1-MIX',
        category: 'CB1',
        width: 0.55,
        length: 0.40,
        height: 0.32,
        quantity: 6,
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.totalPallets).toBe(1);
    expect(plan.pallets[0].palletType).toBe('MIXED');
    expect(plan.pallets[0].layers).toHaveLength(4);
    expect(plan.pallets[0].usedHeight).toBeCloseTo(1.07, 3);
    expect(plan.pallets[0].totalHeightWithBase).toBeCloseTo(1.20, 3);
  });

  it('triggers < 90% recommendation, lifts utilization without overflowing trucks, and applyRecommendations matches projection', () => {
    const preset = SAMPLE_PRESETS.find((p) => p.id === 'under-utilized')!;
    const items = clonePresetItems(preset);

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.trucksUsed).toBe(1);
    expect(plan.totalPallets).toBeLessThan(18);
    expect(plan.overallUtilizationPct).toBeLessThan(UTILIZATION_THRESHOLD);

    // Recommendation engine MUST trigger and find strong next-cycle pulls
    expect(plan.recommendation.triggered).toBe(true);
    expect(plan.recommendation.recommendedItems.length).toBeGreaterThan(0);
    expect(plan.recommendation.projectedPlan).toBeDefined();

    const projected = plan.recommendation.projectedPlan!;
    assertAllInvariants(projected);

    // Must improve utilization significantly and stay strictly within 1 truck (<= 20 pallets)
    expect(projected.trucksUsed).toBe(1);
    expect(projected.totalPallets).toBeLessThanOrEqual(TRUCK_MAX_PALLETS);
    expect(projected.overallUtilizationPct).toBeGreaterThanOrEqual(UTILIZATION_THRESHOLD);
    expect(projected.overallUtilizationPct).toBeGreaterThan(plan.overallUtilizationPct);
    expect(projected.pallets.some((p) => p.hasNextCycleItems)).toBe(true);

    // Applying recommendations must produce the exact projected utilization and pallet count
    const appliedItems = applyRecommendations(items, plan.recommendation);
    const appliedPlan = calculateMilkRunPlan(appliedItems);
    assertAllInvariants(appliedPlan, appliedItems);

    expect(appliedPlan.trucksUsed).toBe(projected.trucksUsed);
    expect(appliedPlan.totalPallets).toBe(projected.totalPallets);
    expect(appliedPlan.overallUtilizationPct).toBeCloseTo(
      projected.overallUtilizationPct,
      1
    );
  });

  it('never overflows into an extra truck even with excessive next-cycle inventory', () => {
    const items: BoxItem[] = [
      makeBox({
        id: 'cur-blk',
        sku: 'BLK-CUR',
        category: 'BLACK',
        width: 0.55,
        length: 0.40,
        height: 0.25,
        quantity: 240, // 40 layers -> 10 full BLACK_ONLY pallets (50% slot util)
        cycle: 'current',
      }),
      makeBox({
        id: 'huge-next-blk',
        sku: 'BLK-HUGE-NEXT',
        category: 'BLACK',
        width: 0.55,
        length: 0.40,
        height: 0.25,
        quantity: 600, // 100 layers -> would be 25 pallets if pulled naively!
        cycle: 'next',
      }),
    ];

    const plan = calculateMilkRunPlan(items);
    assertAllInvariants(plan, items);

    expect(plan.trucksUsed).toBe(1);
    expect(plan.recommendation.triggered).toBe(true);
    expect(plan.recommendation.projectedPlan).toBeDefined();
    expect(plan.recommendation.projectedPlan!.trucksUsed).toBe(1);
    expect(plan.recommendation.projectedPlan!.totalPallets).toBeLessThanOrEqual(
      TRUCK_MAX_PALLETS
    );
    expect(plan.recommendation.projectedPlan!.overallUtilizationPct).toBeGreaterThanOrEqual(
      UTILIZATION_THRESHOLD
    );
  });

  it('validates all 3 sample presets end-to-end with zero constraint violations', () => {
    // 1. under-utilized
    const underItems = clonePresetItems(
      SAMPLE_PRESETS.find((p) => p.id === 'under-utilized')!
    );
    const underPlan = calculateMilkRunPlan(underItems);
    assertAllInvariants(underPlan, underItems);
    expect(underPlan.trucksUsed).toBe(1);
    expect(underPlan.overallUtilizationPct).toBeLessThan(UTILIZATION_THRESHOLD);
    expect(underPlan.recommendation.triggered).toBe(true);

    // 2. balanced-full
    const balancedItems = clonePresetItems(
      SAMPLE_PRESETS.find((p) => p.id === 'balanced-full')!
    );
    const balancedPlan = calculateMilkRunPlan(balancedItems);
    assertAllInvariants(balancedPlan, balancedItems);
    expect(balancedPlan.trucksUsed).toBe(1);
    expect(balancedPlan.totalPallets).toBeGreaterThanOrEqual(18);
    expect(balancedPlan.totalPallets).toBeLessThanOrEqual(TRUCK_MAX_PALLETS);
    expect(balancedPlan.overallUtilizationPct).toBeGreaterThanOrEqual(UTILIZATION_THRESHOLD);
    expect(balancedPlan.recommendation.triggered).toBe(false);

    // 3. overflow-multi-truck
    const overflowItems = clonePresetItems(
      SAMPLE_PRESETS.find((p) => p.id === 'overflow-multi-truck')!
    );
    const overflowPlan = calculateMilkRunPlan(overflowItems);
    assertAllInvariants(overflowPlan, overflowItems);
    expect(overflowPlan.trucksUsed).toBe(2);
    expect(overflowPlan.totalPallets).toBeGreaterThan(TRUCK_MAX_PALLETS);
    expect(
      overflowPlan.pallets.filter((p) => p.truckNumber === 1).length
    ).toBe(TRUCK_MAX_PALLETS);
    expect(
      overflowPlan.pallets.filter((p) => p.truckNumber === 2).length
    ).toBe(overflowPlan.totalPallets - TRUCK_MAX_PALLETS);
    if (overflowPlan.recommendation.projectedPlan) {
      assertAllInvariants(overflowPlan.recommendation.projectedPlan);
      expect(overflowPlan.recommendation.projectedPlan.trucksUsed).toBe(2);
    }
  });
});
