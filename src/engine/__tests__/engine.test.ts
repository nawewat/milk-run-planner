import { findPalletStackBlock, resolveBoxStack } from '../palletStacking';
import { planningSettingsForVehicle, vehiclesForSettings } from '../../types/vehicleMaster';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BOX_MASTERS, type BoxMasterRecord } from '../../types/boxMaster';
import { DEFAULT_FG_MASTERS, type FgMasterRecord } from '../../types/fgMaster';
import {
  compute6WLayoutFromDims,
  DEFAULT_4W_SETTINGS,
  DEFAULT_TRUCK_SETTINGS,
  type OrderRow,
  type PalletSettings,
} from '../../types/milkrun';
import { DEFAULT_SAMPLE_ORDERS } from '../../data/sampleData';
import {
  calculateMilkRunPlan,
  chooseOutwardLabelEdge,
  simulateMixedPallet,
} from '../index';
import type { PalletPatternTemplate } from '../../types/palletPattern';

import { assertAllPlanInvariants, BOUND_EPS } from './planInvariants';

describe('Phase 6 Milk Run Engine (Tight Packing, 2-Tier-First, 4W Floor Load, Suppliers & 3-Color)', () => {
  it('keeps legacy truck dimensions and uses the selected vehicle master geometry', () => {
    const legacy = {
      ...DEFAULT_TRUCK_SETTINGS, vehicleType: '4w' as const,
      truck4W: { width: 1.9, length: 3.4, height: 1.8 },
    };
    expect(planningSettingsForVehicle(legacy).truck4W).toEqual(legacy.truck4W);
    const profile = {
      id: 'ten-wheel', name: '10W North', category: '10-wheel' as const, loadingMode: 'pallet' as const,
      width: 2.3, length: 9.6, height: 2.5, floorBays: 16, palletTiers: 2,
    };
    const settings = planningSettingsForVehicle({
      ...legacy, selectedVehicleId: profile.id, vehicleProfiles: [...vehiclesForSettings(legacy), profile],
    });
    const order = { ...DEFAULT_SAMPLE_ORDERS[0], qtyBox: 1 };
    const plan = calculateMilkRunPlan([order], DEFAULT_FG_MASTERS, DEFAULT_BOX_MASTERS, settings);
    expect(plan.settings.vehicleName).toBe(profile.name);
    expect(plan.settings.truck6W.length).toBe(9.6);
    expect(plan.rounds[0].truckCapacityPallets).toBe(32);
  });

  it('finds an outward tag for each edge box and rejects a surrounded center', () => {
    const grid = Array.from({ length: 9 }, (_, index) => ({
      x: index % 3 * 0.4, y: Math.floor(index / 3) * 0.4, width: 0.4, length: 0.4,
    }));
    expect(chooseOutwardLabelEdge(grid[4], grid, 'front')).toBeNull();
    const outerRing = grid.filter((_, index) => index !== 4);
    expect(outerRing.every((box) => chooseOutwardLabelEdge(box, outerRing, 'front'))).toBe(true);
    expect(chooseOutwardLabelEdge(grid[1], grid, 'back')).toBe('front');
  });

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

  it('packs adjacent boxes tightly touching with zero unnecessary center air gap (Image 1 fix)', () => {
    // 4 boxes of CB1-M (0.45 x 0.55 x 0.30) on 1.10 x 1.20 pallet:
    // Must sit tightly side-by-side (0.00m gap between columns and rows!), centered on pallet.
    const orders: OrderRow[] = [
      { id: 'tight-1', fgCode: 'FG-1004', partName: 'Harness', qtyBox: 4, binTime: '08:00' },
    ];
    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    const boxes = plan.rounds[0].pallets[0].layers[0].boxes;
    expect(boxes).toHaveLength(4);

    // Distinct X starts must be separated by exact box width (zero air gap!)
    const xs = Array.from(new Set(boxes.map((b) => b.x))).sort((a, b) => a - b);
    const ys = Array.from(new Set(boxes.map((b) => b.y))).sort((a, b) => a - b);
    expect(xs).toHaveLength(2);
    expect(ys).toHaveLength(2);
    expect(xs[1] - xs[0]).toBeCloseTo(boxes[0].width, 5);
    expect(ys[1] - ys[0]).toBeCloseTo(boxes[0].length, 5);
  });

  it('fills 2-tier stacks first from Bay 1 onward BEFORE placing single-tier floor pallets', () => {
    // Exact scenario: 10 TP-Box + 5 CB1 on 10 bays x 2 tiers:
    // - Bays 1..5: Tier 1 TP-Box + Tier 2 CB1 (10 pallets)
    // - Bays 6..7: Tier 1 TP-Box + Tier 2 TP-Box (4 pallets)
    // - Bay 8: Tier 1 TP-Box (1 pallet)
    // - Bays 9..10: completely empty!
    const orders: OrderRow[] = [
      { id: 't2-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 240, binTime: '08:00' }, // 10 TP-Box
      { id: 't2-cb', fgCode: 'FG-1004', partName: 'CB1', qtyBox: 60, binTime: '08:00' }, // 5 CB1
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    expect(plan.totalTrucks).toBe(1);
    expect(plan.totalPallets).toBe(15);

    const pallets = plan.rounds[0].pallets;
    const byBay = new Map<number, typeof pallets>();
    for (const p of pallets) {
      const list = byBay.get(p.bayNumber) ?? [];
      list.push(p);
      byBay.set(p.bayNumber, list);
    }

    // Bays 1..5: paired Tier 1 TP-Box + Tier 2 CB1
    for (let bay = 1; bay <= 5; bay++) {
      const col = byBay.get(bay) ?? [];
      expect(col).toHaveLength(2);
      const t1 = col.find((p) => p.tier === 1)!;
      const t2 = col.find((p) => p.tier === 2)!;
      expect(t1.noPalletStack).toBe(false);
      expect(t2.noPalletStack).toBe(true);
    }

    // Bays 6..7: full 2-tier TP-Box stacks
    for (let bay = 6; bay <= 7; bay++) {
      const col = byBay.get(bay) ?? [];
      expect(col).toHaveLength(2);
      expect(col.every((p) => !p.noPalletStack)).toBe(true);
    }

    // Bay 8: single leftover TP-Box on Tier 1
    expect(byBay.get(8)).toHaveLength(1);
    expect(byBay.get(8)![0].tier).toBe(1);

    // Bays 9..10: completely empty
    expect(byBay.get(9)).toBeUndefined();
    expect(byBay.get(10)).toBeUndefined();
  });

  it('supports 4-Wheel Closed Box Truck direct floor loading (1.70x3.00x1.70m, NO pallets)', () => {
    const settings4W: PalletSettings = {
      ...DEFAULT_TRUCK_SETTINGS,
      vehicleType: '4w',
      truck4W: { ...DEFAULT_4W_SETTINGS },
    };

    const orders: OrderRow[] = [
      { id: '4w-1', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 42, binTime: '08:00' }, // TP-01 (stackable base)
      { id: '4w-2', fgCode: 'FG-1006', partName: 'ECU', qtyBox: 20, binTime: '08:00' }, // FB1 (noPalletStack top)
      { id: '4w-3', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 42, binTime: '10:00' },
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      settings4W
    );
    assertAllPlanInvariants(plan, orders);

    expect(plan.unplacedOrders).toHaveLength(0);
    expect(plan.rounds[0].vehicleType).toBe('4w');
    expect(plan.rounds[0].trucksUsed).toBe(1);

    const truck1 = plan.rounds[0].pallets[0];
    expect(truck1.isFloorZone).toBe(true);
    expect(truck1.bayNumber).toBe(1);
    expect(truck1.tier).toBe(1);
    // Zero pallet base deducted in 4W floor load
    expect(truck1.totalHeightWithBase).toBeCloseTo(truck1.usedHeight, 5);
    expect(truck1.usedHeight).toBeLessThanOrEqual(DEFAULT_4W_SETTINGS.height + BOUND_EPS);
  });

  it('propagates supplier, rimColor, and baseColor onto PlacedBox, PalletPlan, and BinTimeRoundPlan', () => {
    const orders: OrderRow[] = [
      { id: 's1', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 24, binTime: '08:00' }, // SUP-A, TP-01
      { id: 's2', fgCode: 'FG-1006', partName: 'ECU', qtyBox: 50, binTime: '08:00' }, // SUP-C, FB1
    ];

    const plan = calculateMilkRunPlan(
      orders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, orders);

    const round = plan.rounds[0];
    const sup1 = DEFAULT_FG_MASTERS.find((f) => f.fgCode === 'FG-1001')!.supplier;
    const sup2 = DEFAULT_FG_MASTERS.find((f) => f.fgCode === 'FG-1006')!.supplier;
    expect(round.suppliers).toEqual(Array.from(new Set([sup1, sup2])).sort());

    const fb1Master = DEFAULT_BOX_MASTERS.find((b) => b.boxNo === 'FB1')!;
    const fb1Box = round.pallets
      .flatMap((p) => p.layers)
      .flatMap((l) => l.boxes)
      .find((b) => b.boxNo === 'FB1')!;

    expect(fb1Box).toBeDefined();
    expect(fb1Box.supplier).toBe(sup2);
    expect(fb1Box.rimColor).toBe(fb1Master.rimColor);
    expect(fb1Box.baseColor).toBe(fb1Master.baseColor);
  });

  it('auto-resolves FG -> Box Master, applies overrides, and reports missing/oversized rows in unplacedOrders', () => {
    const orders: OrderRow[] = [
      { id: 'o1', fgCode: 'FG-1001', partName: '', qtyBox: 6, binTime: '08:00' },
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
      { id: 'o3', fgCode: 'FG-UNKNOWN', partName: 'Unknown', qtyBox: 5, binTime: '08:00' },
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

  it('stacks CB1 multi-layer inside 1 pallet while strictly enforcing noPalletStack and boxStackable=false', () => {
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
      {
        id: 'fg-glass',
        fgCode: 'FG-GLASS',
        partName: 'Windshield',
        supplier: 'SUP-G',
        boxNo: 'FRAG-1L',
      },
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
    expect(glassPlan.totalTrucks).toBe(1);
    expect(glassPlan.rounds[0].pallets[0]).toMatchObject({
      isFloorZone: true, tier: 1, usedHeight: 0.25, totalHeightWithBase: 0.25,
    });
    expect(glassPlan.rounds[0].pallets[0].boxCount).toBe(12);

    const mixedPlan = calculateMilkRunPlan(
      [...glassOrders,
        { ...glassOrders[0], id: 'g2', deliveryPoint: '7E', qtyBox: 2 },
        { id: 'm1', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 4, binTime: '08:00' },
      ],
      customFgMasters, customBoxMasters, DEFAULT_TRUCK_SETTINGS,
    );
    const mixedLoads = mixedPlan.rounds[0].pallets;
    const rackLoads = mixedLoads.filter(load => load.isFloorZone);
    expect(rackLoads.map(load => load.deliveryPoint).sort()).toEqual(['7D', '7E']);
    expect(rackLoads.map(load => load.boxCount).sort((a, b) => a - b)).toEqual([2, 12]);
    expect(new Set(mixedLoads.map(load => load.truckNumber)).size).toBe(3);
    expect(rackLoads.every(load => load.tier === 1 && load.layers.length === 1 &&
      load.layers[0].boxes.every(box => box.z === 0))).toBe(true);
    expect(glassPlan.rounds[0].pallets.every((p) => p.layers.length === 1)).toBe(true);
  });

  it('consolidates partial remainders inheriting noPalletStack and supports floor-load mode (usePalletBase=false)', () => {
    const mixedOrders: OrderRow[] = [
      { id: 'm1', fgCode: 'FG-1001', partName: 'Bracket', qtyBox: 30, binTime: '08:00' },
      { id: 'm2', fgCode: 'FG-1004', partName: 'Harness', qtyBox: 4, binTime: '08:00' },
    ];
    const mixedPlan = calculateMilkRunPlan(
      mixedOrders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(mixedPlan, mixedOrders);
    expect(mixedPlan.totalPallets).toBe(2);
    const purePallet = mixedPlan.rounds[0].pallets.find((p) => !p.isMixedRemainder)!;
    const mixedPallet = mixedPlan.rounds[0].pallets.find((p) => p.isMixedRemainder)!;
    expect(purePallet.tier).toBe(1);
    expect(mixedPallet.noPalletStack).toBe(true);
    expect(mixedPallet.tier).toBe(2);
    expect(mixedPallet.bayNumber).toBe(purePallet.bayNumber);

    // Floor-load mode (usePalletBase: false => 1.23m net height)
    const flOrders: OrderRow[] = [
      { id: 'fl-1', fgCode: 'FG-1002', partName: 'Cross Member', qtyBox: 16, binTime: '08:00' },
    ];
    const floorLoad = calculateMilkRunPlan(
      flOrders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      { ...DEFAULT_TRUCK_SETTINGS, usePalletBase: false }
    );
    assertAllPlanInvariants(floorLoad, flOrders);
    expect(floorLoad.totalPallets).toBe(1);
    expect(floorLoad.rounds[0].pallets[0].usedHeight).toBeCloseTo(1.20, 3);
    expect(floorLoad.rounds[0].pallets[0].totalHeightWithBase).toBeCloseTo(1.20, 3);
  });

  it.each([0.65, 0.75])('combines two tall partial pallets with enough deck area (second height %s)', (secondHeight) => {
    const boxMasters: BoxMasterRecord[] = [
      { ...DEFAULT_BOX_MASTERS[0], boxNo: 'A', boxType: 'Type A', width: 0.5, length: 0.55, height: 0.65, boxStackable: false },
      { ...DEFAULT_BOX_MASTERS[1], boxNo: 'B', boxType: 'Type B', width: 0.5, length: 0.55, height: secondHeight, boxStackable: false },
    ];
    const fgMasters: FgMasterRecord[] = [
      { id: 'fg-a', fgCode: 'A', partName: 'Part A', supplier: 'MITH', boxNo: 'A' },
      { id: 'fg-b', fgCode: 'B', partName: 'Part B', supplier: 'MITH', boxNo: 'B' },
    ];
    const options = { qtyBox: 1, binTime: '10:00', date: '2026-12-11', deliveryPoint: '7E' } as const;
    const orders: OrderRow[] = [
      { ...options, id: 'a', fgCode: 'A', partName: 'Part A' },
      { ...options, id: 'b', fgCode: 'B', partName: 'Part B' },
    ];
    const plan = calculateMilkRunPlan(orders, fgMasters, boxMasters, DEFAULT_TRUCK_SETTINGS);
    assertAllPlanInvariants(plan, orders);
    expect(plan.totalPallets).toBe(1);
    expect(plan.rounds[0].pallets[0].layers).toHaveLength(1);

    const differentDocks = [orders[0], { ...orders[1], deliveryPoint: '7D' }];
    expect(calculateMilkRunPlan(differentDocks, fgMasters, boxMasters, DEFAULT_TRUCK_SETTINGS).totalPallets).toBe(2);

    const tooWide = boxMasters.map((box) => ({ ...box, width: 0.8, length: 0.86 }));
    expect(calculateMilkRunPlan(orders, fgMasters, tooWide, DEFAULT_TRUCK_SETTINGS).totalPallets).toBe(2);
  });

  it('repacks two multi-layer pallets after reducing quantities, without mixing docks', () => {
    const masters: BoxMasterRecord[] = ['A', 'B'].map((code, index) => ({
      ...DEFAULT_BOX_MASTERS[index], boxNo: code, boxType: code, width: 0.50, length: 0.55,
      height: 0.35, boxStackable: true, noPalletStack: false,
    }));
    const fg: FgMasterRecord[] = masters.map((master) => ({
      id: master.boxNo, fgCode: master.boxNo, partName: master.boxNo, supplier: 'MITH', boxNo: master.boxNo,
    }));
    const orders: OrderRow[] = fg.map((item) => ({
      id: item.id, fgCode: item.fgCode, partName: item.partName, date: '2026-12-11',
      binTime: '08:00', deliveryPoint: '7D', qtyBox: 7,
    }));
    expect(calculateMilkRunPlan(orders, fg, masters).totalPallets).toBe(2);
    const reduced = orders.map((order) => ({ ...order, qtyBox: 5 }));
    const merged = calculateMilkRunPlan(reduced, fg, masters);
    assertAllPlanInvariants(merged, reduced);
    expect(merged.totalPallets).toBe(1);
    expect(merged.totalBoxes).toBe(10);
    const separated = [reduced[0], { ...reduced[1], deliveryPoint: '7E' }];
    expect(calculateMilkRunPlan(separated, fg, masters).totalPallets).toBe(2);
  });

  it('keeps a full 3-per-layer pallet flat and puts lower leftovers on their own pallet on top', () => {
    const boxes: BoxMasterRecord[] = [
      { ...DEFAULT_BOX_MASTERS[0], id: 'blk', boxNo: 'BLK-3', width: 0.4, length: 0.8, height: 0.30, boxStackable: true, noPalletStack: false },
      { ...DEFAULT_BOX_MASTERS[0], id: 'sml', boxNo: 'SML', width: 0.3, length: 0.3, height: 0.20, boxStackable: true, noPalletStack: false },
    ];
    const fg: FgMasterRecord[] = boxes.map((box) => ({
      id: box.id, fgCode: box.boxNo, partName: box.boxNo, boxNo: box.boxNo, supplier: 'SUP-A',
    }));
    for (const leftovers of [1, 2, 5]) {
      const orders: OrderRow[] = [
        { id: 'blk', fgCode: 'BLK-3', partName: 'BLK-3', qtyBox: 9, binTime: '08:00', deliveryPoint: '7D' },
        { id: 'sml', fgCode: 'SML', partName: 'SML', qtyBox: leftovers, binTime: '08:00', deliveryPoint: '7D' },
      ];
      const plan = calculateMilkRunPlan(orders, fg, boxes, DEFAULT_TRUCK_SETTINGS);
      assertAllPlanInvariants(plan, orders);
      const pallets = plan.rounds.flatMap((round) => round.pallets);
      const full = pallets.find((pallet) => pallet.layers.some((layer) => layer.boxes.some((box) => box.boxNo === 'BLK-3')))!;
      // 3 layers of 3 equal-height boxes: a flat pallet, not a remainder.
      expect(full.layers.map((layer) => layer.boxes.length)).toEqual([3, 3, 3]);
      expect(full.layers.every((layer) => layer.boxes.every((box) => box.boxNo === 'BLK-3'))).toBe(true);
      expect(findPalletStackBlock(full.layers)).toBeUndefined();
      expect(full.noPalletStack).toBe(false);
      const leftover = pallets.find((pallet) => pallet !== full)!;
      expect(leftover.layers.flatMap((layer) => layer.boxes)).toHaveLength(leftovers);
      // The leftover pallet rides on the flat pallet in the same bay.
      expect(leftover.bayNumber).toBe(full.bayNumber);
      expect(leftover.tier).toBeGreaterThan(full.tier);
    }
  });

  it('fits 3 boxes of 0.50 x 0.67 per layer by turning one box (2 + 1 turned)', () => {
    const boxes: BoxMasterRecord[] = [
      { ...DEFAULT_BOX_MASTERS[0], id: 't513', boxNo: 'T-513', width: 0.5, length: 0.67, height: 0.29, boxStackable: true, noPalletStack: false },
    ];
    const fg: FgMasterRecord[] = [{ id: 'gp74', fgCode: 'GP74', partName: 'GP74', boxNo: 'T-513', supplier: 'MITH' }];
    const orders: OrderRow[] = [{ id: 'o', fgCode: 'GP74', partName: 'GP74', qtyBox: 24, binTime: '08:00', deliveryPoint: '7D' }];
    const plan = calculateMilkRunPlan(orders, fg, boxes, DEFAULT_TRUCK_SETTINGS);
    assertAllPlanInvariants(plan, orders);
    expect(plan.totalPallets).toBe(3);
    const pallets = plan.rounds.flatMap((round) => round.pallets);
    const full = pallets.filter((pallet) => pallet.layers.length === 3);
    expect(full).toHaveLength(2);
    for (const pallet of full) {
      expect(pallet.layers.map((layer) => layer.boxes.length)).toEqual([3, 3, 3]);
      expect(pallet.layers[0].boxes.filter((box) => box.rotated !== pallet.layers[0].boxes[0].rotated)).toHaveLength(1);
      expect(findPalletStackBlock(pallet.layers)).toBeUndefined();
    }
  });

  it('classifies the same 30 cm uneven surface during pattern use and truck allocation, preserving order counts and docks', () => {
    const boxes: BoxMasterRecord[] = [
      { ...DEFAULT_BOX_MASTERS[0], id: 'low', boxNo: 'LOW', width: 0.30, length: 0.30, height: 0.25, boxStackable: true, noPalletStack: false },
      { ...DEFAULT_BOX_MASTERS[0], id: 'high', boxNo: 'HIGH', width: 0.30, length: 0.30, height: 0.30, boxStackable: true, noPalletStack: false },
    ];
    const fg: FgMasterRecord[] = boxes.map((box) => ({
      id: box.id, fgCode: box.boxNo, partName: box.boxNo, boxNo: box.boxNo, supplier: 'SUP-A',
    }));
    const pattern: PalletPatternTemplate = {
      id: 'old-flag', supplier: 'SUP-A', deliveryPoint: '7D', items: [], usedHeight: 0.3,
      noPalletStack: false, updatedAt: '2026-12-11T00:00:00Z',
      boxes: boxes.map((box, index) => ({ ...box, x: index * 0.3, y: 0, z: 0, layerIndex: 0, labelEdge: 'front', rotated: false })),
    };
    const masterLayers = [{ height: 0.30, areaUtilizationPct: 14, boxes: pattern.boxes }];
    expect(findPalletStackBlock(masterLayers)).toBe('uneven-top');

    for (const [short, tall] of [[1, 1], [9, 4], [2, 1], [1, 0]]) {
      const orders: OrderRow[] = [
        { id: 'D-short', fgCode: 'LOW', partName: 'LOW', qtyBox: short, binTime: '08:00', deliveryPoint: '7D' },
        { id: 'D-tall', fgCode: 'HIGH', partName: 'HIGH', qtyBox: tall, binTime: '08:00', deliveryPoint: '7D' },
        { id: 'E-tall', fgCode: 'HIGH', partName: 'HIGH', qtyBox: 4, binTime: '08:00', deliveryPoint: '7E' },
      ];
      const plan = calculateMilkRunPlan(orders, fg, boxes, DEFAULT_TRUCK_SETTINGS, [pattern]);
      assertAllPlanInvariants(plan, orders);
      const pallets = plan.rounds.flatMap((round) => round.pallets);
      for (const order of orders) {
        const actual = pallets.flatMap((pallet) => pallet.layers.flatMap((layer) => layer.boxes))
          .filter((box) => box.orderId === order.id);
        expect(actual).toHaveLength(order.qtyBox);
        expect(actual.every((box) => box.deliveryPoint === order.deliveryPoint)).toBe(true);
      }
      for (const pallet of pallets) {
        const reason = findPalletStackBlock(pallet.layers);
        expect(pallet.layers.every((layer) => layer.boxes.every((box) => box.deliveryPoint === pallet.deliveryPoint))).toBe(true);
        if (reason) {
          expect(pallet.noPalletStack).toBe(true);
          expect(pallets.some((other) =>
            other.truckNumber === pallet.truckNumber &&
            other.bayNumber === pallet.bayNumber && other.tier > pallet.tier)).toBe(false);
        }
      }
      if (tall > 0) {
        const applied = pallets.find((pallet) => pallet.primaryBoxType === 'Pattern');
        expect(applied?.stackBlockReason).toBe('uneven-top');
        expect(applied?.noPalletStack).toBe(true);
      }
    }
  });

  it('balances Bin Time rounds sequentially (pull, spill, extraTruckRecommended) and validates DEFAULT_SAMPLE_ORDERS', () => {
    const seqOrders: OrderRow[] = [
      { id: 'r1-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 240, binTime: '08:00' },
      { id: 'r2-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 408, binTime: '10:00' },
      { id: 'r2-cb', fgCode: 'FG-1004', partName: 'CB1', qtyBox: 180, binTime: '10:00' },
      { id: 'r3-tp', fgCode: 'FG-1001', partName: 'TP', qtyBox: 600, binTime: '13:00' },
    ];
    const seqPlan = calculateMilkRunPlan(
      seqOrders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(seqPlan, seqOrders);
    expect(seqPlan.rounds[0].totalPallets).toBe(20);
    expect(seqPlan.rounds[0].pulledFromNext.length).toBeGreaterThan(0);
    expect(seqPlan.rounds[1].totalPallets).toBe(20);
    expect(seqPlan.rounds[1].spilledToNext.length).toBeGreaterThan(0);
    expect(seqPlan.rounds[2].trucksUsed).toBe(2);
    expect(seqPlan.rounds[2].extraTruckRecommended).toBe(true);
    expect(seqPlan.extraTrucksNeeded).toBe(1);

    const samplePlan = calculateMilkRunPlan(
      DEFAULT_SAMPLE_ORDERS,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(samplePlan, DEFAULT_SAMPLE_ORDERS);
    expect(samplePlan.unplacedOrders).toHaveLength(0);
    expect(samplePlan.rounds.map((r) => r.binTime)).toEqual(['08:00', '10:00', '13:00']);
    expect(samplePlan.rounds[0].trucksUsed).toBe(1);
    expect(samplePlan.rounds[0].totalPallets).toBe(20);
    expect(samplePlan.rounds[0].pulledFromNext.length).toBeGreaterThan(0);
    expect(samplePlan.rounds[1].trucksUsed).toBe(1);
    expect(samplePlan.rounds[2].trucksUsed).toBe(1);
    expect(samplePlan.totalTrucks).toBe(3);
    expect(samplePlan.extraTrucksNeeded).toBe(0);
  });

  it('keeps consecutive Bin Times on separate delivery dates', () => {
    const orders: OrderRow[] = [
      { ...DEFAULT_SAMPLE_ORDERS[0], id: 'day-one', date: '2026-12-11', qtyBox: 1 },
      { ...DEFAULT_SAMPLE_ORDERS[0], id: 'day-two', date: '2026-12-12', qtyBox: 2 },
      { ...DEFAULT_SAMPLE_ORDERS[0], id: 'later', date: '2026-12-12', binTime: '10:00', qtyBox: 3 },
    ];
    const plan = calculateMilkRunPlan(orders, DEFAULT_FG_MASTERS, DEFAULT_BOX_MASTERS);
    expect(plan.rounds.map(({ date }) => date)).toEqual(['2026-12-11', '2026-12-12', '2026-12-12']);
    expect(plan.rounds[0].pallets.flatMap((pallet) => pallet.layers.flatMap((layer) =>
      layer.boxes.map((box) => box.orderId)
    ))).toEqual(['day-one']);
    assertAllPlanInvariants(plan, orders);
  });

  it('packs identical Box No. into pure pallets first before mixing remainders within the same Box Type', () => {
    // FG-1001 uses TP-01 (0.55x0.40x0.25 -> 4/layer, 4 layers = 16/pallet)
    // FG-1002 uses TP-02 (0.55x0.60x0.30 -> 4/layer, 3 layers = 12/pallet)
    // 20 TP-01 = 1 full pure TP-01 pallet (16) + 4 remainder (1 layer)
    // 16 TP-02 = 1 full pure TP-02 pallet (12) + 4 remainder (1 layer)
    const tpOrders: OrderRow[] = [
      { id: 'tp-a', fgCode: 'FG-1001', partName: 'Part A', qtyBox: 20, binTime: '08:00' },
      { id: 'tp-b', fgCode: 'FG-1002', partName: 'Part B', qtyBox: 16, binTime: '08:00' },
    ];
    const plan = calculateMilkRunPlan(
      tpOrders,
      DEFAULT_FG_MASTERS,
      DEFAULT_BOX_MASTERS,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, tpOrders);

    const pallets = plan.rounds[0].pallets;
    const pureTp01 = pallets.filter((p) =>
      p.layers.every((l) => l.boxes.every((b) => b.boxNo === 'TP-01'))
    );
    const pureTp02 = pallets.filter((p) =>
      p.layers.every((l) => l.boxes.every((b) => b.boxNo === 'TP-02'))
    );
    // At least 1 pure TP-01 pallet and 1 pure TP-02 pallet before mixing remainders
    expect(pureTp01.length).toBeGreaterThanOrEqual(1);
    expect(pureTp02.length).toBeGreaterThanOrEqual(1);
    expect(pallets.length).toBe(3);
  });

  it('separates 7D and 7E pallets strictly, mixes types within same delivery point, honors tagSide, and calculates 6W bays/tiers', () => {
    const calc = compute6WLayoutFromDims(
      { width: 2.30, length: 7.50, height: 2.30 },
      1.10,
      1.20,
      1.23
    );
    expect(calc.floorBays).toBe(12);
    expect(calc.palletTiers).toBe(1);

    const dpOrders: OrderRow[] = [
      { id: 'dp-7d-tp', fgCode: 'FG-1001', partName: 'Part 7D TP', qtyBox: 4, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'dp-7d-cb', fgCode: 'FG-1004', partName: 'Part 7D CB', qtyBox: 4, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'dp-7e-tp', fgCode: 'FG-1001', partName: 'Part 7E TP', qtyBox: 4, binTime: '08:00', deliveryPoint: '7E' },
    ];
    const customBoxes: BoxMasterRecord[] = DEFAULT_BOX_MASTERS.map((b) =>
      b.boxNo === 'TP-01' ? { ...b, tagSide: 'front' } : b
    );
    const plan = calculateMilkRunPlan(
      dpOrders,
      DEFAULT_FG_MASTERS,
      customBoxes,
      DEFAULT_TRUCK_SETTINGS
    );
    assertAllPlanInvariants(plan, dpOrders);

    for (const pallet of plan.rounds[0].pallets) {
      const dps = new Set(
        pallet.layers.flatMap((l) => l.boxes.map((b) => b.deliveryPoint))
      );
      expect(dps.size).toBe(1);
    }
    expect(plan.rounds[0].deliveryPoints).toEqual(['7D', '7E']);
  });

  it('simulates mixed-SKU pallets and applies saved patterns only for matching (supplier, deliveryPoint)', () => {
    const simBoxes: BoxMasterRecord[] = [
      {
        id: 'box-tp-sim',
        boxNo: 'TP-SIM',
        boxType: 'TP-Box',
        width: 0.4,
        length: 0.5,
        height: 0.25,
        color: '#1f2937',
        rimColor: '#111827',
        baseColor: '#111827',
        noPalletStack: false,
        boxStackable: true,
        tagSide: 'front',
      },
      {
        id: 'box-cb-sim',
        boxNo: 'CB-SIM',
        boxType: 'CB1',
        width: 0.4,
        length: 0.5,
        height: 0.25,
        color: '#b45309',
        rimColor: '#92400e',
        baseColor: '#78350f',
        noPalletStack: true,
        boxStackable: false,
        tagSide: 'front',
      },
    ];

    const items = [
      { boxNo: 'TP-SIM', qty: 4, forceRotation: 'auto' as const },
      { boxNo: 'CB-SIM', qty: 2, forceRotation: 'auto' as const },
    ];
    const simResult = simulateMixedPallet(
      items,
      simBoxes,
      DEFAULT_TRUCK_SETTINGS,
      'SUP-A',
      '7D'
    );

    expect(simResult.unplaced).toEqual([]);
    expect(simResult.patternBoxes.length).toBe(6);
    expect(simResult.pallet.layers.length).toBeGreaterThanOrEqual(2);
    const simTotalBoxes = simResult.pallet.layers.reduce((s, l) => s + l.boxes.length, 0);
    expect(simTotalBoxes).toBe(6);

    const simFgs: FgMasterRecord[] = [
      { id: 'fg-a1', fgCode: 'FG-A1', partName: 'Part A1', supplier: 'SUP-A', boxNo: 'TP-SIM' },
      { id: 'fg-a2', fgCode: 'FG-A2', partName: 'Part A2', supplier: 'SUP-A', boxNo: 'CB-SIM' },
      { id: 'fg-b1', fgCode: 'FG-B1', partName: 'Part B1', supplier: 'SUP-B', boxNo: 'TP-SIM' },
    ];
    const orders: OrderRow[] = [
      { id: 'o1', fgCode: 'FG-A1', partName: 'Part A1', qtyBox: 4, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'o2', fgCode: 'FG-A2', partName: 'Part A2', qtyBox: 2, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'o3', fgCode: 'FG-B1', partName: 'Part B1', qtyBox: 2, binTime: '08:00', deliveryPoint: '7E' },
    ];

    const savedPattern: PalletPatternTemplate = {
      id: 'pat-supa-7d',
      supplier: 'SUP-A',
      deliveryPoint: '7D',
      items,
      boxes: simResult.patternBoxes,
      usedHeight: simResult.pallet.usedHeight,
      noPalletStack: simResult.pallet.noPalletStack,
      updatedAt: '2026-12-10T00:00:00Z',
    };
    const planWithPattern = calculateMilkRunPlan(
      orders,
      simFgs,
      simBoxes,
      DEFAULT_TRUCK_SETTINGS,
      [savedPattern]
    );
    assertAllPlanInvariants(planWithPattern, orders);

    const supAPallets = planWithPattern.rounds[0].pallets.filter(
      (p) => p.deliveryPoint === '7D'
    );
    expect(supAPallets.length).toBe(1);
    expect(supAPallets[0].layers.reduce((s, l) => s + l.boxes.length, 0)).toBe(6);

    const supBPallets = planWithPattern.rounds[0].pallets.filter(
      (p) => p.deliveryPoint === '7E'
    );
    expect(supBPallets.length).toBe(1);
    expect(supBPallets[0].layers.reduce((s, l) => s + l.boxes.length, 0)).toBe(2);
  });

  it('stacks box-on-box: each box rests on the box beneath it instead of one plane per layer', () => {
    const box = (x: number, height: number, layerIndex: number, extra: Partial<{ width: number; boxStackable: boolean }> = {}) =>
      ({ x, y: 0, width: 0.3, length: 0.3, height, layerIndex, boxStackable: true, ...extra });
    const [low, high, onLow, onHigh, straddle] = resolveBoxStack([
      box(0, 0.25, 0), box(0.3, 0.30, 0),
      box(0, 0.30, 1), box(0.3, 0.25, 1),
      box(0.15, 0.2, 1),
    ]);
    expect(low).toMatchObject({ z: 0, supported: true });
    expect(high).toMatchObject({ z: 0, supported: true });
    expect(onLow).toMatchObject({ z: 0.25, supported: true });
    expect(onHigh).toMatchObject({ z: 0.30, supported: true });
    // Half on the tall box only: 50% contact is below the 85% support rule.
    expect(straddle).toMatchObject({ z: 0.30, supported: false });

    // A layer with no boxes between does not leave the upper box floating.
    expect(resolveBoxStack([box(0, 0.25, 0), box(0, 0.2, 2)])[1]).toMatchObject({ z: 0.25, supported: true });
    // A box above the first layer needs a box beneath it; it does not drop to the deck.
    expect(resolveBoxStack([box(0, 0.25, 0), box(0.6, 0.2, 1)])[1]).toMatchObject({ z: 0, supported: false });
    // Nothing may rest on a box that is not stackable.
    expect(resolveBoxStack([box(0, 0.25, 0, { boxStackable: false }), box(0, 0.2, 1)])[1].supported).toBe(false);
    // Uneven boxes that reach the same top again support a wide box across both.
    const wide = resolveBoxStack([
      box(0, 0.25, 0), box(0.3, 0.30, 0), box(0, 0.30, 1), box(0.3, 0.25, 1), box(0, 0.2, 2, { width: 0.6 }),
    ])[4];
    expect(wide).toMatchObject({ z: 0.55, supported: true });
  });

  it('applies a saved box-on-box pattern with per-box heights through truck planning', () => {
    const masters: BoxMasterRecord[] = [
      { ...DEFAULT_BOX_MASTERS[0], id: 'low', boxNo: 'LOW', width: 0.30, length: 0.30, height: 0.25, boxStackable: true, noPalletStack: false },
      { ...DEFAULT_BOX_MASTERS[0], id: 'high', boxNo: 'HIGH', width: 0.30, length: 0.30, height: 0.30, boxStackable: true, noPalletStack: false },
      { ...DEFAULT_BOX_MASTERS[0], id: 'wide', boxNo: 'WIDE', width: 0.60, length: 0.30, height: 0.20, boxStackable: true, noPalletStack: false },
    ];
    const byNo = new Map(masters.map((master) => [master.boxNo, master]));
    const at = (boxNo: string, x: number, layerIndex: number) => {
      const master = byNo.get(boxNo)!;
      return { ...master, x, y: 0, z: 0, layerIndex, labelEdge: 'front' as const, rotated: false };
    };
    const pattern: PalletPatternTemplate = {
      id: 'box-on-box', supplier: 'SUP-B', deliveryPoint: '7D', items: [], usedHeight: 0.75,
      noPalletStack: false, updatedAt: '2026-12-13T00:00:00Z',
      boxes: [at('LOW', 0, 0), at('HIGH', 0.3, 0), at('HIGH', 0, 1), at('LOW', 0.3, 1), at('WIDE', 0, 2)],
    };
    const fg: FgMasterRecord[] = masters.map((master) => ({
      id: master.id, fgCode: master.boxNo, partName: master.boxNo, boxNo: master.boxNo, supplier: 'SUP-B',
    }));
    const orders: OrderRow[] = [
      { id: 'o-low', fgCode: 'LOW', partName: 'LOW', qtyBox: 2, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'o-high', fgCode: 'HIGH', partName: 'HIGH', qtyBox: 2, binTime: '08:00', deliveryPoint: '7D' },
      { id: 'o-wide', fgCode: 'WIDE', partName: 'WIDE', qtyBox: 1, binTime: '08:00', deliveryPoint: '7D' },
    ];
    const plan = calculateMilkRunPlan(orders, fg, masters, DEFAULT_TRUCK_SETTINGS, [pattern]);
    assertAllPlanInvariants(plan, orders);
    const pallets = plan.rounds.flatMap((round) => round.pallets);
    expect(pallets).toHaveLength(1);
    const [applied] = pallets;
    expect(applied.primaryBoxType).toBe('Pattern');
    const placed = applied.layers.flatMap((layer) => layer.boxes);
    const zOf = (boxNo: string, x: number) =>
      placed.filter((box) => box.boxNo === boxNo && Math.abs(box.x - x) < 1e-6).map((box) => box.z);
    expect(zOf('HIGH', 0)).toEqual([0.25]);
    expect(zOf('LOW', 0.3)).toEqual([0.30]);
    expect(zOf('WIDE', 0)).toEqual([0.55]);
    expect(applied.usedHeight).toBeCloseTo(0.75, 3);
  });

  it('loads 10 wheeled 1.80 m racks straight on the floor of one 6W truck', () => {
    const rack = DEFAULT_BOX_MASTERS.find((box) => box.boxNo === 'RACK-1')!;
    expect(rack).toMatchObject({ boxType: 'Rack', height: 1.8, noPalletStack: true });
    const fg: FgMasterRecord[] = [{ id: 'fg-rack', fgCode: 'FG-RACK', partName: 'Door Panel', supplier: 'SUP-R', boxNo: 'RACK-1' }];
    for (const [qty, trucks] of [[10, 1], [11, 2]]) {
      const orders: OrderRow[] = [{ id: `r${qty}`, fgCode: 'FG-RACK', partName: 'Door Panel', qtyBox: qty, binTime: '08:00', deliveryPoint: '7D' }];
      const plan = calculateMilkRunPlan(orders, fg, DEFAULT_BOX_MASTERS, DEFAULT_TRUCK_SETTINGS);
      assertAllPlanInvariants(plan, orders);
      expect(plan.totalTrucks).toBe(trucks);
      const loads = plan.rounds.flatMap((round) => round.pallets);
      expect(loads.every((load) => load.isFloorZone)).toBe(true);
      expect(Math.max(...loads.map((load) => load.boxCount))).toBe(10);
    }
  });

  describe('black boxes at the bottom', () => {
    const masters: BoxMasterRecord[] = [['T-513', 'TP-Box'], ['T-514', 'CB1']].map(([boxNo, boxType]) => ({
      ...DEFAULT_BOX_MASTERS[0], id: boxNo, boxNo, boxType,
      width: 0.5, length: 0.67, height: 0.29, boxStackable: true, noPalletStack: false,
    }));
    const fg: FgMasterRecord[] = masters.map(({ boxNo }) => ({ id: boxNo, fgCode: boxNo, partName: boxNo, supplier: 'S', boxNo }));
    const planFor = (rows: [string, number, string][]) => {
      const orders: OrderRow[] = rows.map(([fgCode, qtyBox, deliveryPoint], i) => ({
        id: `k${i}`, fgCode, partName: fgCode, qtyBox, binTime: '08:00', deliveryPoint,
      }));
      const plan = calculateMilkRunPlan(orders, fg, masters, DEFAULT_TRUCK_SETTINGS);
      assertAllPlanInvariants(plan, orders);
      return plan.rounds.flatMap((round) => round.pallets).map((pallet) => ({
        bay: pallet.bayNumber, tier: pallet.tier, dock: pallet.deliveryPoint,
        layers: pallet.layers.map((layer) => [...new Set(layer.boxes.map((box) => box.boxNo))].join('+')),
      }));
    };

    it('puts black layers under carton layers whatever the order sequence', () => {
      for (const rows of [
        [['T-513', 3, '7D'], ['T-514', 3, '7D']],
        [['T-514', 3, '7D'], ['T-513', 3, '7D']],
      ] as [string, number, string][][]) {
        expect(planFor(rows)).toEqual([{ bay: 1, tier: 1, dock: '7D', layers: ['T-513', 'T-514'] }]);
      }
    });

    it('puts the black pallet under the carton pallet', () => {
      const pallets = planFor([['T-514', 9, '7D'], ['T-513', 9, '7D']]);
      expect(pallets.map(({ bay, tier, layers }) => [bay, tier, layers[0]]))
        .toEqual([[1, 1, 'T-513'], [1, 2, 'T-514']]);
    });

    it('uses another bay instead of putting a black pallet on carton', () => {
      const pallets = planFor([['T-514', 9, '7D'], ['T-513', 4, '7D']]);
      expect(pallets.map(({ tier }) => tier)).toEqual([1, 1]);
    });

    it('does not restrict pallets of another delivery point', () => {
      const pallets = planFor([['T-514', 9, '7D'], ['T-513', 4, '7E']]);
      expect(pallets.map(({ bay, tier, dock }) => [bay, tier, dock])).toEqual([[1, 1, '7D'], [1, 2, '7E']]);
    });
  });
});
