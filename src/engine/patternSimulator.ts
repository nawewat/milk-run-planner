import { findPalletStackBlock, resolveBoxStack } from './palletStacking';
import type { BoxMasterRecord } from '../types/boxMaster';
import {
  DEFAULT_TRUCK_SETTINGS,
  getNetStackableHeight,
  type PalletLayer,
  type PalletPlan,
  type PalletSettings,
  type PlacedBox,
  type ResolvedOrderItem,
} from '../types/milkrun';
import type {
  PalletPatternBox,
  PalletPatternItem,
  PalletPatternTemplate,
} from '../types/palletPattern';
import {
  buildPalletDraftsForRound,
  boxesOverlap2D,
  chooseOutwardLabelEdge,
  EPS,
  getEffectivePackingSettings,
  isBoxWithinPalletBounds,
  round1,
  round3,
  type BuiltLayer,
  type LayerBoxPlacement,
  type PalletDraft,
} from './palletizer';

export interface SimulationResult {
  pallet: PalletPlan;
  patternBoxes: PalletPatternBox[];
  unplaced: Array<{ boxNo: string; unplacedQty: number }>;
}

/**
 * Simulate packing a custom Mixed-SKU list onto a single pallet in the Pallet Simulator.
 * Honors optional per-item rotation lock ('0' or '90') and centers partial layers cleanly.
 */
