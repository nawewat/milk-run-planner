import {
  DEFAULT_TRUCK_SETTINGS,
  getNetStackableHeight,
  type LabelEdge,
  type PalletSettings,
  type PlacedBox,
  type ResolvedOrderItem,
  type UnplacedOrder,
} from '../types/milkrun';

export const EPS = 1e-6;
export const EDGE_EPS = 1e-4;

export interface FitCheckResult {
  fits: boolean;
  reason?: string;
}

export interface LayerBoxPlacement {
  order: ResolvedOrderItem;
  x: number;
  y: number;
  width: number;
  length: number;
  height: number;
  rotated: boolean;
  labelEdge: LabelEdge;
}

export interface BuiltLayer {
  boxType: string;
  boxStackable: boolean;
  noPalletStack: boolean;
  height: number;
  boxes: LayerBoxPlacement[];
  areaUsed: number;
  areaUtilizationPct: number;
}

export interface PalletDraft {
  primaryBoxType: string;
  isMixedRemainder: boolean;
  noPalletStack: boolean;
  layers: BuiltLayer[];
  usedHeight: number;
  hasMovedItems: boolean;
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
 * Validate whether a single resolved order box fits within the configured pallet envelope
 * using 2D X-Y rotation only (height H is NEVER rotated).
 */
export function validateOrderItemFit(
  order: ResolvedOrderItem,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): FitCheckResult {
  if (order.lookupStatus !== 'ok') {
    return {
      fits: false,
      reason:
        order.lookupError ??
        `Missing FG/Box Master mapping for "${order.fgCode}"`,
    };
  }

  const netH = getNetStackableHeight(settings);
  const palletW = settings.palletWidth;
  const palletL = settings.palletLength;

  if (
    !Number.isFinite(order.width) ||
    !Number.isFinite(order.length) ||
    !Number.isFinite(order.height) ||
    order.width <= 0 ||
    order.length <= 0 ||
    order.height <= 0
  ) {
    return {
      fits: false,
      reason: `Invalid box dimensions (W=${order.width}, L=${order.length}, H=${order.height})`,
    };
  }

  if (order.height > netH + EPS) {
    return {
      fits: false,
      reason: `Box height ${order.height.toFixed(2)}m exceeds net height ${netH.toFixed(2)}m (H rotation prohibited)`,
    };
  }

  const fitsUnrotated =
    order.width <= palletW + EPS && order.length <= palletL + EPS;
  const fitsRotated =
    order.length <= palletW + EPS && order.width <= palletL + EPS;

  if (!fitsUnrotated && !fitsRotated) {
    return {
      fits: false,
      reason: `Footprint ${order.width.toFixed(2)}×${order.length.toFixed(2)}m exceeds ${palletW.toFixed(2)}×${palletL.toFixed(2)}m pallet`,
    };
  }

  return { fits: true };
}

/**
 * Partition resolved orders into placeable items and unplaced items with concise reasons.
 */
export function partitionPlaceableOrders(
  orders: ResolvedOrderItem[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): {
  valid: ResolvedOrderItem[];
  unplaced: UnplacedOrder[];
} {
  const valid: ResolvedOrderItem[] = [];
  const unplaced: UnplacedOrder[] = [];

  for (const order of orders) {
    const qty = Math.floor(order.qtyBox);
    if (!Number.isFinite(qty) || qty <= 0) {
      if (order.lookupStatus !== 'ok') {
        unplaced.push({
          order,
          unplacedQty: 0,
          reason: order.lookupError ?? 'Missing master lookup',
        });
      }
      continue;
    }

    const normalized: ResolvedOrderItem =
      qty === order.qtyBox ? order : { ...order, qtyBox: qty };

    const check = validateOrderItemFit(normalized, settings);
    if (!check.fits) {
      unplaced.push({
        order: normalized,
        unplacedQty: qty,
        reason: check.reason ?? 'Cannot fit on pallet',
      });
    } else {
      valid.push(normalized);
    }
  }

  return { valid, unplaced };
}

interface OrientationOption {
  w: number;
  l: number;
  rotated: boolean;
}

function getValidOrientations(
  order: ResolvedOrderItem,
  palletW: number,
  palletL: number
): OrientationOption[] {
  const options: OrientationOption[] = [];
  const w = roundCoord(order.width);
  const l = roundCoord(order.length);

  if (w <= palletW + EPS && l <= palletL + EPS) {
    options.push({ w, l, rotated: false });
  }
  if (
    Math.abs(w - l) > EPS &&
    l <= palletW + EPS &&
    w <= palletL + EPS
  ) {
    options.push({ w: l, l: w, rotated: true });
  }
  return options;
}

export function isBoxWithinPalletBounds(
  x: number,
  y: number,
  w: number,
  l: number,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): boolean {
  return (
    x >= -EPS &&
    y >= -EPS &&
    x + w <= settings.palletWidth + EPS &&
    y + l <= settings.palletLength + EPS
  );
}

export function isTouchingOuterEdge(
  x: number,
  y: number,
  w: number,
  l: number,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  edge?: LabelEdge
): boolean {
  const touchesLeft = x <= EDGE_EPS;
  const touchesRight = x + w >= settings.palletWidth - EDGE_EPS;
  const touchesFront = y <= EDGE_EPS;
  const touchesBack = y + l >= settings.palletLength - EDGE_EPS;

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
  edge: LabelEdge,
  settings: PalletSettings
): boolean {
  if (!isBoxWithinPalletBounds(x, y, w, l, settings)) return false;
  if (!isTouchingOuterEdge(x, y, w, l, settings, edge)) return false;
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

function findBestPerimeterPlacement(
  placed: LayerBoxPlacement[],
  order: ResolvedOrderItem,
  edgePriority: readonly LabelEdge[],
  settings: PalletSettings,
  preferredRotation?: boolean
): CandidatePlacement | null {
  const palletW = settings.palletWidth;
  const palletL = settings.palletLength;
  const orientations = getValidOrientations(order, palletW, palletL);
  if (orientations.length === 0) return null;

  let best: CandidatePlacement | null = null;

  for (const orient of orientations) {
    const { w, l, rotated } = orient;

    const xAnchors = new Set<number>([0, roundCoord(palletW - w)]);
    const yAnchors = new Set<number>([0, roundCoord(palletL - l)]);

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
        const x = edge === 'left' ? 0 : roundCoord(palletW - w);
        for (const y of sortedY) {
          if (!canPlaceAt(placed, x, y, w, l, edge, settings)) continue;
          const cornerTouch =
            y <= EDGE_EPS || y + l >= palletL - EDGE_EPS ? 4 : 0;
          const rotBonus =
            preferredRotation !== undefined && rotated === preferredRotation
              ? 2
              : 0;
          const score =
            edgeBonus + cornerTouch + rotBonus - w * 2 - y * 0.5;
          if (!best || score > best.score) {
            best = { x, y, w, l, rotated, edge, score };
          }
        }
      } else {
        const y = edge === 'front' ? 0 : roundCoord(palletL - l);
        for (const x of sortedX) {
          if (!canPlaceAt(placed, x, y, w, l, edge, settings)) continue;
          const cornerTouch =
            x <= EDGE_EPS || x + w >= palletW - EDGE_EPS ? 4 : 0;
          const rotBonus =
            preferredRotation !== undefined && rotated === preferredRotation
              ? 2
              : 0;
          const score =
            edgeBonus + cornerTouch + rotBonus - l * 2 - x * 0.5;
          if (!best || score > best.score) {
            best = { x, y, w, l, rotated, edge, score };
          }
        }
      }
    }
  }

  return best;
}

function buildHomogeneousXTwoCol(
  order: ResolvedOrderItem,
  maxQty: number,
  orient: OrientationOption,
  settings: PalletSettings
): LayerBoxPlacement[] {
  const palletW = settings.palletWidth;
  const palletL = settings.palletLength;
  const { w, l, rotated } = orient;

  const cols = Math.min(2, Math.floor((palletW + EPS) / w));
  const rows = Math.floor((palletL + EPS) / l);
  if (cols === 0 || rows === 0) return [];

  const placed: LayerBoxPlacement[] = [];
  const xCoords = cols === 1 ? [0] : [0, roundCoord(palletW - w)];
  const colEdges: LabelEdge[] = cols === 1 ? ['left'] : ['left', 'right'];

  const yCoords: number[] = [];
  if (rows === 2) {
    yCoords.push(0, roundCoord(palletL - l));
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
      if (canPlaceAt(placed, x, y, w, l, edge, settings)) {
        placed.push({
          order,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(order.height),
          rotated,
          labelEdge: edge,
        });
      }
    }
  }

