import {
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  PalletLayer,
  PalletPlan,
  PalletType,
  TRUCK_FLOOR_BAYS,
  TRUCK_MAX_PALLETS,
  UnplacedItem,
  isStackableBase,
  isTopOnlyCategory,
} from '../types/milkrun';
import {
  BuiltLayer,
  EPS,
  TaggedBoxItem,
  buildLayersForGroup,
  materializeLayerBoxes,
  partitionPlaceableItems,
  round1,
  round3,
} from './palletizer';

const PALLET_NET_VOLUME = PALLET_WIDTH * PALLET_LENGTH * PALLET_NET_HEIGHT;

export interface CoreLoadPlan {
  trucksUsed: number;
  totalPallets: number;
  truckCapacityPallets: number;
  palletSlotUtilizationPct: number;
  avgPalletVolumeUtilizationPct: number;
  avgPalletHeightUtilizationPct: number;
  overallUtilizationPct: number;
  pallets: PalletPlan[];
  unplacedItems: UnplacedItem[];
  warnings: string[];
}

interface PalletDraft {
  baseLayers: BuiltLayer[];
  topLayer: BuiltLayer | null;
  usedHeight: number;
}

interface HeightGroup {
  hMm: number;
  layers: BuiltLayer[];
}

function layerHasNextCycle(layer: BuiltLayer): boolean {
  return layer.boxes.some((b) => b.fromNextCycle);
}

/**
 * Exact bounded-knapsack DP in integer millimeters (0..1100 mm) to select a subset of
 * BLACK base layers whose combined height <= maxHeight while maximizing total height.
 * Tie-breaker: prefer fewer distinct height types (cleaner uniform stacks), then fewer layers.
 */
function selectBestBlackSubset(
  available: BuiltLayer[],
  maxHeight: number
): { chosen: BuiltLayer[]; remaining: BuiltLayer[] } {
  const maxMm = Math.floor(maxHeight * 1000 + 1e-6);
  if (available.length === 0 || maxMm <= 0) {
    return { chosen: [], remaining: [...available] };
  }

  // Group available layers by ceiling millimeter height so sum(hMm) <= maxMm guarantees sum(height) <= maxHeight
  const groupMap = new Map<number, BuiltLayer[]>();
  for (const layer of available) {
    const hMm = Math.ceil(layer.height * 1000 - 1e-6);
    if (hMm <= 0 || hMm > maxMm) continue;
    const list = groupMap.get(hMm);
    if (list) {
      list.push(layer);
    } else {
      groupMap.set(hMm, [layer]);
    }
  }

  if (groupMap.size === 0) {
    return { chosen: [], remaining: [...available] };
  }

  // Sort layers within each group: highest area fill first, current-cycle before next-cycle
  const groups: HeightGroup[] = Array.from(groupMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([hMm, layers]) => {
      layers.sort((a, b) => {
        if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
          return b.areaUtilizationPct - a.areaUtilizationPct;
        }
        const aNext = layerHasNextCycle(a) ? 1 : 0;
        const bNext = layerHasNextCycle(b) ? 1 : 0;
        return aNext - bNext;
      });
      return { hMm, layers };
    });

  const G = groups.length;
  // dpScore[h] stores best tie-break quality for reachable height h (negative infinity = unreachable)
  // Higher score = fewer distinct height groups, then fewer total layers
  const NEG_INF = -1e9;
  let prevScore = new Float64Array(maxMm + 1);
  prevScore.fill(NEG_INF);
  prevScore[0] = 0;

  const takeTable: Int16Array[] = [];

  for (let g = 0; g < G; g++) {
    const { hMm, layers } = groups[g];
    const maxTake = Math.min(layers.length, Math.floor(maxMm / hMm));
    const currScore = new Float64Array(maxMm + 1);
    const takeRow = new Int16Array(maxMm + 1);

    for (let h = 0; h <= maxMm; h++) {
      currScore[h] = prevScore[h];
      takeRow[h] = 0;
    }

    for (let h = 0; h <= maxMm; h++) {
      if (prevScore[h] === NEG_INF) continue;
      for (let k = 1; k <= maxTake; k++) {
        const nh = h + k * hMm;
        if (nh > maxMm) break;
        // Penalty: -10 per distinct height group used, -1 per layer used
        const candScore = prevScore[h] - 10 - k;
        if (candScore > currScore[nh]) {
          currScore[nh] = candScore;
          takeRow[nh] = k;
        }
      }
    }

    takeTable.push(takeRow);
    prevScore = currScore;
  }

  // Find maximum reachable height <= maxMm
  let bestH = 0;
  for (let h = maxMm; h >= 1; h--) {
    if (prevScore[h] > NEG_INF) {
      bestH = h;
      break;
    }
  }

  if (bestH === 0) {
    return { chosen: [], remaining: [...available] };
  }

  // Backtrack to collect chosen layer counts per height group
  const chosenSet = new Set<BuiltLayer>();
  const chosen: BuiltLayer[] = [];
  let remH = bestH;

  for (let g = G - 1; g >= 0; g--) {
    const k = takeTable[g][remH];
    if (k > 0) {
      const grp = groups[g];
      for (let i = 0; i < k; i++) {
        const lyr = grp.layers[i];
        chosen.push(lyr);
        chosenSet.add(lyr);
      }
      remH -= k * grp.hMm;
    }
  }

  const remaining = available.filter((l) => !chosenSet.has(l));
  return { chosen, remaining };
}

