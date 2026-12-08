import { describe, expect, it } from 'vitest';
import { DEFAULT_BOX_MASTERS, type BoxMasterRecord } from '../../types/boxMaster';
import { DEFAULT_FG_MASTERS, type FgMasterRecord } from '../../types/fgMaster';
import {
  DEFAULT_TRUCK_SETTINGS,
  getNetStackableHeight,
  type MilkRunPlanResult,
  type OrderRow,
  type PalletSettings,
} from '../../types/milkrun';
import { DEFAULT_SAMPLE_ORDERS } from '../../data/sampleData';
import {
  boxesOverlap2D,
  calculateMilkRunPlan,
  isTouchingOuterEdge,
} from '../index';

const BOUND_EPS = 1e-6;

/**
 * Exhaustive invariant verifier applied to every MilkRunPlanResult.
 * Enforces 100% of Phase 4 physical, geometric, and business rules with zero tolerance.
 */
function assertAllPlanInvariants(
  plan: MilkRunPlanResult,
  sourceOrders?: OrderRow[]
): void {
  const { settings } = plan;
  const netH = getNetStackableHeight(settings);
  const baseH = settings.usePalletBase ? settings.palletBaseHeight : 0;

  let sumTrucks = 0;
  let sumPallets = 0;
  let sumBoxes = 0;
  let sumExtra = 0;

  for (const round of plan.rounds) {
    sumTrucks += round.trucksUsed;
    sumPallets += round.totalPallets;
    sumExtra += Math.max(0, round.trucksUsed - 1);
    expect(round.pallets.length).toBe(round.totalPallets);
    expect(round.extraTruckRecommended).toBe(round.trucksUsed > 1);

    // Track (truckNumber, bayNumber) -> map of tier -> noPalletStack
    const bayTiers = new Map<string, Map<number, boolean>>();
    const occupiedSlots = new Set<string>();

    for (let pIdx = 0; pIdx < round.pallets.length; pIdx++) {
      const pallet = round.pallets[pIdx];
      expect(pallet.palletNumber).toBe(pIdx + 1);
      expect(pallet.binTime).toBe(round.binTime);

      // Dynamic bay & tier bounds
      expect(Number.isInteger(pallet.bayNumber)).toBe(true);
      expect(pallet.bayNumber).toBeGreaterThanOrEqual(1);
      expect(pallet.bayNumber).toBeLessThanOrEqual(settings.floorBays);
      expect(Number.isInteger(pallet.tier)).toBe(true);
      expect(pallet.tier).toBeGreaterThanOrEqual(1);
      expect(pallet.tier).toBeLessThanOrEqual(settings.palletTiers);

      const slotKey = `${pallet.truckNumber}-${pallet.bayNumber}-${pallet.tier}`;
      expect(occupiedSlots.has(slotKey)).toBe(false);
      occupiedSlots.add(slotKey);

      const bayKey = `${pallet.truckNumber}-${pallet.bayNumber}`;
      let tiersMap = bayTiers.get(bayKey);
      if (!tiersMap) {
        tiersMap = new Map<number, boolean>();
        bayTiers.set(bayKey, tiersMap);
      }
      tiersMap.set(pallet.tier, pallet.noPalletStack);

      // Height limits
      expect(pallet.usedHeight).toBeGreaterThan(0);
      expect(pallet.usedHeight).toBeLessThanOrEqual(netH + BOUND_EPS);
      expect(pallet.totalHeightWithBase).toBeLessThanOrEqual(
        settings.palletMaxTotalHeight + BOUND_EPS
      );
      expect(
        Math.abs(pallet.totalHeightWithBase - (pallet.usedHeight + baseH))
      ).toBeLessThanOrEqual(1e-3);

      let expectedZ = 0;
      let countedBoxes = 0;
      let anyNoPalletStack = false;
      let anyMoved = false;

      for (let lIdx = 0; lIdx < pallet.layers.length; lIdx++) {
        const layer = pallet.layers[lIdx];
        expect(layer.layerIndex).toBe(lIdx);
        expect(Math.abs(layer.zStart - expectedZ)).toBeLessThanOrEqual(1e-3);
        expect(layer.boxes.length).toBeGreaterThan(0);

        let maxBoxH = 0;
        for (let i = 0; i < layer.boxes.length; i++) {
          const box = layer.boxes[i];
          countedBoxes++;
          sumBoxes++;
          if (box.noPalletStack) anyNoPalletStack = true;
          if (box.movedFromBinTime) anyMoved = true;
          if (box.height > maxBoxH) maxBoxH = box.height;

          // Strict 3D boundaries
          expect(box.x).toBeGreaterThanOrEqual(-BOUND_EPS);
          expect(box.y).toBeGreaterThanOrEqual(-BOUND_EPS);
          expect(box.x + box.width).toBeLessThanOrEqual(
            settings.palletWidth + BOUND_EPS
          );
          expect(box.y + box.length).toBeLessThanOrEqual(
            settings.palletLength + BOUND_EPS
          );
          expect(box.z).toBeGreaterThanOrEqual(-BOUND_EPS);
          expect(Math.abs(box.z - layer.zStart)).toBeLessThanOrEqual(1e-3);
          expect(box.z + box.height).toBeLessThanOrEqual(netH + BOUND_EPS);

          // Outward-facing perimeter rule
          expect(
            isTouchingOuterEdge(
              box.x,
              box.y,
              box.width,
              box.length,
              settings,
              box.labelEdge
            )
          ).toBe(true);

          // Zero 2D overlaps inside the layer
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
      expect(pallet.noPalletStack).toBe(anyNoPalletStack);
      expect(pallet.hasMovedItems).toBe(anyMoved);
    }

    // Verify per-bay vertical stacking invariants:
    // 1) No floating tiers (tier t > 1 requires tier t - 1 present)
    // 2) ZERO pallets stacked above any noPalletStack === true pallet!
    for (const tiersMap of bayTiers.values()) {
      const sortedTiers = Array.from(tiersMap.keys()).sort((a, b) => a - b);
      for (let i = 0; i < sortedTiers.length; i++) {
        expect(sortedTiers[i]).toBe(i + 1);
        if (i < sortedTiers.length - 1) {
          const isLowerNoStack = tiersMap.get(sortedTiers[i]) === true;
          expect(isLowerNoStack).toBe(false);
        }
      }
    }
  }

  expect(plan.totalTrucks).toBe(sumTrucks);
  expect(plan.totalPallets).toBe(sumPallets);
  expect(plan.totalBoxes).toBe(sumBoxes);
  expect(plan.extraTrucksNeeded).toBe(sumExtra);

  // Box quantity conservation
  if (sourceOrders) {
    const requestedTotal = sourceOrders.reduce(
      (s, o) => s + Math.max(0, Math.floor(o.qtyBox)),
      0
    );
    const unplacedTotal = plan.unplacedOrders.reduce(
      (s, u) => s + u.unplacedQty,
      0
    );
    expect(plan.totalBoxes + unplacedTotal).toBe(requestedTotal);
  }
}

describe('Phase 4 Milk Run Engine (FG/Box Master, Dynamic Settings, Bin Time Balancing)', () => {
  it('handles empty orders cleanly', () => {
    const plan = calculateMilkRunPlan(
      [],
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, []);
    expect(plan.rounds).toHaveLength(0);
    expect(plan.totalTrucks).toBe(0);
    expect(plan.totalPallets).toBe(0);
    expect(plan.avgUtilizationPct).toBe(0);
    expect(plan.extraTrucksNeeded).toBe(0);
  });

  it('auto-resolves FG -> Box Master, applies yellow-column overrides, and reports missing/oversized rows in unplacedOrders', () => {
    const orders: OrderRow[] = [
      // Auto-lookup FG-1001 -> TP-01 (0.55x0.40x0.25, TP-Box)
      { id: 'o1', fgCode: 'FG-1001', partName: '', qtyBox: 6, binTime: '08:00' },
      // Override dimensions (rotated fit 1.15 x 0.50 -> 0.50 x 1.15)
      {
        id: 'o2',
        fgCode: 'FG-1001',
        partName: 'Custom Long Part',
        qtyBox: 2,
        binTime: '08:00',
        boxTypeOverride: 'Custom-Crate',
        widthOverride: 1.15,
        lengthOverride: 0.50,
        heightOverride: 0.30,
      },
      // Missing FG code with no overrides -> unplacedOrders
      { id: 'o3', fgCode: 'FG-UNKNOWN', partName: 'Unknown', qtyBox: 5, binTime: '08:00' },
      // Oversized height (1.15m > 1.10m net) -> unplacedOrders (H never rotated!)
      {
        id: 'o4',
        fgCode: 'FG-1001',
        partName: 'Too Tall',
        qtyBox: 3,
        binTime: '08:00',
        heightOverride: 1.15,
      },
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    expect(plan.unplacedOrders).toHaveLength(2);
    expect(plan.unplacedOrders.map((u) => u.order.id).sort()).toEqual(['o3', 'o4']);
    expect(plan.totalBoxes).toBe(8);
  });

  it('stacks CB1 boxes multi-layer inside 1 pallet (boxStackable=true) while strictly enforcing noPalletStack across tiers', () => {
    // 1) 12 boxes of CB1-M (0.45x0.55x0.30): 4/layer x 3 layers = 0.90m -> 1 single pallet!
    const singleCb1Orders: OrderRow[] = [
      { id: 'cb-1', fgCode: 'FG-1004', partName: 'Harness', qtyBox: 12, binTime: '08:00' },
    ];
    const singlePlan = calculateMilkRunPlan(
      singleCb1Orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(singlePlan, singleCb1Orders);
    expect(singlePlan.totalPallets).toBe(1);
    expect(singlePlan.rounds[0].pallets[0].layers).toHaveLength(3);
    expect(singlePlan.rounds[0].pallets[0].noPalletStack).toBe(true);

    // 2) 12 CB1-M pallets (144 boxes) with 0 TP-Box -> MUST need 2 trucks (10 on Tier 1 Truck 1 + 2 on Tier 1 Truck 2)
    const manyCb1Orders: OrderRow[] = [
      { id: 'cb-many', fgCode: 'FG-1004', partName: 'Harness', qtyBox: 144, binTime: '08:00' },
    ];
    const manyPlan = calculateMilkRunPlan(
      manyCb1Orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(manyPlan, manyCb1Orders);
    expect(manyPlan.totalPallets).toBe(12);
    expect(manyPlan.totalTrucks).toBe(2);
    expect(manyPlan.extraTrucksNeeded).toBe(1);
    expect(manyPlan.rounds[0].availableLowerSlots).toBe(12);
    expect(manyPlan.rounds[0].pallets.every((p) => p.tier === 1)).toBe(true);

    // 3) Custom box with boxStackable=false MUST cap at 1 layer per pallet
    const customBoxMasters: BoxMasterRecord[] = [
      ...DEFAULT_BOX_MASTERS,
      {
        id: 'bm-frag-single',
        boxNo: 'FRAG-1L',
        boxType: 'Glass Rack',
        width: 0.55,
        length: 0.40,
        height: 0.25,
        color: '#ef4444',
        noPalletStack: true,
        boxStackable: false,
      },
    ];
    const customFgMasters: FgMasterRecord[] = [
      ...DEFAULT_FG_MASTERS,
      { id: 'fg-glass', fgCode: 'FG-GLASS', partName: 'Windshield', boxNo: 'FRAG-1L' },
    ];
    const glassOrders: OrderRow[] = [
      { id: 'g1', fgCode: 'FG-GLASS', partName: 'Windshield', qtyBox: 12, binTime: '08:00' },
    ];
    const glassPlan = calculateMilkRunPlan(
      glassOrders,
      customFgMasters,
      customBoxMasters,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(glassPlan, glassOrders);
    // 12 boxes = 2 layers -> MUST become 2 separate pallets because boxStackable === false
    expect(glassPlan.totalPallets).toBe(2);
    expect(glassPlan.rounds[0].pallets.every((p) => p.layers.length === 1)).toBe(true);
  });

  it('enforces 1 Box Type per full pallet and consolidates partial remainders inheriting noPalletStack', () => {
    // 1 full TP-01 pallet (24 boxes = 1.00m) + 1 partial TP-01 layer (6 boxes = 0.25m, <55%)
    // + 1 partial CB1-M layer (4 boxes = 0.30m, <55%, noPalletStack=true)
    // => Expect: 1 pure TP-Box pallet (isMixedRemainder: false, noPalletStack: false)
    //          + 1 consolidated mixed remainder pallet (isMixedRemainder: true, noPalletStack: true, TP-Box bottom, CB1 top)
    const orders: OrderRow[] = [
      { id: 'm1', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 30, binTime: '08:00' },
      { id: 'm2', fgCode: 'FG-1004', partName: 'Harness', qtyBox: 4, binTime: '08:00' },
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    expect(plan.totalPallets).toBe(2);
    const purePallet = plan.rounds[0].pallets.find((p) => !p.isMixedRemainder);
    const mixedPallet = plan.rounds[0].pallets.find((p) => p.isMixedRemainder);
    expect(purePallet).toBeDefined();
    expect(mixedPallet).toBeDefined();

    expect(purePallet!.primaryBoxType).toBe('TP-Box');
    expect(purePallet!.noPalletStack).toBe(false);
    expect(purePallet!.tier).toBe(1);

    // Mixed remainder inherits noPalletStack=true, stacks TP-Box on bottom & CB1 on top, and sits on Tier 2 above pure TP-Box!
    expect(mixedPallet!.noPalletStack).toBe(true);
    expect(mixedPallet!.layers[0].boxType).toBe('TP-Box');
    expect(mixedPallet!.layers[1].boxType).toBe('CB1');
    expect(mixedPallet!.tier).toBe(2);
    expect(mixedPallet!.bayNumber).toBe(purePallet!.bayNumber);
  });

  it('supports floor-load mode (usePalletBase=false => 1.23m net height) and custom floorBays/palletTiers', () => {
    // 16 boxes of TP-02 (0.55x0.60x0.30): 4/layer x 4 layers = 1.20m
    // - With pallet base (netH = 1.10m): needs 2 pallets (3 layers + 1 layer)
    // - Without pallet base (netH = 1.23m): fits on 1 single pallet (4 layers = 1.20m)!
    const orders: OrderRow[] = [
      { id: 'fl-1', fgCode: 'FG-1002', partName: 'Cross Member', qtyBox: 16, binTime: '08:00' },
    ];

    const withBase = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      { ...DEFAULT_TRUCK_SETTINGS, usePalletBase: true }
    );
    assertAllPlanInvariants(withBase, orders);
    expect(withBase.totalPallets).toBe(2);

    const floorLoadSettings: PalletSettings = {
      ...DEFAULT_TRUCK_SETTINGS,
      usePalletBase: false,
    };
    const floorLoad = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      floorLoadSettings
    );
    assertAllPlanInvariants(floorLoad, orders);
    expect(floorLoad.totalPallets).toBe(1);
    expect(floorLoad.rounds[0].pallets[0].usedHeight).toBeCloseTo(1.20, 3);
    expect(floorLoad.rounds[0].pallets[0].totalHeightWithBase).toBeCloseTo(1.20, 3);

    // Custom 4 floor bays x 3 tiers (12 pallets/truck): 8 TP-Box + 4 CB1 fit in 1 truck
    const customTruckSettings: PalletSettings = {
      ...DEFAULT_TRUCK_SETTINGS,
      floorBays: 4,
      palletTiers: 3,
    };
    const customTruckOrders: OrderRow[] = [
      { id: 'ct-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 192, binTime: '08:00' }, // 8 TP pallets
      { id: 'ct-cb', fgCode: 'FG-1004', partName: 'CB1', qtyBox: 48, binTime: '08:00' }, // 4 CB1 pallets
    ];
    const customTruckPlan = calculateMilkRunPlan(
      customTruckOrders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      customTruckSettings
    );
    assertAllPlanInvariants(customTruckPlan, customTruckOrders);
    expect(customTruckPlan.totalTrucks).toBe(1);
    expect(customTruckPlan.totalPallets).toBe(12);
    // All 4 CB1 pallets sit strictly on Tier 3 above Tier 1+2 TP-Box bases
    const cb1Pallets = customTruckPlan.rounds[0].pallets.filter((p) => p.noPalletStack);
    expect(cb1Pallets).toHaveLength(4);
    expect(cb1Pallets.every((p) => p.tier === 3)).toBe(true);
  });

  it('balances Bin Time rounds sequentially (pull backward, spill forward, and flags extraTruckRecommended on final round overflow)', () => {
    // Round 08:00: 10 TP-Box (under-full, 10 open Tier 2 slots)
    // Round 10:00: 17 TP-Box + 15 CB1 = 32 pallets (supplies 10 CB1 to 08:00, still 22 > 20 -> spills 2 TP forward to 13:00!)
    // Round 13:00: 25 TP-Box + 2 spilled TP = 27 pallets (final round overflows 1 truck -> extraTruckRecommended = true!)
    const orders: OrderRow[] = [
      { id: 'r1-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 240, binTime: '08:00' }, // 10 TP
      { id: 'r2-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 408, binTime: '10:00' }, // 17 TP
      { id: 'r2-cb', fgCode: 'FG-1004', partName: 'CB1', qtyBox: 180, binTime: '10:00' }, // 15 CB1
      { id: 'r3-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 600, binTime: '13:00' }, // 25 TP
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    expect(plan.rounds.map((r) => r.binTime)).toEqual(['08:00', '10:00', '13:00']);

    // 08:00 pulled 10 CB1 pallets from 10:00 -> 20 pallets in 1 truck
    expect(plan.rounds[0].trucksUsed).toBe(1);
    expect(plan.rounds[0].totalPallets).toBe(20);
    expect(plan.rounds[0].pulledFromNext.length).toBeGreaterThan(0);

    // 10:00 spilled excess 2 TP pallets forward to 13:00 -> 20 pallets in 1 truck
    expect(plan.rounds[1].trucksUsed).toBe(1);
    expect(plan.rounds[1].totalPallets).toBe(20);
    expect(plan.rounds[1].spilledToNext.length).toBeGreaterThan(0);

    // Final round 13:00 has 27 pallets -> 2 trucks, extraTruckRecommended = true
    expect(plan.rounds[2].trucksUsed).toBe(2);
    expect(plan.rounds[2].extraTruckRecommended).toBe(true);
    expect(plan.extraTrucksNeeded).toBe(1);
  });

  it('validates DEFAULT_SAMPLE_ORDERS end-to-end across all 3 Bin Time rounds with zero violations', () => {
    const plan = calculateMilkRunPlan(
      DEFAULT_SAMPLE_ORDERS,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, DEFAULT_SAMPLE_ORDERS);

    expect(plan.unplacedOrders).toHaveLength(0);
    expect(plan.rounds.map((r) => r.binTime)).toEqual(['08:00', '10:00', '13:00']);

    // 08:00 starts under-full -> pulls balanced TP-Box + CB1/Color from 10:00 up to 20 pallets (1 truck)
    expect(plan.rounds[0].trucksUsed).toBe(1);
    expect(plan.rounds[0].totalPallets).toBe(20);
    expect(plan.rounds[0].pulledFromNext.length).toBeGreaterThan(0);

    // 10:00 fits cleanly in 1 truck after supplying 08:00 (and spilling if any excess remains)
    expect(plan.rounds[1].trucksUsed).toBe(1);
    expect(plan.rounds[1].totalPallets).toBeLessThanOrEqual(20);

    // 13:00 fits cleanly in 1 truck -> total 3 trucks, 0 extra trucks needed
    expect(plan.rounds[2].trucksUsed).toBe(1);
    expect(plan.rounds[2].extraTruckRecommended).toBe(false);
    expect(plan.totalTrucks).toBe(3);
    expect(plan.extraTrucksNeeded).toBe(0);
    expect(plan.totalPallets).toBeGreaterThanOrEqual(50);
    expect(plan.totalPallets).toBeLessThanOrEqual(60);
  });
});