  const ringOrder: LabelEdge[] = ['front', 'back', 'left', 'right'];
  while (placed.length < maxQty) {
    const cand = findBestPerimeterPlacement(
      placed,
      order,
      ringOrder,
      settings,
      rotated
    );
    if (!cand) break;
    placed.push({
      order,
      x: cand.x,
      y: cand.y,
      width: cand.w,
      length: cand.l,
      height: roundCoord(order.height),
      rotated: cand.rotated,
      labelEdge: cand.edge,
    });
  }

  return placed;
}

function buildHomogeneousYTwoRow(
  order: ResolvedOrderItem,
  maxQty: number,
  orient: OrientationOption,
  settings: PalletSettings
): LayerBoxPlacement[] {
  const palletW = settings.palletWidth;
  const palletL = settings.palletLength;
  const { w, l, rotated } = orient;

  const rows = Math.min(2, Math.floor((palletL + EPS) / l));
  const cols = Math.floor((palletW + EPS) / w);
  if (rows === 0 || cols === 0) return [];

  const placed: LayerBoxPlacement[] = [];
  const yCoords = rows === 1 ? [0] : [0, roundCoord(palletL - l)];
  const rowEdges: LabelEdge[] = rows === 1 ? ['front'] : ['front', 'back'];

  const xCoords: number[] = [];
  if (cols === 2) {
    xCoords.push(0, roundCoord(palletW - w));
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
      if (canPlaceAt(placed, x, y, w, l, edge, settings)) {
        placed.push({
          order,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(order.height),
          rotated,
          labelEdge: edge,
        });
      }
    }
  }

  const ringOrder: LabelEdge[] = ['left', 'right', 'front', 'back'];
  while (placed.length < maxQty) {
    const cand = findBestPerimeterPlacement(
      placed,
      order,
      ringOrder,
      settings,
      rotated
    );
    if (!cand) break;
    placed.push({
      order,
      x: cand.x,
      y: cand.y,
      width: cand.w,
      length: cand.l,
      height: roundCoord(order.height),
      rotated: cand.rotated,
      labelEdge: cand.edge,
    });
  }

  return placed;
}