function draftHasNextCycle(draft: PalletDraft): boolean {
  if (draft.topLayer && layerHasNextCycle(draft.topLayer)) return true;
  return draft.baseLayers.some((l) => layerHasNextCycle(l));
}

function getDraftTypeRank(draft: PalletDraft): number {
  const hasBase = draft.baseLayers.length > 0;
  const hasTop = draft.topLayer !== null;
  if (hasBase && hasTop) return 0; // MIXED
  if (hasBase) return 1; // BLACK_ONLY
  return 2; // TOP_ONLY
}

/**
 * Tier-1 sturdiness ranking inside each truck (20 pallets = 10 floor bays x 2 tiers):
 * 0 = BLACK_ONLY (sturdiest load-bearing pallet -> Tier 1 floor first)
 * 1 = MIXED (BLACK base + top cap -> fills remaining Tier 1, tallest first)
 * 2 = TOP_ONLY (fragile only -> Tier 2 upper deck whenever Tier 1 is full)
 */
function getTierSturdinessRank(draft: PalletDraft): number {
  const hasBase = draft.baseLayers.length > 0;
  const hasTop = draft.topLayer !== null;
  if (hasBase && !hasTop) return 0; // BLACK_ONLY
  if (hasBase && hasTop) return 1; // MIXED
  return 2; // TOP_ONLY
}

function packTightWithDp(
  fragileLayers: BuiltLayer[],
  blackLayers: BuiltLayer[]
): { drafts: PalletDraft[]; remainingBlack: BuiltLayer[] } {
  const drafts: PalletDraft[] = fragileLayers.map((topLayer) => ({
    baseLayers: [],
    topLayer,
    usedHeight: topLayer.height,
  }));
  let remainingBlack = [...blackLayers];

  for (const draft of drafts) {
    if (remainingBlack.length === 0) break;
    const headroom = round3(PALLET_NET_HEIGHT - draft.usedHeight);
    if (headroom <= EPS) continue;

    const { chosen, remaining } = selectBestBlackSubset(
      remainingBlack,
      headroom
    );
    if (chosen.length > 0) {
      draft.baseLayers.push(...chosen);
      const addedH = chosen.reduce((s, l) => s + l.height, 0);
      draft.usedHeight = round3(draft.usedHeight + addedH);
      remainingBlack = remaining;
    }
  }

  return { drafts, remainingBlack };
}

/**
 * Core packing & load-balancing pipeline:
 * 1. Validates box fit and builds perimeter-compliant layers separately for BLACK and FRAGILE.
 * 2. Pairs BLACK base layers underneath FRAGILE top-only layers up to 1.10 m net height
 *    (strictly enforcing: max 1 FRAGILE layer per pallet, always top-most, never stacked on).
 * 3. Packs remaining BLACK layers into BLACK_ONLY pallets up to 1.10 m net height.
 * 4. Allocates pallets into trucks of 20 pallets arranged as 10 floor bays x 2 tiers
 *    (Tier 1 = lower floor bays 1..10 filled first with sturdier pallets, Tier 2 = bays 1..10 stacked above).
 * 5. Computes pallet-level and truck-level metrics.
 */
