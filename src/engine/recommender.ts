import {
  BoxItem,
  LoadPlanResult,
  PALLET_NET_HEIGHT,
  RecommendationItem,
  RecommendationResult,
  TRUCK_MAX_PALLETS,
  UTILIZATION_THRESHOLD,
  isStackableBase,
  isTopOnlyCategory,
} from '../types/milkrun';
import { CoreLoadPlan, buildCoreLoadPlan } from './loadBalancer';
import {
  EPS,
  TaggedBoxItem,
  getSingleSkuLayerCapacity,
  validateBoxItemFit,
} from './palletizer';

function isBetterPlan(
  candidate: CoreLoadPlan,
  baseline: CoreLoadPlan,
  maxAllowedPallets: number
): boolean {
  if (candidate.totalPallets > maxAllowedPallets) return false;
  if (candidate.overallUtilizationPct > baseline.overallUtilizationPct + 0.05) {
    return true;
  }
  if (
    Math.abs(candidate.overallUtilizationPct - baseline.overallUtilizationPct) <=
      0.05 &&
    candidate.avgPalletHeightUtilizationPct >
      baseline.avgPalletHeightUtilizationPct + 0.05
  ) {
    return true;
  }
  if (
    candidate.overallUtilizationPct >= baseline.overallUtilizationPct &&
    candidate.avgPalletHeightUtilizationPct >=
      baseline.avgPalletHeightUtilizationPct &&
    candidate.avgPalletVolumeUtilizationPct >
      baseline.avgPalletVolumeUtilizationPct + 0.1
  ) {
    return true;
  }
  return false;
}

function scorePlan(plan: CoreLoadPlan): number {
  return (
    plan.overallUtilizationPct * 100 +
    plan.avgPalletHeightUtilizationPct * 10 +
    plan.avgPalletVolumeUtilizationPct
  );
}

/**
 * Evaluate whether the current truck load is under-utilized (< 90%) and, if so,
 * simulate pulling Next Milk Run Cycle boxes incrementally without increasing trucksUsed.
 */
