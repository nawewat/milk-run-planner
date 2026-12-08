import {
  BoxItem,
  LabelEdge,
  LayerCategoryGroup,
  PALLET_LENGTH,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  PlacedBox,
  UnplacedItem,
} from '../types/milkrun';

export const EPS = 1e-6;
export const EDGE_EPS = 1e-4;
export const PALLET_AREA = PALLET_WIDTH * PALLET_LENGTH;

export interface TaggedBoxItem {
  item: BoxItem;
  fromNextCycle: boolean;
}

export interface FitCheckResult {
  fits: boolean;
  reason?: string;
}

export interface LayerBoxPlacement {
  item: BoxItem;
  fromNextCycle: boolean;
  x: number;
  y: number;
  width: number;
  length: number;
  height: number;
  rotated: boolean;
  labelEdge: LabelEdge;
}

export interface BuiltLayer {
  categoryGroup: LayerCategoryGroup;
  height: number;
  boxes: LayerBoxPlacement[];
  areaUsed: number;
  areaUtilizationPct: number;
}

export function roundCoord(val: number): number {
  return Math.round(val * 1_000_000) / 1_000_000;
}

export function round3(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Validate whether a single box can physically fit on a 1.10 x 1.20 x 1.10 m pallet
 * using 2D X-Y rotation only (height H is NEVER rotated).
 */
export function validateBoxItemFit(item: BoxItem): FitCheckResult {
  if (
    !Number.isFinite(item.width) ||
    !Number.isFinite(item.length) ||
    !Number.isFinite(item.height) ||
    item.width <= 0 ||
    item.length <= 0 ||
    item.height <= 0
  ) {
    return {
      fits: false,
      reason: `ขนาดกล่องไม่ถูกต้อง (W=${item.width}, L=${item.length}, H=${item.height}) — Invalid non-positive dimensions`,
    };
  }

  if (item.height > PALLET_NET_HEIGHT + EPS) {
    return {
      fits: false,
      reason: `ความสูงกล่อง ${item.height.toFixed(2)} ม. เกินความสูงสุทธิของ Pallet (${PALLET_NET_HEIGHT.toFixed(2)} ม.) — Height exceeds 1.10 m net limit (H rotation prohibited)`,
    };
  }

  const fitsUnrotated =
    item.width <= PALLET_WIDTH + EPS && item.length <= PALLET_LENGTH + EPS;
  const fitsRotated =
    item.length <= PALLET_WIDTH + EPS && item.width <= PALLET_LENGTH + EPS;

  if (!fitsUnrotated && !fitsRotated) {
    return {
      fits: false,
      reason: `ฐานกล่อง ${item.width.toFixed(2)}×${item.length.toFixed(2)} ม. เกินพื้นที่ Pallet (${PALLET_WIDTH.toFixed(2)}×${PALLET_LENGTH.toFixed(2)} ม.) แม้หมุน 90° — Footprint exceeds 1.10×1.20 m pallet deck`,
    };
  }

  return { fits: true };
}

/**
 * Filter items into valid placeable items and unplaced items with clear reasons.
 */
export function partitionPlaceableItems(taggedItems: TaggedBoxItem[]): {
  valid: TaggedBoxItem[];
  unplaced: UnplacedItem[];
} {
  const valid: TaggedBoxItem[] = [];
  const unplaced: UnplacedItem[] = [];

  for (const entry of taggedItems) {
    const qty = Math.floor(entry.item.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      continue;
    }
    const normalizedItem: BoxItem =
      qty === entry.item.quantity ? entry.item : { ...entry.item, quantity: qty };

    const check = validateBoxItemFit(normalizedItem);
    if (!check.fits) {
      unplaced.push({
        item: normalizedItem,
        unplacedQty: qty,
        reason: check.reason ?? 'ไม่สามารถจัดวางบน Pallet ได้ (Cannot fit on pallet)',
      });
    } else {
      valid.push({ item: normalizedItem, fromNextCycle: entry.fromNextCycle });
    }
  }

  return { valid, unplaced };
}

interface OrientationOption {
  w: number;
  l: number;
  rotated: boolean;
}

function getValidOrientations(item: BoxItem): OrientationOption[] {
  const options: OrientationOption[] = [];
  const w = roundCoord(item.width);
  const l = roundCoord(item.length);

  if (w <= PALLET_WIDTH + EPS && l <= PALLET_LENGTH + EPS) {
    options.push({ w, l, rotated: false });
  }
  if (
    Math.abs(w - l) > EPS &&
    l <= PALLET_WIDTH + EPS &&
    w <= PALLET_LENGTH + EPS
  ) {
    options.push({ w: l, l: w, rotated: true });
  }
  return options;
}

export function isBoxWithinPalletBounds(
  x: number,
  y: number,
  w: number,
  l: number
): boolean {
  return (
    x >= -EPS &&
    y >= -EPS &&
    x + w <= PALLET_WIDTH + EPS &&
    y + l <= PALLET_LENGTH + EPS
  );
}

export function isTouchingOuterEdge(
  x: number,
  y: number,
  w: number,
  l: number,
  edge?: LabelEdge
): boolean {
  const touchesLeft = x <= EDGE_EPS;
  const touchesRight = x + w >= PALLET_WIDTH - EDGE_EPS;
  const touchesFront = y <= EDGE_EPS;
  const touchesBack = y + l >= PALLET_LENGTH - EDGE_EPS;

  if (edge === 'left') return touchesLeft;
  if (edge === 'right') return touchesRight;
  if (edge === 'front') return touchesFront;
  if (edge === 'back') return touchesBack;
  return touchesLeft || touchesRight || touchesFront || touchesBack;
}

export function boxesOverlap2D(
  ax: number,
  ay: number,
  aw: number,
  al: number,
  bx: number,
  by: number,
  bw: number,
  bl: number
): boolean {
  const noOverlapX = ax + aw <= bx + EPS || bx + bw <= ax + EPS;
  const noOverlapY = ay + al <= by + EPS || by + bl <= ay + EPS;
  return !(noOverlapX || noOverlapY);
}

function canPlaceAt(
  placed: LayerBoxPlacement[],
  x: number,
  y: number,
  w: number,
  l: number,
  edge: LabelEdge
): boolean {
  if (!isBoxWithinPalletBounds(x, y, w, l)) return false;
  if (!isTouchingOuterEdge(x, y, w, l, edge)) return false;
  for (let i = 0; i < placed.length; i++) {
    const b = placed[i];
    if (boxesOverlap2D(x, y, w, l, b.x, b.y, b.width, b.length)) {
      return false;
    }
  }
  return true;
}

interface CandidatePlacement {
  x: number;
  y: number;
  w: number;
  l: number;
  rotated: boolean;
  edge: LabelEdge;
  score: number;
}

/**
 * Generate perimeter-only candidate positions along the 4 outer edges of the pallet.
 * Every candidate is strictly flush with at least one exterior edge (left/right/front/back),
 * guaranteeing the outward-facing label / 2-row perimeter rule by construction.
 */
function findBestPerimeterPlacement(
  placed: LayerBoxPlacement[],
  item: BoxItem,
  edgePriority: readonly LabelEdge[],
  preferredRotation?: boolean
): CandidatePlacement | null {
  const orientations = getValidOrientations(item);
  if (orientations.length === 0) return null;

  let best: CandidatePlacement | null = null;

  for (const orient of orientations) {
    const { w, l, rotated } = orient;

    // Collect anchor coordinates along X and Y from pallet boundaries and existing boxes
    const xAnchors = new Set<number>([0, roundCoord(PALLET_WIDTH - w)]);
    const yAnchors = new Set<number>([0, roundCoord(PALLET_LENGTH - l)]);

    for (let i = 0; i < placed.length; i++) {
      const b = placed[i];
      xAnchors.add(roundCoord(b.x + b.width));
      xAnchors.add(roundCoord(b.x - w));
      yAnchors.add(roundCoord(b.y + b.length));
      yAnchors.add(roundCoord(b.y - l));
    }

    const sortedX = Array.from(xAnchors).sort((a, b) => a - b);
    const sortedY = Array.from(yAnchors).sort((a, b) => a - b);

    for (let ep = 0; ep < edgePriority.length; ep++) {
      const edge = edgePriority[ep];
      const edgeBonus = (edgePriority.length - ep) * 10;

      if (edge === 'left' || edge === 'right') {
        const x = edge === 'left' ? 0 : roundCoord(PALLET_WIDTH - w);
        for (const y of sortedY) {
          if (!canPlaceAt(placed, x, y, w, l, edge)) continue;
          const cornerTouch =
            y <= EDGE_EPS || y + l >= PALLET_LENGTH - EDGE_EPS ? 4 : 0;
          const rotBonus =
            preferredRotation !== undefined && rotated === preferredRotation
              ? 2
              : 0;
          // Prefer snug packing toward y=0 / edges with minimal wasted overhang
          const depthPenalty = w * 2;
          const posPenalty = y * 0.5;
          const score =
            edgeBonus + cornerTouch + rotBonus - depthPenalty - posPenalty;

          if (!best || score > best.score) {
            best = { x, y, w, l, rotated, edge, score };
          }
        }
      } else {
        const y = edge === 'front' ? 0 : roundCoord(PALLET_LENGTH - l);
        for (const x of sortedX) {
          if (!canPlaceAt(placed, x, y, w, l, edge)) continue;
          const cornerTouch =
            x <= EDGE_EPS || x + w >= PALLET_WIDTH - EDGE_EPS ? 4 : 0;
          const rotBonus =
            preferredRotation !== undefined && rotated === preferredRotation
              ? 2
              : 0;
          const depthPenalty = l * 2;
          const posPenalty = x * 0.5;
          const score =
            edgeBonus + cornerTouch + rotBonus - depthPenalty - posPenalty;

          if (!best || score > best.score) {
            best = { x, y, w, l, rotated, edge, score };
          }
        }
      }
    }
  }

  return best;
}

/**
 * Build a clean 2-column (X-axis) outward-facing layout for a single SKU and orientation,
 * then backfill any remaining perimeter ring edges (front/back) if boxes fit.
 */
function buildHomogeneousXTwoCol(
  item: BoxItem,
  fromNextCycle: boolean,
  maxQty: number,
  orient: OrientationOption
): LayerBoxPlacement[] {
  const { w, l, rotated } = orient;
  const cols = Math.min(2, Math.floor((PALLET_WIDTH + EPS) / w));
  const rows = Math.floor((PALLET_LENGTH + EPS) / l);
  if (cols === 0 || rows === 0) return [];

  const placed: LayerBoxPlacement[] = [];
  const xCoords = cols === 1 ? [0] : [0, roundCoord(PALLET_WIDTH - w)];
  const colEdges: LabelEdge[] = cols === 1 ? ['left'] : ['left', 'right'];

  // If exactly 2 rows, snap second row flush to back edge for clean symmetry
  const yCoords: number[] = [];
  if (rows === 2) {
    yCoords.push(0, roundCoord(PALLET_LENGTH - l));
  } else {
    for (let r = 0; r < rows; r++) {
      yCoords.push(roundCoord(r * l));
    }
  }

  for (let c = 0; c < cols && placed.length < maxQty; c++) {
    for (let r = 0; r < rows && placed.length < maxQty; r++) {
      const x = xCoords[c];
      const y = yCoords[r];
      const edge = colEdges[c];
      if (canPlaceAt(placed, x, y, w, l, edge)) {
        placed.push({
          item,
          fromNextCycle,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(item.height),
          rotated,
          labelEdge: edge,
        });
      }
    }
  }

  // Backfill remaining perimeter edges (front/back/right/left) with same SKU
  const ringOrder: LabelEdge[] = ['front', 'back', 'left', 'right'];
  while (placed.length < maxQty) {
    const cand = findBestPerimeterPlacement(placed, item, ringOrder, rotated);
    if (!cand) break;
    placed.push({
      item,
      fromNextCycle,
      x: cand.x,
      y: cand.y,
      width: cand.w,
      length: cand.l,
      height: roundCoord(item.height),
      rotated: cand.rotated,
      labelEdge: cand.edge,
    });
  }

  return placed;
}

/**
 * Build a clean 2-row (Y-axis) outward-facing layout for a single SKU and orientation,
 * then backfill any remaining perimeter ring edges (left/right) if boxes fit.
 */
function buildHomogeneousYTwoRow(
  item: BoxItem,
  fromNextCycle: boolean,
  maxQty: number,
  orient: OrientationOption
): LayerBoxPlacement[] {
  const { w, l, rotated } = orient;
  const rows = Math.min(2, Math.floor((PALLET_LENGTH + EPS) / l));
  const cols = Math.floor((PALLET_WIDTH + EPS) / w);
  if (rows === 0 || cols === 0) return [];

  const placed: LayerBoxPlacement[] = [];
  const yCoords = rows === 1 ? [0] : [0, roundCoord(PALLET_LENGTH - l)];
  const rowEdges: LabelEdge[] = rows === 1 ? ['front'] : ['front', 'back'];

  const xCoords: number[] = [];
  if (cols === 2) {
    xCoords.push(0, roundCoord(PALLET_WIDTH - w));
  } else {
    for (let c = 0; c < cols; c++) {
      xCoords.push(roundCoord(c * w));
    }
  }

  for (let r = 0; r < rows && placed.length < maxQty; r++) {
    for (let c = 0; c < cols && placed.length < maxQty; c++) {
      const x = xCoords[c];
      const y = yCoords[r];
      const edge = rowEdges[r];
      if (canPlaceAt(placed, x, y, w, l, edge)) {
        placed.push({
          item,
          fromNextCycle,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(item.height),
          rotated,
          labelEdge: edge,
        });
      }
    }
  }

  // Backfill remaining perimeter edges
  const ringOrder: LabelEdge[] = ['left', 'right', 'front', 'back'];
  while (placed.length < maxQty) {
    const cand = findBestPerimeterPlacement(placed, item, ringOrder, rotated);
    if (!cand) break;
    placed.push({
      item,
      fromNextCycle,
      x: cand.x,
      y: cand.y,
      width: cand.w,
      length: cand.l,
      height: roundCoord(item.height),
      rotated: cand.rotated,
      labelEdge: cand.edge,
    });
  }

  return placed;
}

/**
 * Compute the best single-SKU perimeter layer layout for an item up to `maxQty`.
 * Evaluates both 0° and 90° 2D orientations across X-2-Col and Y-2-Row + Perimeter Ring strategies.
 */
export function computeBestHomogeneousLayer(
  item: BoxItem,
  fromNextCycle: boolean,
  maxQty: number = Number.POSITIVE_INFINITY
): LayerBoxPlacement[] {
  const orientations = getValidOrientations(item);
  if (orientations.length === 0 || maxQty <= 0) return [];

  let best: LayerBoxPlacement[] = [];
  let bestScore = -1;

  for (const orient of orientations) {
    const candidates = [
      buildHomogeneousXTwoCol(item, fromNextCycle, maxQty, orient),
      buildHomogeneousYTwoRow(item, fromNextCycle, maxQty, orient),
    ];

    for (const layout of candidates) {
      const count = layout.length;
      if (count === 0) continue;
      // Tie-break: prefer unrotated when count is equal, and prefer uniform orientation
      const uniformRot = layout.every((b) => b.rotated === layout[0].rotated)
        ? 0.2
        : 0;
      const unrotBonus = !orient.rotated ? 0.1 : 0;
      const score = count * 10 + uniformRot + unrotBonus;
      if (score > bestScore) {
        bestScore = score;
        best = layout;
      }
    }
  }

  return best;
}

/**
 * Return the maximum number of boxes of a single SKU that fit in one outward-facing layer.
 */
export function getSingleSkuLayerCapacity(item: BoxItem): number {
  const fit = validateBoxItemFit(item);
  if (!fit.fits) return 0;
  return computeBestHomogeneousLayer(item, false, 100).length;
}

interface SkuPool {
  poolId: number;
  item: BoxItem;
  fromNextCycle: boolean;
  remaining: number;
  layerCapacity: number;
  homogeneousAreaPct: number;
}

function finalizeLayer(
  categoryGroup: LayerCategoryGroup,
  boxes: LayerBoxPlacement[]
): BuiltLayer {
  let maxH = 0;
  let areaUsed = 0;
  for (const b of boxes) {
    if (b.height > maxH) maxH = b.height;
    areaUsed += b.width * b.length;
  }
  const areaPct = Math.min(100, round1((areaUsed / PALLET_AREA) * 100));
  return {
    categoryGroup,
    height: round3(maxH),
    boxes,
    areaUsed: roundCoord(areaUsed),
    areaUtilizationPct: areaPct,
  };
}

/**
 * Pack a mixed-SKU perimeter layer starting from a seed pool and greedily filling
 * outward-facing edges from compatible remaining pools (height <= seed.height first).
 */
function packMixedPerimeterLayer(
  pools: SkuPool[],
  seedPool: SkuPool,
  edgePriority: readonly LabelEdge[]
): { boxes: LayerBoxPlacement[]; consumed: Map<number, number> } {
  const placed: LayerBoxPlacement[] = [];
  const consumed = new Map<number, number>();

  // Order pools: seed first, then pools with closest height <= seed.height, then remaining
  const seedH = seedPool.item.height;
  const orderedPools = [...pools]
    .filter((p) => p.remaining > 0)
    .sort((a, b) => {
      if (a.poolId === seedPool.poolId) return -1;
      if (b.poolId === seedPool.poolId) return 1;

      const aFitsH = a.item.height <= seedH + EPS ? 0 : 1;
      const bFitsH = b.item.height <= seedH + EPS ? 0 : 1;
      if (aFitsH !== bFitsH) return aFitsH - bFitsH;

      const aDiff = Math.abs(seedH - a.item.height);
      const bDiff = Math.abs(seedH - b.item.height);
      if (Math.abs(aDiff - bDiff) > 0.015) return aDiff - bDiff;

      const aArea = a.item.width * a.item.length;
      const bArea = b.item.width * b.item.length;
      return bArea - aArea;
    });

  // First try placing the seed pool cleanly using its best homogeneous layout (up to its remaining qty)
  const seedLayout = computeBestHomogeneousLayer(
    seedPool.item,
    seedPool.fromNextCycle,
    seedPool.remaining
  );

  // Use either the clean seed layout or greedy perimeter from scratch depending on edgePriority
  const useSeedFirst =
    edgePriority[0] === 'left' && seedLayout.length > 0;

  if (useSeedFirst) {
    for (const b of seedLayout) {
      placed.push(b);
    }
    consumed.set(seedPool.poolId, seedLayout.length);
  }

  // Fill remaining perimeter slots across ordered pools
  for (const pool of orderedPools) {
    let used = consumed.get(pool.poolId) ?? 0;
    while (used < pool.remaining) {
      const cand = findBestPerimeterPlacement(placed, pool.item, edgePriority);
      if (!cand) break;
      placed.push({
        item: pool.item,
        fromNextCycle: pool.fromNextCycle,
        x: cand.x,
        y: cand.y,
        width: cand.w,
        length: cand.l,
        height: roundCoord(pool.item.height),
        rotated: cand.rotated,
        labelEdge: cand.edge,
      });
      used++;
      consumed.set(pool.poolId, used);
    }
  }

  return { boxes: placed, consumed };
}

/**
 * Build all layers for a single category group ('BLACK' or 'FRAGILE').
 * - Phase 1: Emit full, high-density homogeneous single-SKU layers (>= 80% area utilization).
 * - Phase 2: Pack leftover/partial/odd-shaped boxes together into dense outward-facing perimeter layers,
 *   grouping similar heights together so vertical space is never wasted.
 */
export function buildLayersForGroup(
  taggedItems: TaggedBoxItem[],
  categoryGroup: LayerCategoryGroup
): BuiltLayer[] {
  const pools: SkuPool[] = taggedItems.map((entry, idx) => {
    const sample = computeBestHomogeneousLayer(
      entry.item,
      entry.fromNextCycle,
      entry.item.quantity
    );
    const fullCap = getSingleSkuLayerCapacity(entry.item);
    const areaUsed =
      fullCap * entry.item.width * entry.item.length;
    const areaPct = Math.min(100, round1((areaUsed / PALLET_AREA) * 100));
    return {
      poolId: idx,
      item: entry.item,
      fromNextCycle: entry.fromNextCycle,
      remaining: entry.item.quantity,
      layerCapacity: Math.max(fullCap, sample.length),
      homogeneousAreaPct: areaPct,
    };
  });

  // Sort pools: tallest first, then largest footprint, then current cycle before next cycle
  pools.sort((a, b) => {
    if (Math.abs(b.item.height - a.item.height) > EPS) {
      return b.item.height - a.item.height;
    }
    const areaDiff =
      b.item.width * b.item.length - a.item.width * a.item.length;
    if (Math.abs(areaDiff) > EPS) return areaDiff;
    if (a.fromNextCycle !== b.fromNextCycle) {
      return a.fromNextCycle ? 1 : -1;
    }
    return b.remaining - a.remaining;
  });

  const layers: BuiltLayer[] = [];

  // Phase 1: Full homogeneous single-SKU layers when density >= 80%
  for (const pool of pools) {
    if (pool.layerCapacity <= 0 || pool.homogeneousAreaPct < 80) continue;
    if (pool.remaining < pool.layerCapacity) continue;

    const template = computeBestHomogeneousLayer(
      pool.item,
      pool.fromNextCycle,
      pool.layerCapacity
    );
    if (template.length === 0) continue;

    while (pool.remaining >= template.length) {
      const cloned = template.map((b) => ({ ...b }));
      layers.push(finalizeLayer(categoryGroup, cloned));
      pool.remaining -= template.length;
    }
  }

  // Phase 2: Mixed-SKU & residual outward-facing perimeter packing
  const strategies: readonly (readonly LabelEdge[])[] = [
    ['left', 'right', 'front', 'back'],
    ['front', 'back', 'left', 'right'],
    ['right', 'left', 'back', 'front'],
  ];

  while (true) {
    const activePools = pools.filter((p) => p.remaining > 0);
    if (activePools.length === 0) break;

    // Seed with tallest active pool (tie-break: largest footprint, then largest remaining)
    const seed = activePools[0];

    let bestAttempt: {
      boxes: LayerBoxPlacement[];
      consumed: Map<number, number>;
      score: number;
    } | null = null;

    for (const edgeOrder of strategies) {
      const attempt = packMixedPerimeterLayer(activePools, seed, edgeOrder);
      if (attempt.boxes.length === 0) continue;
      const area = attempt.boxes.reduce(
        (sum, b) => sum + b.width * b.length,
        0
      );
      const score = area * 100 + attempt.boxes.length;
      if (!bestAttempt || score > bestAttempt.score) {
        bestAttempt = { ...attempt, score };
      }
    }

    if (!bestAttempt || bestAttempt.boxes.length === 0) {
      break;
    }

    layers.push(finalizeLayer(categoryGroup, bestAttempt.boxes));
    for (const [poolId, qty] of bestAttempt.consumed.entries()) {
      const pool = pools.find((p) => p.poolId === poolId);
      if (pool) {
        pool.remaining = Math.max(0, pool.remaining - qty);
      }
    }
  }

  return layers;
}

/**
 * Convert a BuiltLayer's boxes into PlacedBox objects at a specific pallet/layer Z-start.
 */
export function materializeLayerBoxes(
  layer: BuiltLayer,
  palletNumber: number,
  layerIndex: number,
  zStart: number
): PlacedBox[] {
  const z = round3(zStart);
  return layer.boxes.map((b, boxIdx) => ({
    id: `p${palletNumber}-l${layerIndex}-b${boxIdx}-${b.item.id}`,
    itemId: b.item.id,
    sku: b.item.sku,
    name: b.item.name,
    category: b.item.category,
    x: roundCoord(b.x),
    y: roundCoord(b.y),
    z,
    width: roundCoord(b.width),
    length: roundCoord(b.length),
    height: roundCoord(b.height),
    rotated: b.rotated,
    labelEdge: b.labelEdge,
    ...(b.fromNextCycle ? { fromNextCycle: true } : {}),
  }));
}