export function buildCoreLoadPlan(taggedItems: TaggedBoxItem[]): CoreLoadPlan {
  const { valid, unplaced } = partitionPlaceableItems(taggedItems);

  const blackItems = valid.filter((e) => isStackableBase(e.item.category));
  const fragileItems = valid.filter((e) => isTopOnlyCategory(e.item.category));

  const blackLayers = buildLayersForGroup(blackItems, 'BLACK');
  const fragileLayers = buildLayersForGroup(fragileItems, 'FRAGILE');

  // Sort fragile top layers tallest first (tightest headroom gets priority)
  fragileLayers.sort((a, b) => {
    if (Math.abs(b.height - a.height) > EPS) return b.height - a.height;
    return b.areaUtilizationPct - a.areaUtilizationPct;
  });

  let drafts: PalletDraft[] = fragileLayers.map((topLayer) => ({
    baseLayers: [],
    topLayer,
    usedHeight: topLayer.height,
  }));

  let remainingBlack = [...blackLayers];

  if (drafts.length > 0 && remainingBlack.length > 0) {
    const totalFragileHeadroom = drafts.reduce(
      (sum, d) => sum + Math.max(0, PALLET_NET_HEIGHT - d.usedHeight),
      0
    );
    const totalBlackHeight = remainingBlack.reduce(
      (sum, l) => sum + l.height,
      0
    );

    if (totalBlackHeight <= totalFragileHeadroom + EPS) {
      // Load-balance mode: distribute BLACK layers evenly across fragile pallets.
      const balancedBlack = [...remainingBlack].sort((a, b) => {
        if (Math.abs(b.height - a.height) > EPS) return b.height - a.height;
        return b.areaUtilizationPct - a.areaUtilizationPct;
      });

      const leftover: BuiltLayer[] = [];
      for (const blk of balancedBlack) {
        let bestDraft: PalletDraft | null = null;
        for (const draft of drafts) {
          if (draft.usedHeight + blk.height > PALLET_NET_HEIGHT + EPS) {
            continue;
          }
          if (
            !bestDraft ||
            draft.usedHeight < bestDraft.usedHeight - EPS ||
            (Math.abs(draft.usedHeight - bestDraft.usedHeight) <= EPS &&
              draft.baseLayers.length < bestDraft.baseLayers.length)
          ) {
            bestDraft = draft;
          }
        }
        if (bestDraft) {
          bestDraft.baseLayers.push(blk);
          bestDraft.usedHeight = round3(bestDraft.usedHeight + blk.height);
        } else {
          leftover.push(blk);
        }
      }

      if (leftover.length > 0) {
        // Check if exact DP height packing avoids spilling into extra BLACK_ONLY pallets
        const dpResult = packTightWithDp(fragileLayers, remainingBlack);
        if (dpResult.remainingBlack.length < leftover.length) {
          drafts = dpResult.drafts;
          remainingBlack = dpResult.remainingBlack;
        } else {
          remainingBlack = leftover;
        }
      } else {
        remainingBlack = leftover;
      }
    } else {
      // Tight height-packing mode: maximize BLACK height underneath each FRAGILE top
      // to minimize total pallets used across the truck.
      const dpResult = packTightWithDp(fragileLayers, remainingBlack);
      drafts = dpResult.drafts;
      remainingBlack = dpResult.remainingBlack;
    }
  }

  // Pack any remaining BLACK layers into BLACK_ONLY pallets (up to 1.10 m each)
  while (remainingBlack.length > 0) {
    const { chosen, remaining } = selectBestBlackSubset(
      remainingBlack,
      PALLET_NET_HEIGHT
    );
    if (chosen.length === 0) {
      // Defensive fallback: should never happen since every valid layer has height <= 1.10
      const single = remainingBlack.shift()!;
      drafts.push({
        baseLayers: [single],
        topLayer: null,
        usedHeight: single.height,
      });
    } else {
      const usedH = round3(chosen.reduce((s, l) => s + l.height, 0));
      drafts.push({
        baseLayers: chosen,
        topLayer: null,
        usedHeight: usedH,
      });
      remainingBlack = remaining;
    }
  }

  // Global sort across trucks: current-cycle full pallets fill Truck 1 before Truck 2
  drafts.sort((a, b) => {
    const aNext = draftHasNextCycle(a) ? 1 : 0;
    const bNext = draftHasNextCycle(b) ? 1 : 0;
    if (aNext !== bNext) return aNext - bNext;

    if (Math.abs(b.usedHeight - a.usedHeight) > 0.01) {
      return b.usedHeight - a.usedHeight;
    }
    return getDraftTypeRank(a) - getDraftTypeRank(b);
  });

  // Within each truck chunk (up to 20 pallets), sort by Tier-1 sturdiness so
  // BLACK_ONLY -> taller MIXED -> TOP_ONLY fill Tier 1 (bays 1..10) first,
  // and remaining pallets stack directly above on Tier 2 (bays 1..10).
  const orderedDrafts: PalletDraft[] = [];
  for (let start = 0; start < drafts.length; start += TRUCK_MAX_PALLETS) {
    const chunk = drafts.slice(start, start + TRUCK_MAX_PALLETS);
    chunk.sort((a, b) => {
      const rankDiff = getTierSturdinessRank(a) - getTierSturdinessRank(b);
      if (rankDiff !== 0) return rankDiff;

      if (Math.abs(b.usedHeight - a.usedHeight) > 0.01) {
        return b.usedHeight - a.usedHeight;
      }
      if (b.baseLayers.length !== a.baseLayers.length) {
        return b.baseLayers.length - a.baseLayers.length;
      }
      const aNext = draftHasNextCycle(a) ? 1 : 0;
      const bNext = draftHasNextCycle(b) ? 1 : 0;
      return aNext - bNext;
    });
    orderedDrafts.push(...chunk);
  }

  // Materialize PalletPlan objects with exact truck, bayNumber (1..10), tier (1|2), and Z coordinates
  const pallets: PalletPlan[] = orderedDrafts.map((draft, idx) => {
    const palletNumber = idx + 1;
    const truckNumber = Math.floor(idx / TRUCK_MAX_PALLETS) + 1;
    const posInTruck = idx % TRUCK_MAX_PALLETS;
    const tier: 1 | 2 = posInTruck < TRUCK_FLOOR_BAYS ? 1 : 2;
    const bayNumber = (posInTruck % TRUCK_FLOOR_BAYS) + 1;

    // Sort BLACK base layers: densest & tallest on the bottom for stability
    const sortedBase = [...draft.baseLayers].sort((a, b) => {
      if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
        return b.areaUtilizationPct - a.areaUtilizationPct;
      }
      if (Math.abs(b.height - a.height) > EPS) {
        return b.height - a.height;
      }
      const aNext = layerHasNextCycle(a) ? 1 : 0;
      const bNext = layerHasNextCycle(b) ? 1 : 0;
      return aNext - bNext;
    });

    const orderedBuilt: BuiltLayer[] = draft.topLayer
      ? [...sortedBase, draft.topLayer]
      : sortedBase;

    const layers: PalletLayer[] = [];
    let zCursor = 0;
    let totalBoxVolume = 0;
    let boxCount = 0;
    let hasNextCycleItems = false;

    for (let li = 0; li < orderedBuilt.length; li++) {
      const built = orderedBuilt[li];
      const placedBoxes = materializeLayerBoxes(
        built,
        palletNumber,
        li,
        zCursor
      );

      for (const pb of placedBoxes) {
        totalBoxVolume += pb.width * pb.length * pb.height;
        boxCount++;
        if (pb.fromNextCycle) {
          hasNextCycleItems = true;
        }
      }

      layers.push({
        layerIndex: li,
        zStart: round3(zCursor),
        height: built.height,
        categoryGroup: built.categoryGroup,
        boxes: placedBoxes,
        areaUtilizationPct: built.areaUtilizationPct,
      });

      zCursor = round3(zCursor + built.height);
    }

    const usedHeight = round3(zCursor);
    const totalHeightWithBase = round3(usedHeight + PALLET_BASE_HEIGHT);
    const heightUtilizationPct = Math.min(
      100,
      round1((usedHeight / PALLET_NET_HEIGHT) * 100)
    );
    const volumeUtilizationPct = Math.min(
      100,
      round1((totalBoxVolume / PALLET_NET_VOLUME) * 100)
    );

    const hasBase = sortedBase.length > 0;
    const hasTop = draft.topLayer !== null;
    const palletType: PalletType =
      hasBase && hasTop
        ? 'MIXED'
        : hasBase
          ? 'BLACK_ONLY'
          : 'TOP_ONLY';

    return {
      palletNumber,
      truckNumber,
      bayNumber,
      tier,
      layers,
      usedHeight,
      totalHeightWithBase,
      heightUtilizationPct,
      volumeUtilizationPct,
      palletType,
      boxCount,
      hasNextCycleItems,
    };
  });

  const totalPallets = pallets.length;
  const trucksUsed =
    totalPallets === 0 ? 0 : Math.ceil(totalPallets / TRUCK_MAX_PALLETS);
  const truckCapacityPallets =
    trucksUsed > 0 ? trucksUsed * TRUCK_MAX_PALLETS : TRUCK_MAX_PALLETS;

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

  const avgPalletVolumeUtilizationPct =
    totalPallets === 0
      ? 0
      : round1(
          pallets.reduce((sum, p) => sum + p.volumeUtilizationPct, 0) /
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

  const warnings: string[] = [];
  if (unplaced.length > 0) {
    warnings.push(
      `พบสินค้า ${unplaced.length} รายการที่ไม่สามารถจัดวางบน Pallet ได้ (ขนาดเกินขอบเขต 1.10×1.20×1.10 ม.)`
    );
  }
  if (trucksUsed > 1) {
    warnings.push(
      `จำนวน Pallet รวม (${totalPallets} Pallets) เกินความจุรถ 1 คัน (${TRUCK_MAX_PALLETS} Pallets) — ระบบจัดสรรเป็นรถ Milk Run ${trucksUsed} คัน`
    );
  }

  return {
    trucksUsed,
    totalPallets,
    truckCapacityPallets,
    palletSlotUtilizationPct,
    avgPalletVolumeUtilizationPct,
    avgPalletHeightUtilizationPct,
    overallUtilizationPct,
    pallets,
    unplacedItems: unplaced,
    warnings,
  };
}