export function buildRecommendation(
  allItems: BoxItem[],
  currentPlan: CoreLoadPlan
): RecommendationResult {
  const validNextItems = allItems
    .filter(
      (item) =>
        item.cycle === 'next' &&
        Math.floor(item.quantity) > 0 &&
        validateBoxItemFit(item).fits
    )
    .map((item) => ({ ...item, quantity: Math.floor(item.quantity) }));

  const shouldTrigger =
    currentPlan.totalPallets > 0
      ? currentPlan.overallUtilizationPct < UTILIZATION_THRESHOLD ||
        (currentPlan.palletSlotUtilizationPct < UTILIZATION_THRESHOLD &&
          validNextItems.length > 0)
      : validNextItems.length > 0;

  if (!shouldTrigger) {
    return {
      triggered: false,
      thresholdPct: UTILIZATION_THRESHOLD,
      currentUtilizationPct: currentPlan.overallUtilizationPct,
      projectedUtilizationPct: currentPlan.overallUtilizationPct,
      currentPalletsUsed: currentPlan.totalPallets,
      projectedPalletsUsed: currentPlan.totalPallets,
      recommendedItems: [],
      summaryMessage:
        currentPlan.totalPallets === 0
          ? 'ยังไม่มีรายการสินค้าสำหรับจัดเรียง (No active items scheduled)'
          : `การใช้พื้นที่รถเหมาะสมแล้วที่ ${currentPlan.overallUtilizationPct.toFixed(1)}% (≥ ${UTILIZATION_THRESHOLD}%) — ใช้ ${currentPlan.totalPallets}/${currentPlan.truckCapacityPallets} Pallets ไม่จำเป็นต้องดึงสินค้าจากรอบถัดไป`,
    };
  }

  if (validNextItems.length === 0) {
    return {
      triggered: true,
      thresholdPct: UTILIZATION_THRESHOLD,
      currentUtilizationPct: currentPlan.overallUtilizationPct,
      projectedUtilizationPct: currentPlan.overallUtilizationPct,
      currentPalletsUsed: currentPlan.totalPallets,
      projectedPalletsUsed: currentPlan.totalPallets,
      recommendedItems: [],
      summaryMessage: `การใช้พื้นที่รถอยู่ที่ ${currentPlan.overallUtilizationPct.toFixed(1)}% (ต่ำกว่าเกณฑ์ ${UTILIZATION_THRESHOLD}%) — ยังไม่มีรายการสินค้า "รอบถัดไป (Next Cycle)" ที่พร้อมดึงมาเติมพื้นที่`,
    };
  }

  const targetTrucks = Math.max(1, currentPlan.trucksUsed);
  const maxAllowedPallets = targetTrucks * TRUCK_MAX_PALLETS;

  const currentTagged: TaggedBoxItem[] = allItems
    .filter((item) => item.cycle === 'current' && Math.floor(item.quantity) > 0)
    .map((item) => ({ item, fromNextCycle: false }));

  const nextById = new Map<string, BoxItem>();
  const layerCapById = new Map<string, number>();
  const pulledById = new Map<string, number>();
  const reasonById = new Map<string, string>();

  for (const ni of validNextItems) {
    nextById.set(ni.id, ni);
    layerCapById.set(ni.id, Math.max(1, getSingleSkuLayerCapacity(ni)));
    pulledById.set(ni.id, 0);
  }

  const simulateWithDelta = (deltas: Record<string, number>): CoreLoadPlan => {
    const tagged: TaggedBoxItem[] = [...currentTagged];
    for (const ni of validNextItems) {
      const qty = (pulledById.get(ni.id) ?? 0) + (deltas[ni.id] ?? 0);
      if (qty > 0) {
        tagged.push({
          item: { ...ni, quantity: qty, cycle: 'current' },
          fromNextCycle: true,
        });
      }
    }
    return buildCoreLoadPlan(tagged);
  };

  let bestPlan: CoreLoadPlan = currentPlan;

  const getAvailable = (id: string): number => {
    const ni = nextById.get(id);
    if (!ni) return 0;
    return Math.max(0, ni.quantity - (pulledById.get(id) ?? 0));
  };

  const commitDelta = (
    deltas: Record<string, number>,
    newPlan: CoreLoadPlan,
    reasons: Record<string, string>
  ): void => {
    for (const [id, addQty] of Object.entries(deltas)) {
      if (addQty > 0) {
        pulledById.set(id, (pulledById.get(id) ?? 0) + addQty);
        if (!reasonById.has(id) && reasons[id]) {
          reasonById.set(id, reasons[id]);
        }
      }
    }
    bestPlan = newPlan;
  };

  // Phase 1: Cap existing BLACK_ONLY pallets that have vertical headroom (0 extra pallets!)
  for (let step = 0; step < 20; step++) {
    const maxBlackOnlyHeadroom = bestPlan.pallets
      .filter((p) => p.palletType === 'BLACK_ONLY')
      .reduce(
        (max, p) => Math.max(max, PALLET_NET_HEIGHT - p.usedHeight),
        0
      );

    if (maxBlackOnlyHeadroom <= EPS) break;

    let bestCandidate: {
      id: string;
      qty: number;
      plan: CoreLoadPlan;
      score: number;
    } | null = null;

    for (const ni of validNextItems) {
      if (!isTopOnlyCategory(ni.category)) continue;
      if (ni.height > maxBlackOnlyHeadroom + EPS) continue;
      const avail = getAvailable(ni.id);
      if (avail <= 0) continue;

      const cap = layerCapById.get(ni.id) ?? 1;
      const qty = Math.min(avail, cap);
      const sim = simulateWithDelta({ [ni.id]: qty });
      if (
        sim.totalPallets <= bestPlan.totalPallets &&
        isBetterPlan(sim, bestPlan, maxAllowedPallets)
      ) {
        const sc = scorePlan(sim);
        if (!bestCandidate || sc > bestCandidate.score) {
          bestCandidate = { id: ni.id, qty, plan: sim, score: sc };
        }
      }
    }

    if (!bestCandidate) break;
    commitDelta({ [bestCandidate.id]: bestCandidate.qty }, bestCandidate.plan, {
      [bestCandidate.id]:
        'วางปิดชั้นบน Pallet กล่องดำที่มีความสูงเหลือ (เพิ่ม % ความสูงโดยไม่เพิ่ม Pallet)',
    });
  }

  // Phase 2: Add BLACK base layers underneath TOP_ONLY / short MIXED pallets (0 extra pallets!)
  for (let step = 0; step < 20; step++) {
    const maxTopOrShortHeadroom = bestPlan.pallets
      .filter((p) => p.palletType === 'TOP_ONLY' || p.palletType === 'MIXED')
      .reduce(
        (max, p) => Math.max(max, PALLET_NET_HEIGHT - p.usedHeight),
        0
      );

    if (maxTopOrShortHeadroom <= EPS) break;

    let bestCandidate: {
      id: string;
      qty: number;
      plan: CoreLoadPlan;
      score: number;
    } | null = null;

    for (const ni of validNextItems) {
      if (!isStackableBase(ni.category)) continue;
      if (ni.height > maxTopOrShortHeadroom + EPS) continue;
      const avail = getAvailable(ni.id);
      if (avail <= 0) continue;

      const cap = layerCapById.get(ni.id) ?? 1;
      const qty = Math.min(avail, cap);
      const sim = simulateWithDelta({ [ni.id]: qty });
      if (
        sim.totalPallets <= bestPlan.totalPallets &&
        isBetterPlan(sim, bestPlan, maxAllowedPallets)
      ) {
        const sc = scorePlan(sim);
        if (!bestCandidate || sc > bestCandidate.score) {
          bestCandidate = { id: ni.id, qty, plan: sim, score: sc };
        }
      }
    }

    if (!bestCandidate) break;
    commitDelta({ [bestCandidate.id]: bestCandidate.qty }, bestCandidate.plan, {
      [bestCandidate.id]:
        'เสริมชั้นฐานกล่องดำใต้ Pallet สินค้าชั้นบนสุด (ใช้ความสูงใกล้ 1.10 ม. โดยไม่เพิ่ม Pallet)',
    });
  }

  // Phase 3: Fill remaining pallet slots up to maxAllowedPallets (never exceeding targetTrucks)
  for (let step = 0; step < 100; step++) {
    const hasEmptySlots = bestPlan.totalPallets < maxAllowedPallets;
    const availBlacks = validNextItems.filter(
      (ni) => isStackableBase(ni.category) && getAvailable(ni.id) > 0
    );
    const availFragiles = validNextItems.filter(
      (ni) => isTopOnlyCategory(ni.category) && getAvailable(ni.id) > 0
    );

    if (availBlacks.length === 0 && availFragiles.length === 0) break;

    // Step 3a: Try pulling a paired MIXED pallet bundle (BLACK base layers + 1 FRAGILE top layer)
    if (hasEmptySlots && availBlacks.length > 0 && availFragiles.length > 0) {
      let bestPair: {
        blackId: string;
        blackQty: number;
        fragileId: string;
        fragileQty: number;
        plan: CoreLoadPlan;
        score: number;
      } | null = null;

      for (const fItem of availFragiles) {
        const fAvail = getAvailable(fItem.id);
        const fCap = layerCapById.get(fItem.id) ?? 1;
        const fQty = Math.min(fAvail, fCap);
        const headroom = PALLET_NET_HEIGHT - fItem.height;
        if (headroom <= EPS) continue;

        for (const bItem of availBlacks) {
          const maxLayers = Math.floor((headroom + EPS) / bItem.height);
          if (maxLayers <= 0) continue;

          const bAvail = getAvailable(bItem.id);
          const bCap = layerCapById.get(bItem.id) ?? 1;
          const bQty = Math.min(bAvail, maxLayers * bCap);
          if (bQty <= 0) continue;

          const sim = simulateWithDelta({
            [bItem.id]: bQty,
            [fItem.id]: fQty,
          });

          if (isBetterPlan(sim, bestPlan, maxAllowedPallets)) {
            const sc = scorePlan(sim);
            if (!bestPair || sc > bestPair.score) {
              bestPair = {
                blackId: bItem.id,
                blackQty: bQty,
                fragileId: fItem.id,
                fragileQty: fQty,
                plan: sim,
                score: sc,
              };
            }
          }
        }
      }

      if (bestPair) {
        commitDelta(
          {
            [bestPair.blackId]: bestPair.blackQty,
            [bestPair.fragileId]: bestPair.fragileQty,
          },
          bestPair.plan,
          {
            [bestPair.blackId]:
              'ดึงมาเป็นชั้นฐานกล่องดำคู่กับสินค้าชั้นบนเพื่อเติมพื้นที่รถให้เต็ม (≤ 20 Pallets/คัน)',
            [bestPair.fragileId]:
              'ดึงมาจัดเรียงผสมเป็นชั้นบนสุดคู่กับกล่องดำเพื่อเติมช่องว่างรถให้เต็ม',
          }
        );
        continue;
      }
    }

    // Step 3b: Single-item pull (full BLACK_ONLY pallet bundle when slots remain, or single layer chunk)
    let bestSingle: {
      id: string;
      qty: number;
      plan: CoreLoadPlan;
      score: number;
      isBase: boolean;
    } | null = null;

    for (const ni of validNextItems) {
      const avail = getAvailable(ni.id);
      if (avail <= 0) continue;

      const cap = layerCapById.get(ni.id) ?? 1;
      const chunkCandidates: number[] = [];

      // If BLACK and empty pallet slots remain, test pulling a full multi-layer pallet stack first
      if (hasEmptySlots && isStackableBase(ni.category)) {
        const layersPerPallet = Math.max(
          1,
          Math.floor((PALLET_NET_HEIGHT + EPS) / ni.height)
        );
        const fullStackQty = Math.min(avail, layersPerPallet * cap);
        if (fullStackQty > cap) {
          chunkCandidates.push(fullStackQty);
        }
      }

      const oneLayerQty = Math.min(avail, cap);
      if (!chunkCandidates.includes(oneLayerQty)) {
        chunkCandidates.push(oneLayerQty);
      }
      if (oneLayerQty > 1) {
        const half = Math.floor(oneLayerQty / 2);
        if (half >= 1 && !chunkCandidates.includes(half)) {
          chunkCandidates.push(half);
        }
      }

      for (const qty of chunkCandidates) {
        const sim = simulateWithDelta({ [ni.id]: qty });
        if (!isBetterPlan(sim, bestPlan, maxAllowedPallets)) continue;

        // Slight preference for full layer multiples and BLACK base boxes on equal score
        const fullLayerBonus = qty % cap === 0 ? 0.5 : 0;
        const baseBonus = isStackableBase(ni.category) ? 0.25 : 0;
        const sc = scorePlan(sim) + fullLayerBonus + baseBonus;

        if (!bestSingle || sc > bestSingle.score) {
          bestSingle = {
            id: ni.id,
            qty,
            plan: sim,
            score: sc,
            isBase: isStackableBase(ni.category),
          };
        }
        // Largest valid chunk for this item succeeded without overflowing
        break;
      }
    }

    if (!bestSingle) break;

    const samePalletCount = bestSingle.plan.totalPallets <= bestPlan.totalPallets;
    const reason = samePalletCount
      ? 'เติมเต็มชั้น/ความสูงบน Pallet เดิมโดยไม่เพิ่มจำนวน Pallet'
      : bestSingle.isBase
        ? 'ดึงกล่องดำรอบถัดไปจัดเรียงเต็มชั้นเพื่อเติมช่องว่างรถให้ถึง ≥ 90%'
        : 'ดึงสินค้ารอบถัดไปเติมช่องว่าง Pallet ที่เหลือบนรถโดยไม่เพิ่มจำนวนรถ';

    commitDelta({ [bestSingle.id]: bestSingle.qty }, bestSingle.plan, {
      [bestSingle.id]: reason,
    });
  }

  // Assemble recommendedItems list in deterministic order
  const recommendedItems: RecommendationItem[] = [];
  let totalPulledBoxes = 0;

  for (const ni of validNextItems) {
    const pullQty = pulledById.get(ni.id) ?? 0;
    if (pullQty <= 0) continue;
    totalPulledBoxes += pullQty;
    recommendedItems.push({
      itemId: ni.id,
      sku: ni.sku,
      name: ni.name,
      category: ni.category,
      pullQuantity: pullQty,
      availableNextQuantity: ni.quantity,
      reason:
        reasonById.get(ni.id) ??
        'ดึงสินค้าจากรอบถัดไปเพื่อเพิ่ม % การใช้พื้นที่รถ',
    });
  }

  if (recommendedItems.length === 0) {
    return {
      triggered: true,
      thresholdPct: UTILIZATION_THRESHOLD,
      currentUtilizationPct: currentPlan.overallUtilizationPct,
      projectedUtilizationPct: currentPlan.overallUtilizationPct,
      currentPalletsUsed: currentPlan.totalPallets,
      projectedPalletsUsed: currentPlan.totalPallets,
      recommendedItems: [],
      summaryMessage: `การใช้พื้นที่รถอยู่ที่ ${currentPlan.overallUtilizationPct.toFixed(1)}% (ต่ำกว่าเกณฑ์ ${UTILIZATION_THRESHOLD}%) — สินค้ารอบถัดไปที่มีอยู่ไม่สามารถเพิ่มได้โดยไม่เกินความจุรถ ${targetTrucks} คัน`,
    };
  }

  const projectedLoadPlan: LoadPlanResult = {
    ...bestPlan,
    recommendation: {
      triggered: false,
      thresholdPct: UTILIZATION_THRESHOLD,
      currentUtilizationPct: bestPlan.overallUtilizationPct,
      projectedUtilizationPct: bestPlan.overallUtilizationPct,
      currentPalletsUsed: bestPlan.totalPallets,
      projectedPalletsUsed: bestPlan.totalPallets,
      recommendedItems: [],
      summaryMessage: `แผนหลังดึงสินค้าจากรอบถัดไป: ใช้พื้นที่รถ ${bestPlan.overallUtilizationPct.toFixed(1)}% (${bestPlan.totalPallets}/${bestPlan.truckCapacityPallets} Pallets)`,
    },
  };

  const summaryMessage = `การใช้พื้นที่รถอยู่ที่ ${currentPlan.overallUtilizationPct.toFixed(1)}% (ต่ำกว่าเกณฑ์ ${UTILIZATION_THRESHOLD}%) — แนะนำดึงออเดอร์รอบถัดไป ${recommendedItems.length} รายการ (${totalPulledBoxes} กล่อง) เพื่อเพิ่มการใช้พื้นที่เป็น ${bestPlan.overallUtilizationPct.toFixed(1)}% (${bestPlan.totalPallets}/${bestPlan.truckCapacityPallets} Pallets ภายใน ${bestPlan.trucksUsed} คันรถ)`;

  return {
    triggered: true,
    thresholdPct: UTILIZATION_THRESHOLD,
    currentUtilizationPct: currentPlan.overallUtilizationPct,
    projectedUtilizationPct: bestPlan.overallUtilizationPct,
    currentPalletsUsed: currentPlan.totalPallets,
    projectedPalletsUsed: bestPlan.totalPallets,
    recommendedItems,
    projectedPlan: projectedLoadPlan,
    summaryMessage,
  };
}