export function simulateMixedPallet(
  simItems: PalletPatternItem[],
  boxMasters: BoxMasterRecord[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  supplier = 'General',
  deliveryPoint = '7D'
): SimulationResult {
  const boxMap = new Map<string, BoxMasterRecord>();
  for (const b of boxMasters) {
    boxMap.set(b.boxNo.trim().toUpperCase(), b);
  }

  const netH = getNetStackableHeight(settings);
  const resolvedList: ResolvedOrderItem[] = [];

  for (let i = 0; i < simItems.length; i++) {
    const item = simItems[i];
    if (item.qty <= 0) continue;
    const bm = boxMap.get(item.boxNo.trim().toUpperCase());
    if (!bm) continue;

    // If user locked rotation to 90 deg, pre-swap W & L in the temporary simulation order
    const lock90 = item.forceRotation === '90';
    resolvedList.push({
      id: `sim-${i}-${bm.boxNo}`,
      fgCode: bm.boxNo,
      partName: bm.boxName || bm.boxType,
      supplier: supplier.trim() || 'General',
      qtyBox: Math.floor(item.qty),
      binTime: 'SIM',
      originalBinTime: 'SIM',
      deliveryPoint: deliveryPoint.trim() || '7D',
      boxNo: bm.boxNo,
      boxType: bm.boxType,
      width: lock90 ? bm.length : bm.width,
      length: lock90 ? bm.width : bm.length,
      height: bm.height,
      color: bm.color,
      rimColor: bm.rimColor,
      baseColor: bm.baseColor,
      tagSide: bm.tagSide ?? 'front',
      noPalletStack: bm.noPalletStack,
      boxStackable: bm.boxStackable,
      lookupStatus: 'ok',
    });
  }

  // Force all simulated items into 1 mixed pallet (treat as same virtual boxType during simulation
  // so different Box Types mix cleanly on the single simulated pallet while keeping noPalletStack rules!)
  const simOrders = resolvedList.map((r) => ({
    ...r,
    boxType: 'Mixed-Sim',
  }));
  const drafts = buildPalletDraftsForRound(simOrders, {
    ...settings,
    vehicleType: '6w',
  });

  const chosenDraft = drafts[0];
  const baseH = settings.usePalletBase ? settings.palletBaseHeight : 0;
  const deckNetVol = Math.max(
    0.001,
    settings.palletWidth * settings.palletLength * netH
  );

  if (!chosenDraft) {
    const emptyPallet: PalletPlan = {
      palletNumber: 1,
      truckNumber: 1,
      bayNumber: 1,
      tier: 1,
      binTime: 'SIM',
      deliveryPoint,
      primaryBoxType: 'Mixed-Sim',
      isMixedRemainder: true,
      noPalletStack: false,
      suppliers: [supplier],
      layers: [],
      usedHeight: 0,
      totalHeightWithBase: baseH,
      heightUtilizationPct: 0,
      volumeUtilizationPct: 0,
      boxCount: 0,
      hasMovedItems: false,
    };
    return {
      pallet: emptyPallet,
      patternBoxes: [],
      unplaced: simItems
        .filter((s) => s.qty > 0)
        .map((s) => ({ boxNo: s.boxNo, unplacedQty: s.qty })),
    };
  }

  const layers: PalletLayer[] = [];
  const patternBoxes: PalletPatternBox[] = [];
  const placedCounts = new Map<string, number>();
  let zCursor = 0;
  let totalVol = 0;
  let boxCount = 0;
  let anyNoPalletStack = chosenDraft.noPalletStack;

  for (let li = 0; li < chosenDraft.layers.length; li++) {
    const built = chosenDraft.layers[li];
    const zStart = round3(zCursor);
    const placedBoxes: PlacedBox[] = built.boxes.map((b, bi) => {
      const bm = boxMap.get(b.order.boxNo.trim().toUpperCase());
      const origBoxType = bm?.boxType ?? b.order.boxType;
      if (b.order.noPalletStack) anyNoPalletStack = true;
      placedCounts.set(
        b.order.boxNo,
        (placedCounts.get(b.order.boxNo) ?? 0) + 1
      );
      totalVol += b.width * b.length * b.height;
      boxCount++;

      patternBoxes.push({
        boxNo: b.order.boxNo,
        boxName: bm?.boxName,
        boxType: origBoxType,
        width: b.width,
        length: b.length,
        height: b.height,
        color: b.order.color,
        rimColor: b.order.rimColor,
        baseColor: b.order.baseColor,
        noPalletStack: b.order.noPalletStack,
        boxStackable: b.order.boxStackable,
        tagSide: b.order.tagSide,
        x: b.x,
        y: b.y,
        z: zStart,
        rotated: b.rotated,
        labelEdge: b.labelEdge,
        layerIndex: li,
      });

      return {
        id: `sim-p1-l${li}-b${bi}-${b.order.boxNo}`,
        orderId: b.order.id,
        fgCode: b.order.boxNo,
        partName: bm?.boxName || origBoxType,
        supplier,
        deliveryPoint,
        boxNo: b.order.boxNo,
        boxType: origBoxType,
        color: b.order.color,
        rimColor: b.order.rimColor,
        baseColor: b.order.baseColor,
        noPalletStack: b.order.noPalletStack,
        x: b.x,
        y: b.y,
        z: zStart,
        width: b.width,
        length: b.length,
        height: b.height,
        rotated: b.rotated,
        labelEdge: b.labelEdge,
      };
    });

    layers.push({
      layerIndex: li,
      zStart,
      height: built.height,
      boxType: 'Mixed',
      boxes: placedBoxes,
      areaUtilizationPct: built.areaUtilizationPct,
    });
    zCursor = round3(zCursor + built.height);
  }

  const unplaced: Array<{ boxNo: string; unplacedQty: number }> = [];
  for (const item of simItems) {
    const used = placedCounts.get(item.boxNo) ?? 0;
    if (item.qty > used) {
      unplaced.push({ boxNo: item.boxNo, unplacedQty: item.qty - used });
    }
  }

  const usedHeight = round3(zCursor);
  const pallet: PalletPlan = {
    palletNumber: 1,
    truckNumber: 1,
    bayNumber: 1,
    tier: 1,
    binTime: 'SIM',
    deliveryPoint,
    primaryBoxType: 'Mixed',
    isMixedRemainder: true,
    noPalletStack: anyNoPalletStack || Boolean(findPalletStackBlock(layers)),
    stackBlockReason: findPalletStackBlock(layers),
    suppliers: [supplier],
    layers,
    usedHeight,
    totalHeightWithBase: round3(usedHeight + baseH),
    heightUtilizationPct:
      netH > 0 ? Math.min(100, round1((usedHeight / netH) * 100)) : 0,
    volumeUtilizationPct: Math.min(100, round1((totalVol / deckNetVol) * 100)),
    boxCount,
    hasMovedItems: false,
  };

  return { pallet, patternBoxes, unplaced };
}

/**
 * Apply saved PalletPatternTemplates ONLY for matching (supplier, deliveryPoint) pairs.
 * Unmatched orders or pairs without a saved pattern are returned untouched for standard packing!
 */
export function applySavedPatternsToOrders(
  validOrders: ResolvedOrderItem[],
  savedPatterns: PalletPatternTemplate[],
  settings: PalletSettings
): { patternDrafts: PalletDraft[]; remainingOrders: ResolvedOrderItem[] } {
  if (
    savedPatterns.length === 0 ||
    validOrders.length === 0 ||
    settings.vehicleType === '4w'
  ) {
    return { patternDrafts: [], remainingOrders: validOrders };
  }

  const patternMap = new Map<string, PalletPatternTemplate>();
  for (const pat of savedPatterns) {
    if (pat.boxes.length === 0) continue;
    const key = `${pat.supplier.trim().toUpperCase()}||${pat.deliveryPoint
      .trim()
      .toUpperCase()}`;
    patternMap.set(key, pat);
  }

  if (patternMap.size === 0) {
    return { patternDrafts: [], remainingOrders: validOrders };
  }

  const packingSettings = getEffectivePackingSettings(settings);
  const pool = validOrders.map((o) => ({ ...o }));
  const patternDrafts: PalletDraft[] = [];
  const deckArea = Math.max(
    0.01,
    settings.palletWidth * settings.palletLength
  );

  for (const pat of patternMap.values()) {
    if (pat.boxes.some((box) => box.width <= 0 || box.length <= 0 || box.height <= 0 ||
      !Number.isFinite(box.height) ||
      !isBoxWithinPalletBounds(box.x, box.y, box.width, box.length, packingSettings))) continue;
    const supKey = pat.supplier.trim().toUpperCase();
    const dpKey = pat.deliveryPoint.trim().toUpperCase();

    // Count required boxes per boxNo in this saved pattern
    const reqByBoxNo = new Map<string, number>();
    for (const pb of pat.boxes) {
      const bk = pb.boxNo.trim().toUpperCase();
      reqByBoxNo.set(bk, (reqByBoxNo.get(bk) ?? 0) + 1);
    }

    // Repeatedly stamp full pallets while enough matching orders remain for (supplier, deliveryPoint)
    while (true) {
      let canFormOne = true;
      for (const [bk, needed] of reqByBoxNo.entries()) {
        const avail = pool
          .filter(
            (o) =>
              o.qtyBox > 0 &&
              o.supplier.trim().toUpperCase() === supKey &&
              o.deliveryPoint.trim().toUpperCase() === dpKey &&
              o.boxNo.trim().toUpperCase() === bk
          )
          .reduce((sum, o) => sum + o.qtyBox, 0);
        if (avail < needed) {
          canFormOne = false;
          break;
        }
      }
      if (!canFormOne) break;

      // Consume orders and build PalletDraft matching saved pattern layout
      const layerGroups = new Map<number, LayerBoxPlacement[]>();
      const consumed: ResolvedOrderItem[] = [];
      const flat: Array<{ layerIndex: number; box: LayerBoxPlacement }> = [];
      let hasMovedItems = false;

      for (const pb of pat.boxes) {
        const bk = pb.boxNo.trim().toUpperCase();
        const matchOrder = pool.find(
          (o) =>
            o.qtyBox > 0 &&
            o.supplier.trim().toUpperCase() === supKey &&
            o.deliveryPoint.trim().toUpperCase() === dpKey &&
            o.boxNo.trim().toUpperCase() === bk
        );
        if (!matchOrder ||
          Math.abs((pb.rotated ? matchOrder.length : matchOrder.width) - pb.width) > EPS ||
          Math.abs((pb.rotated ? matchOrder.width : matchOrder.length) - pb.length) > EPS ||
          Math.abs(matchOrder.height - pb.height) > EPS) break;
        matchOrder.qtyBox -= 1;
        consumed.push(matchOrder);
        if (matchOrder.movedFromBinTime) hasMovedItems = true;

        const placement: LayerBoxPlacement = {
          order: {
            ...matchOrder,
            width: pb.width,
            length: pb.length,
            height: pb.height,
            color: pb.color,
            rimColor: pb.rimColor,
            baseColor: pb.baseColor,
            tagSide: pb.tagSide ?? matchOrder.tagSide,
            noPalletStack: pb.noPalletStack || matchOrder.noPalletStack,
            boxStackable: pb.boxStackable && matchOrder.boxStackable,
          },
          x: pb.x,
          y: pb.y,
          width: pb.width,
          length: pb.length,
          height: pb.height,
          rotated: pb.rotated,
          labelEdge: pb.labelEdge,
        };

        flat.push({ layerIndex: pb.layerIndex, box: placement });
        const list = layerGroups.get(pb.layerIndex);
        if (list) list.push(placement);
        else layerGroups.set(pb.layerIndex, [placement]);
      }

      // Box-on-box: every box rests on the box tops beneath it rather than on a layer plane.
      const stack = resolveBoxStack(flat.map(({ layerIndex, box }) => ({
        x: box.x, y: box.y, width: box.width, length: box.length, height: box.height,
        layerIndex, boxStackable: box.order.boxStackable,
      })));
      flat.forEach(({ box }, index) => { box.z = stack[index].z; });

      const sortedLayerIndices = Array.from(layerGroups.keys()).sort(
        (a, b) => a - b
      );
      let topSoFar = 0;
      const layers: BuiltLayer[] = sortedLayerIndices.map((li) => {
        const boxes = layerGroups.get(li) ?? [];
        // Layer heights add up to the running top so layer starts stay monotonic.
        const layerTop = boxes.reduce((m, b) => Math.max(m, (b.z ?? 0) + b.height), topSoFar);
        const layerH = layerTop - topSoFar;
        topSoFar = layerTop;
        const areaUsed = boxes.reduce((s, b) => s + b.width * b.length, 0);
        const boxStackable = boxes.every((b) => b.order.boxStackable);
        const noPalletStack = boxes.some((b) => b.order.noPalletStack);
        return {
          boxType: 'Pattern',
          boxStackable,
          noPalletStack,
          height: round3(layerH),
          boxes,
          areaUsed,
          areaUtilizationPct: Math.min(100, round1((areaUsed / deckArea) * 100)),
        };
      });

      const hasBlockedTag = layers.some(({ boxes }) =>
        boxes.some((box) => {
          const edge = chooseOutwardLabelEdge(box, boxes, box.labelEdge);
          if (!edge) return true;
          box.labelEdge = edge;
          return false;
        })
      );
      const usedHeight = round3(topSoFar);
      const invalid = hasBlockedTag || consumed.length !== pat.boxes.length ||
        usedHeight > getNetStackableHeight(packingSettings) + EPS ||
        stack.some((box) => !box.supported) ||
        layers.some((layer) => layer.boxes.some((box, boxIndex) => layer.boxes.slice(boxIndex + 1).some(
          (other) => boxesOverlap2D(box.x, box.y, box.width, box.length, other.x, other.y, other.width, other.length)
        )));
      if (invalid) {
        consumed.forEach((order) => order.qtyBox++);
        break;
      }
      patternDrafts.push({
        deliveryPoint: pat.deliveryPoint,
        primaryBoxType: 'Pattern',
        isMixedRemainder: true,
        noPalletStack: Boolean(findPalletStackBlock(layers)),
        layers,
        usedHeight,
        hasMovedItems,
      });
    }
  }

  return {
    patternDrafts,
    remainingOrders: pool.filter((o) => o.qtyBox > 0),
  };
}
