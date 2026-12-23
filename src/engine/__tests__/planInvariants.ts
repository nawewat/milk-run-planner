import { expect } from 'vitest';
import {
  getNetStackableHeight,
  getVehicleFloorSettings,
  type MilkRunPlanResult,
  type OrderRow,
} from '../../types/milkrun';
import { findPalletStackBlock } from '../palletStacking';
import { keepsBlackAtBottom, putsBlackOnOther } from '../blackBoxRule';
import { boxesOverlap2D, getEffectivePackingSettings, isBoxOutwardFacing } from '../index';

export const BOUND_EPS = 1e-6;

/**
 * Exhaustive invariant verifier applied to every MilkRunPlanResult (both 6W and 4W).
 * Enforces 100% of Phase 6 physical, geometric, and business rules with zero tolerance.
 */
export function assertAllPlanInvariants(
  plan: MilkRunPlanResult,
  sourceOrders?: OrderRow[]
): void {
  const { settings } = plan;
  const is4W = settings.vehicleType === '4w';
  let sumTrucks = 0;
  let sumPallets = 0;
  let sumBoxes = 0;
  let sumExtra = 0;

  for (const round of plan.rounds) {
    sumTrucks += round.trucksUsed;
    sumPallets += round.totalPallets;
    sumExtra += Math.max(0, round.trucksUsed - 1);
    expect(round.vehicleType).toBe(settings.vehicleType);
    expect(round.pallets.length).toBe(round.totalPallets);
    expect(round.extraTruckRecommended).toBe(round.trucksUsed > 1);

    const bayHeights = new Map<string, number>();
    const bayTiers = new Map<string, Map<number, boolean>>();
    const occupiedSlots = new Set<string>();
    const expectedRoundSuppliers = new Set<string>();

    for (let pIdx = 0; pIdx < round.pallets.length; pIdx++) {
      const pallet = round.pallets[pIdx];
      const floor = pallet.isFloorZone;
      const eff = floor ? getVehicleFloorSettings(settings) : getEffectivePackingSettings(settings);
      const netH = getNetStackableHeight(eff);
      const baseH = eff.usePalletBase ? eff.palletBaseHeight : 0;
      expect(pallet.palletNumber).toBe(pIdx + 1);
      expect(pallet.binTime).toBe(round.binTime);

      if (is4W || floor) {
        expect(pallet.isFloorZone).toBe(true);
        expect(pallet.bayNumber).toBe(1);
        expect(pallet.tier).toBe(1);
      } else {
        expect(Number.isInteger(pallet.bayNumber)).toBe(true);
        expect(pallet.bayNumber).toBeGreaterThanOrEqual(1);
        expect(pallet.bayNumber).toBeLessThanOrEqual(settings.floorBays);
        expect(Number.isInteger(pallet.tier)).toBe(true);
        expect(pallet.tier).toBeGreaterThanOrEqual(1);
        expect(pallet.tier).toBeLessThanOrEqual(settings.palletTiers);
      }

      const slotKey = `${pallet.truckNumber}-${pallet.bayNumber}-${pallet.tier}`;
      expect(occupiedSlots.has(slotKey)).toBe(false);
      occupiedSlots.add(slotKey);

      const bayKey = `${pallet.truckNumber}-${pallet.bayNumber}`;
      const stackHeight = (bayHeights.get(bayKey) ?? 0) + pallet.totalHeightWithBase;
      bayHeights.set(bayKey, stackHeight);
      expect(stackHeight).toBeLessThanOrEqual(
        (is4W ? settings.truck4W.height : settings.truck6W.height) + BOUND_EPS
      );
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
        eff.palletMaxTotalHeight + BOUND_EPS
      );
      expect(
        Math.abs(pallet.totalHeightWithBase - (pallet.usedHeight + baseH))
      ).toBeLessThanOrEqual(1e-3);

      let expectedZ = 0;
      let countedBoxes = 0;
      let anyNoPalletStack = false;
      let anyMoved = false;
      const expectedPalletSuppliers = new Set<string>();

      for (let lIdx = 0; lIdx < pallet.layers.length; lIdx++) {
        const layer = pallet.layers[lIdx];
        expect(layer.layerIndex).toBe(lIdx);
        expect(Math.abs(layer.zStart - expectedZ)).toBeLessThanOrEqual(1e-3);
        expect(layer.boxes.length).toBeGreaterThan(0);

        let maxBoxH = 0;
        let layerHasNoStack = false;

        for (let i = 0; i < layer.boxes.length; i++) {
          const box = layer.boxes[i];
          countedBoxes++;
          sumBoxes++;
          if (box.noPalletStack) {
            anyNoPalletStack = true;
            layerHasNoStack = true;
          }
          if (box.movedFromBinTime) anyMoved = true;
          if (box.height > maxBoxH) maxBoxH = box.height;
          if (box.supplier) {
            expectedPalletSuppliers.add(box.supplier);
            expectedRoundSuppliers.add(box.supplier);
          }

          // Strict 3D boundaries
          expect(box.x).toBeGreaterThanOrEqual(-BOUND_EPS);
          expect(box.y).toBeGreaterThanOrEqual(-BOUND_EPS);
          expect(box.x + box.width).toBeLessThanOrEqual(
            eff.palletWidth + BOUND_EPS
          );

          // Physical support invariant on 6W pallets: upper boxes must rest >= 85% on flush boxes below.
          // Saved patterns stack box-on-box, so a box may rest on boxes from any lower layer.
          const boxOnBox = pallet.primaryBoxType === 'Pattern';
          if (!pallet.isFloorZone && lIdx > 0) {
            const belowBoxes = boxOnBox
              ? pallet.layers.slice(0, lIdx).flatMap((lower) => lower.boxes)
              : pallet.layers[lIdx - 1].boxes;
            const boxArea = box.width * box.length;
            let supportedArea = 0;
            for (const lb of belowBoxes) {
              const ix = Math.max(
                0,
                Math.min(box.x + box.width, lb.x + lb.width) -
                  Math.max(box.x, lb.x)
              );
              const iy = Math.max(
                0,
                Math.min(box.y + box.length, lb.y + lb.length) -
                  Math.max(box.y, lb.y)
              );
              // No box may pass through a lower box it covers.
              if (ix * iy > 1e-9) expect(lb.z + lb.height).toBeLessThanOrEqual(box.z + 1e-3);
              if (Math.abs(lb.z + lb.height - box.z) > 0.025) continue;
              supportedArea += ix * iy;
            }
            expect(supportedArea).toBeGreaterThanOrEqual(boxArea * 0.85 - 1e-3);
          }
          expect(box.y + box.length).toBeLessThanOrEqual(
            eff.palletLength + BOUND_EPS
          );
          expect(box.z).toBeGreaterThanOrEqual(-BOUND_EPS);
          if (pallet.primaryBoxType === 'Pattern') {
            expect(box.z + box.height).toBeLessThanOrEqual(layer.zStart + layer.height + 1e-3);
          } else {
            expect(Math.abs(box.z - layer.zStart)).toBeLessThanOrEqual(1e-3);
          }
          expect(box.z + box.height).toBeLessThanOrEqual(netH + BOUND_EPS);

          // On 6W pallets, every box MUST have an unobstructed outward-facing label edge
          if (!is4W) {
            expect(
              isBoxOutwardFacing(box, layer.boxes, box.labelEdge)
            ).toBe(true);
          }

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

        // In 4W floor load, never stack another layer on top of a noPalletStack layer
        if (is4W && layerHasNoStack) {
          expect(lIdx).toBe(pallet.layers.length - 1);
        }

        if (pallet.primaryBoxType !== 'Pattern') {
          expect(Math.abs(layer.height - maxBoxH)).toBeLessThanOrEqual(1e-3);
        }
        expectedZ = Math.round((expectedZ + layer.height) * 1000) / 1000;
      }

      expect(Math.abs(pallet.usedHeight - expectedZ)).toBeLessThanOrEqual(1e-3);
      expect(pallet.boxCount).toBe(countedBoxes);
      const isUnevenTop =
        (pallet.layers.length > 1 &&
          pallet.layers[pallet.layers.length - 1].areaUtilizationPct <
            pallet.layers[pallet.layers.length - 2].areaUtilizationPct * 0.72 -
              1e-6) ||
        (pallet.layers.length === 1 &&
          pallet.layers[0].areaUtilizationPct < 55 - 1e-6);
      // A pallet takes no pallet on top when a box forbids it, the top is too small or uneven,
      // or a layer rests on uneven support (findPalletStackBlock gives the reason).
      // Floor loads never carry a pallet, so their flag may be stricter than the rule.
      if (!pallet.isFloorZone) {
        expect(pallet.noPalletStack).toBe(anyNoPalletStack || isUnevenTop || Boolean(pallet.stackBlockReason));
      }
      if (pallet.stackBlockReason) expect(pallet.stackBlockReason).toBe(findPalletStackBlock(pallet.layers));
      expect(pallet.hasMovedItems).toBe(anyMoved);
      expect(pallet.suppliers).toEqual(
        Array.from(expectedPalletSuppliers).sort()
      );
    }

    expect(round.suppliers).toEqual(Array.from(expectedRoundSuppliers).sort());

    // Black boxes stay at the bottom of a pallet and of a bay within one delivery point.
    if (!is4W) {
      const bays = new Map<string, typeof round.pallets>();
      for (const pallet of round.pallets) {
        const key = `${pallet.truckNumber}-${pallet.bayNumber}`;
        bays.set(key, [...(bays.get(key) ?? []), pallet]);
        if (pallet.isFloorZone || pallet.primaryBoxType === 'Pattern') continue;
        pallet.layers.forEach((layer, i) => pallet.layers.slice(0, i).forEach((lower) =>
          expect(putsBlackOnOther(layer.boxes, lower.boxes)).toBe(false)));
      }
      for (const bay of bays.values()) {
        expect(keepsBlackAtBottom([...bay].sort((a, b) => a.tier - b.tier))).toBe(true);
      }
    }

    // Per-bay vertical stacking invariants:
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