export function computeBestHomogeneousLayer(
  order: ResolvedOrderItem,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  maxQty: number = 200
): LayerBoxPlacement[] {
  const orientations = getValidOrientations(
    order,
    settings.palletWidth,
    settings.palletLength
  );
  if (orientations.length === 0 || maxQty <= 0) return [];

  let best: LayerBoxPlacement[] = [];
  let bestScore = -1;

  for (const orient of orientations) {
    const candidates = [
      buildHomogeneousXTwoCol(order, maxQty, orient, settings),
      buildHomogeneousYTwoRow(order, maxQty, orient, settings),
    ];

    for (const layout of candidates) {
      const count = layout.length;
      if (count === 0) continue;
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

export function getSingleOrderLayerCapacity(
  order: ResolvedOrderItem,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): number {
  const fit = validateOrderItemFit(order, settings);
  if (!fit.fits) return 0;
  return computeBestHomogeneousLayer(order, settings, 200).length;
}

export function getSingleOrderPalletCapacity(
  order: ResolvedOrderItem,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): number {
  const layerCap = getSingleOrderLayerCapacity(order, settings);
  if (layerCap <= 0) return 0;
  if (!order.boxStackable) return layerCap;
  const netH = getNetStackableHeight(settings);
  const layers = Math.max(1, Math.floor((netH + EPS) / order.height));
  return layerCap * layers;
}

interface OrderPool {
  poolId: number;
  order: ResolvedOrderItem;
  remaining: number;
  layerCapacity: number;
  homogeneousAreaPct: number;
}

function finalizeLayer(
  boxType: string,
  boxStackable: boolean,
  boxes: LayerBoxPlacement[],
  palletArea: number
): BuiltLayer {
  let maxH = 0;
  let areaUsed = 0;
  let noPalletStack = false;
  for (const b of boxes) {
    if (b.height > maxH) maxH = b.height;
    areaUsed += b.width * b.length;
    if (b.order.noPalletStack) noPalletStack = true;
  }
  const areaPct = Math.min(100, round1((areaUsed / palletArea) * 100));
  return {
    boxType,
    boxStackable,
    noPalletStack,
    height: round3(maxH),
    boxes,
    areaUsed: roundCoord(areaUsed),
    areaUtilizationPct: areaPct,
  };
}

function packMixedPerimeterLayer(
  pools: OrderPool[],
  seedPool: OrderPool,
  edgePriority: readonly LabelEdge[],
  settings: PalletSettings
): { boxes: LayerBoxPlacement[]; consumed: Map<number, number> } {
  const placed: LayerBoxPlacement[] = [];
  const consumed = new Map<number, number>();

  const seedH = seedPool.order.height;
  const orderedPools = [...pools]
    .filter((p) => p.remaining > 0)
    .sort((a, b) => {
      if (a.poolId === seedPool.poolId) return -1;
      if (b.poolId === seedPool.poolId) return 1;

      const aFitsH = a.order.height <= seedH + EPS ? 0 : 1;
      const bFitsH = b.order.height <= seedH + EPS ? 0 : 1;
      if (aFitsH !== bFitsH) return aFitsH - bFitsH;

      const aDiff = Math.abs(seedH - a.order.height);
      const bDiff = Math.abs(seedH - b.order.height);
      if (Math.abs(aDiff - bDiff) > 0.015) return aDiff - bDiff;

      return b.order.width * b.order.length - a.order.width * a.order.length;
    });

  const seedLayout = computeBestHomogeneousLayer(
    seedPool.order,
    settings,
    seedPool.remaining
  );
  const useSeedFirst = edgePriority[0] === 'left' && seedLayout.length > 0;

  if (useSeedFirst) {
    for (const b of seedLayout) placed.push(b);
    consumed.set(seedPool.poolId, seedLayout.length);
  }

  for (const pool of orderedPools) {
    let used = consumed.get(pool.poolId) ?? 0;
    while (used < pool.remaining) {
      const cand = findBestPerimeterPlacement(
        placed,
        pool.order,
        edgePriority,
        settings
      );
      if (!cand) break;
      placed.push({
        order: pool.order,
        x: cand.x,
        y: cand.y,
        width: cand.w,
        length: cand.l,
        height: roundCoord(pool.order.height),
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
 * Build outward-facing perimeter layers for orders of a single (boxType, boxStackable) bucket.
 */
function buildLayersForBucket(
  orders: ResolvedOrderItem[],
  boxType: string,
  boxStackable: boolean,
  settings: PalletSettings
): BuiltLayer[] {
  if (orders.length === 0) return [];
  const palletArea = settings.palletWidth * settings.palletLength;

  const pools: OrderPool[] = orders.map((order, idx) => {
    const fullCap = getSingleOrderLayerCapacity(order, settings);
    const areaUsed = fullCap * order.width * order.length;
    const areaPct = Math.min(100, round1((areaUsed / palletArea) * 100));
    return {
      poolId: idx,
      order,
      remaining: order.qtyBox,
      layerCapacity: fullCap,
      homogeneousAreaPct: areaPct,
    };
  });

  // Sort: tallest first, largest footprint, original-round orders before moved orders
  pools.sort((a, b) => {
    if (Math.abs(b.order.height - a.order.height) > EPS) {
      return b.order.height - a.order.height;
    }
    const areaDiff =
      b.order.width * b.order.length - a.order.width * a.order.length;
    if (Math.abs(areaDiff) > EPS) return areaDiff;
    const aMoved = a.order.movedFromBinTime ? 1 : 0;
    const bMoved = b.order.movedFromBinTime ? 1 : 0;
    if (aMoved !== bMoved) return aMoved - bMoved;
    return b.remaining - a.remaining;
  });

  const layers: BuiltLayer[] = [];

  // Phase 1: Clean homogeneous single-order full layers (>= 80% area utilization)
  for (const pool of pools) {
    if (pool.layerCapacity <= 0 || pool.homogeneousAreaPct < 80) continue;
    if (pool.remaining < pool.layerCapacity) continue;

    const template = computeBestHomogeneousLayer(
      pool.order,
      settings,
      pool.layerCapacity
    );
    if (template.length === 0) continue;

    while (pool.remaining >= template.length) {
      layers.push(
        finalizeLayer(
          boxType,
          boxStackable,
          template.map((b) => ({ ...b })),
          palletArea
        )
      );
      pool.remaining -= template.length;
    }
  }

  // Phase 2: Mixed-order & residual outward-facing perimeter packing
  const strategies: readonly (readonly LabelEdge[])[] = [
    ['left', 'right', 'front', 'back'],
    ['front', 'back', 'left', 'right'],
    ['right', 'left', 'back', 'front'],
  ];

  while (true) {
    const activePools = pools.filter((p) => p.remaining > 0);
    if (activePools.length === 0) break;

    const seed = activePools[0];
    let bestAttempt: {
      boxes: LayerBoxPlacement[];
      consumed: Map<number, number>;
      score: number;
    } | null = null;

    for (const edgeOrder of strategies) {
      const attempt = packMixedPerimeterLayer(
        activePools,
        seed,
        edgeOrder,
        settings
      );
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

    if (!bestAttempt || bestAttempt.boxes.length === 0) break;

    layers.push(
      finalizeLayer(boxType, boxStackable, bestAttempt.boxes, palletArea)
    );
    for (const [poolId, qty] of bestAttempt.consumed.entries()) {
      const pool = pools.find((p) => p.poolId === poolId);
      if (pool) {
        pool.remaining = Math.max(0, pool.remaining - qty);
      }
    }
  }

  return layers;
}

interface HeightGroup {
  hMm: number;
  layers: BuiltLayer[];
}

function layerHasMoved(layer: BuiltLayer): boolean {
  return layer.boxes.some((b) => Boolean(b.order.movedFromBinTime));
}

/**
 * Exact integer-millimeter bounded knapsack DP to select a subset of layers
 * whose total height <= maxHeight while maximizing combined height.
 */
export function selectBestLayerSubset(
  available: BuiltLayer[],
  maxHeight: number
): { chosen: BuiltLayer[]; remaining: BuiltLayer[] } {
  const maxMm = Math.floor(maxHeight * 1000 + 1e-6);
  if (available.length === 0 || maxMm <= 0) {
    return { chosen: [], remaining: [...available] };
  }

  const groupMap = new Map<number, BuiltLayer[]>();
  for (const layer of available) {
    const hMm = Math.ceil(layer.height * 1000 - 1e-6);
    if (hMm <= 0 || hMm > maxMm) continue;
    const list = groupMap.get(hMm);
    if (list) list.push(layer);
    else groupMap.set(hMm, [layer]);
  }

  if (groupMap.size === 0) {
    return { chosen: [], remaining: [...available] };
  }

  const groups: HeightGroup[] = Array.from(groupMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([hMm, layers]) => {
      layers.sort((a, b) => {
        if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
          return b.areaUtilizationPct - a.areaUtilizationPct;
        }
        return (layerHasMoved(a) ? 1 : 0) - (layerHasMoved(b) ? 1 : 0);
      });
      return { hMm, layers };
    });

  const G = groups.length;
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

function makeDraftFromLayers(
  layers: BuiltLayer[],
  fallbackBoxType?: string
): PalletDraft {
  // Order layers bottom-to-top:
  // 1) boxStackable && !noPalletStack (sturdy base)
  // 2) boxStackable && noPalletStack
  // 3) !boxStackable (max 1 non-stackable cap layer strictly on top)
  const ordered = [...layers].sort((a, b) => {
    const aTier = !a.boxStackable ? 2 : a.noPalletStack ? 1 : 0;
    const bTier = !b.boxStackable ? 2 : b.noPalletStack ? 1 : 0;
    if (aTier !== bTier) return aTier - bTier;
    if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
      return b.areaUtilizationPct - a.areaUtilizationPct;
    }
    return b.height - a.height;
  });

  const distinctTypes = new Set<string>();
  const countByType = new Map<string, number>();
  let noPalletStack = false;
  let hasMovedItems = false;
  let usedHeight = 0;

  for (const l of ordered) {
    usedHeight = round3(usedHeight + l.height);
    distinctTypes.add(l.boxType);
    countByType.set(l.boxType, (countByType.get(l.boxType) ?? 0) + l.boxes.length);
    if (l.noPalletStack || l.boxes.some((b) => b.order.noPalletStack)) {
      noPalletStack = true;
    }
    if (layerHasMoved(l)) {
      hasMovedItems = true;
    }
  }

  let primaryBoxType = fallbackBoxType ?? (ordered[0]?.boxType ?? 'Mixed');
  if (distinctTypes.size > 1) {
    let bestCount = -1;
    for (const [bt, cnt] of countByType.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        primaryBoxType = bt;
      }
    }
  } else if (ordered.length > 0) {
    primaryBoxType = ordered[0].boxType;
  }

  return {
    primaryBoxType,
    isMixedRemainder: distinctTypes.size > 1,
    noPalletStack,
    layers: ordered,
    usedHeight,
    hasMovedItems,
  };
}

function packLayersIntoDrafts(
  stackableLayers: BuiltLayer[],
  capLayers: BuiltLayer[],
  netH: number,
  fallbackBoxType?: string
): PalletDraft[] {
  const drafts: PalletDraft[] = [];
  let remainingStackable = [...stackableLayers];

  // Each non-box-stackable cap layer gets its own pallet (max 1 cap per pallet),
  // with stackable layers packed underneath up to netH.
  const sortedCaps = [...capLayers].sort((a, b) => b.height - a.height);
  for (const cap of sortedCaps) {
    const headroom = round3(netH - cap.height);
    const base: BuiltLayer[] = [];
    if (headroom > EPS && remainingStackable.length > 0) {
      const { chosen, remaining } = selectBestLayerSubset(
        remainingStackable,
        headroom
      );
      base.push(...chosen);
      remainingStackable = remaining;
    }
    drafts.push(makeDraftFromLayers([...base, cap], fallbackBoxType));
  }

  // Pack remaining stackable layers up to netH
  while (remainingStackable.length > 0) {
    const { chosen, remaining } = selectBestLayerSubset(
      remainingStackable,
      netH
    );
    if (chosen.length === 0) {
      const single = remainingStackable.shift()!;
      drafts.push(makeDraftFromLayers([single], fallbackBoxType));
    } else {
      drafts.push(makeDraftFromLayers(chosen, fallbackBoxType));
      remainingStackable = remaining;
    }
  }

  return drafts;
}

/**
 * Pack all valid orders of a single Bin Time round into PalletDrafts:
 * 1. Enforce 1 Box Type per pallet first (grouping unlimited custom boxTypes).
 *    - Within each boxType, boxStackable=true boxes stack multi-layer up to netHeight;
 *      boxStackable=false boxes are strictly capped at 1 layer.
 * 2. Consolidate partial/remainder pallets (< 55% height fill) across different boxTypes
 *    into shared Final Remainder Pallet(s) (isMixedRemainder: true) whenever it saves pallets,
 *    strictly inheriting noPalletStack = true if ANY box on the pallet has noPalletStack === true.
 */
export function buildPalletDraftsForRound(
  validOrders: ResolvedOrderItem[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): PalletDraft[] {
  if (validOrders.length === 0) return [];
  const netH = getNetStackableHeight(settings);
  if (netH <= EPS) return [];

  // Group by exact boxType (case-insensitive merge keeping first display casing)
  const typeGroups = new Map<
    string,
    { displayType: string; orders: ResolvedOrderItem[] }
  >();
  for (const order of validOrders) {
    const key = order.boxType.trim().toUpperCase();
    const existing = typeGroups.get(key);
    if (existing) {
      existing.orders.push(order);
    } else {
      typeGroups.set(key, {
        displayType: order.boxType.trim() || 'Custom',
        orders: [order],
      });
    }
  }

  const fullDrafts: PalletDraft[] = [];
  const remainderCandidates: PalletDraft[] = [];

  for (const { displayType, orders } of typeGroups.values()) {
    const stackableOrders = orders.filter((o) => o.boxStackable);
    const nonStackableOrders = orders.filter((o) => !o.boxStackable);

    const stackableLayers = buildLayersForBucket(
      stackableOrders,
      displayType,
      true,
      settings
    );
    const capLayers = buildLayersForBucket(
      nonStackableOrders,
      displayType,
      false,
      settings
    );

    const typeDrafts = packLayersIntoDrafts(
      stackableLayers,
      capLayers,
      netH,
      displayType
    );

    for (const draft of typeDrafts) {
      const heightFillRatio = draft.usedHeight / netH;
      if (heightFillRatio < 0.55 - EPS) {
        remainderCandidates.push(draft);
      } else {
        fullDrafts.push(draft);
      }
    }
  }

  // Consolidate partial remainders across boxTypes ONLY if it saves at least 1 pallet
  if (remainderCandidates.length >= 2) {
    const remStackable: BuiltLayer[] = [];
    const remCaps: BuiltLayer[] = [];
    for (const d of remainderCandidates) {
      for (const l of d.layers) {
        if (l.boxStackable) remStackable.push(l);
        else remCaps.push(l);
      }
    }

    const consolidated = packLayersIntoDrafts(remStackable, remCaps, netH);
    if (consolidated.length < remainderCandidates.length) {
      return [...fullDrafts, ...consolidated];
    }
  }

  return [...fullDrafts, ...remainderCandidates];
}

/**
 * Materialize a BuiltLayer's boxes into PlacedBox instances at a given pallet/layer Z coordinate.
 */
export function materializeLayerBoxes(
  layer: BuiltLayer,
  binTime: string,
  palletNumber: number,
  layerIndex: number,
  zStart: number
): PlacedBox[] {
  const z = round3(zStart);
  const safeBin = binTime.replace(/[^a-zA-Z0-9]/g, '');
  return layer.boxes.map((b, boxIdx) => ({
    id: `bt${safeBin}-p${palletNumber}-l${layerIndex}-b${boxIdx}-${b.order.id}`,
    orderId: b.order.id,
    fgCode: b.order.fgCode,
    partName: b.order.partName,
    boxNo: b.order.boxNo,
    boxType: b.order.boxType,
    color: b.order.color,
    noPalletStack: b.order.noPalletStack,
    x: roundCoord(b.x),
    y: roundCoord(b.y),
    z,
    width: roundCoord(b.width),
    length: roundCoord(b.length),
    height: roundCoord(b.height),
    rotated: b.rotated,
    labelEdge: b.labelEdge,
    ...(b.order.movedFromBinTime
      ? { movedFromBinTime: b.order.movedFromBinTime }
      : {}),
  }));
}