function makeUniquePulledId(baseId: string, existingIds: Set<string>): string {
  let candidate = `${baseId}-pulled`;
  let counter = 2;
  while (existingIds.has(candidate)) {
    candidate = `${baseId}-pulled-${counter}`;
    counter++;
  }
  existingIds.add(candidate);
  return candidate;
}

/**
 * Apply a RecommendationResult to the master BoxItem list, moving the exact recommended
 * quantities from cycle='next' into cycle='current' (splitting partial pulls cleanly).
 */
export function applyRecommendations(
  items: BoxItem[],
  rec: RecommendationResult
): BoxItem[] {
  if (!rec.triggered || rec.recommendedItems.length === 0) {
    return items.map((item) => ({ ...item }));
  }

  const pullMap = new Map<string, number>();
  for (const r of rec.recommendedItems) {
    if (r.pullQuantity > 0) {
      pullMap.set(r.itemId, Math.floor(r.pullQuantity));
    }
  }

  const existingIds = new Set<string>(items.map((item) => item.id));
  const updated: BoxItem[] = [];

  for (const item of items) {
    if (item.cycle !== 'next' || !pullMap.has(item.id)) {
      updated.push({ ...item });
      continue;
    }

    const reqPull = pullMap.get(item.id) ?? 0;
    const pullQty = Math.min(Math.floor(item.quantity), Math.max(0, reqPull));
    if (pullQty <= 0) {
      updated.push({ ...item });
      continue;
    }

    const remainQty = Math.floor(item.quantity) - pullQty;
    if (remainQty <= 0) {
      // Full pull: move entire item to current cycle
      updated.push({
        ...item,
        quantity: pullQty,
        cycle: 'current',
      });
    } else {
      // Partial pull: create pulled current-cycle item and reduce remaining next-cycle qty
      updated.push({
        ...item,
        id: makeUniquePulledId(item.id, existingIds),
        quantity: pullQty,
        cycle: 'current',
      });
      updated.push({
        ...item,
        quantity: remainQty,
        cycle: 'next',
      });
    }
  }

  return updated;
}
