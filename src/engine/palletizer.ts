import { isRackType } from '../types/rack';
import { hasEnoughBoxSupport, findPalletStackBlock, STACK_PLANE_TOLERANCE } from './palletStacking';
import { blackBoxRank, putsBlackOnOther } from './blackBoxRule';
import { compute6WDeckGrid } from '../types/milkrun';
import {
  DEFAULT_4W_SETTINGS,
  DEFAULT_TRUCK_SETTINGS,
  getNetStackableHeight,
  getVehicleFloorSettings,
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
  /** Absolute bottom height above the deck for box-on-box patterns; defaults to the layer start. */
  z?: number;
}

export interface BuiltLayer {
  unevenSupport?: boolean;
  boxType: string;
  boxStackable: boolean;
  noPalletStack: boolean;
  height: number;
  boxes: LayerBoxPlacement[];
  areaUsed: number;
  areaUtilizationPct: number;
  isPartial?: boolean;
}

export interface PalletDraft {
  deliveryPoint: string;
  primaryBoxType: string;
  isMixedRemainder: boolean;
  noPalletStack: boolean;
  isFloorZone?: boolean;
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
 * Return the active cargo packing dimensions for either:
 * - '6w': palletWidth x palletLength x netStackableHeight (with optional 0.13m pallet base)
 * - '4w': direct floor load inside truck4W (width x length x height, NO pallet base, 1 bay x 1 tier)
 */
export function getEffectivePackingSettings(
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): PalletSettings {
  if (settings.vehicleType !== '4w') {
    const deck = compute6WDeckGrid(settings.truck6W, settings.palletWidth, settings.palletLength);
    return {
      ...settings,
      floorBays: Math.min(settings.floorBays, deck.rows * deck.columns),
      palletMaxTotalHeight: Math.min(settings.palletMaxTotalHeight, settings.truck6W.height),
    };
  }
  const t4 = settings.truck4W ?? DEFAULT_4W_SETTINGS;
  return {
    ...settings,
    floorBays: 1,
    palletTiers: 1,
    palletWidth: Math.max(0.3, t4.width),
    palletLength: Math.max(0.3, t4.length),
    palletMaxTotalHeight: Math.max(0.3, t4.height),
    usePalletBase: false,
    palletBaseHeight: 0,
  };
}

/**
 * Validate whether a single resolved order box fits within the configured pallet or 4W floor envelope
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

  const rack = isRackType(order.boxType);
  const eff = rack ? getVehicleFloorSettings(settings) : getEffectivePackingSettings(settings);
  if (eff.floorBays < 1) return { fits: false, reason: 'Pallet footprint exceeds the truck deck' };
  if (eff.usePalletBase && eff.palletBaseHeight >= eff.palletMaxTotalHeight) {
    return { fits: false, reason: 'Pallet base leaves no height for boxes' };
  }
  const netH = getNetStackableHeight(eff);
  const palletW = eff.palletWidth;
  const palletL = eff.palletLength;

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
      reason: `Footprint ${order.width.toFixed(2)}×${order.length.toFixed(2)}m exceeds ${palletW.toFixed(2)}×${palletL.toFixed(2)}m deck`,
    };
  }

  if (rack && !findBestTightPlacement([], order, eff, false, rackFloorObstacles(eff))) {
    return { fits: false, reason: 'Rack cannot clear the truck wheel arches' };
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
        reason: check.reason ?? 'Cannot fit on deck',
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
  deckW: number,
  deckL: number
): OrientationOption[] {
  const options: OrientationOption[] = [];
  const w = roundCoord(order.width);
  const l = roundCoord(order.length);

  if (w <= deckW + EPS && l <= deckL + EPS) {
    options.push({ w, l, rotated: false });
  }
  if (Math.abs(w - l) > EPS && l <= deckW + EPS && w <= deckL + EPS) {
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
  const eff = getEffectivePackingSettings(settings);
  return (
    x >= -EPS &&
    y >= -EPS &&
    x + w <= eff.palletWidth + EPS &&
    y + l <= eff.palletLength + EPS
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
  const eff = getEffectivePackingSettings(settings);
  const touchesLeft = x <= EDGE_EPS;
  const touchesRight = x + w >= eff.palletWidth - EDGE_EPS;
  const touchesFront = y <= EDGE_EPS;
  const touchesBack = y + l >= eff.palletLength - EDGE_EPS;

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

interface Rect2D {
  x: number;
  y: number;
  width: number;
  length: number;
}

/**
 * Verify that a box has an unobstructed outward-facing barcode/label edge
 * (NO other box in the same layer blocks the line of sight to the outside on `edge`).
 * Allows boxes to sit tightly touching each other with zero center air gap while
 * still guaranteeing zero interior/trapped boxes on pallets!
 */
const LABEL_EDGES: readonly LabelEdge[] = ['left', 'right', 'front', 'back'];

/** True when `other` stands between `box` and the outside on edge `e`. */
function blocksEdge(box: Rect2D, other: Rect2D, e: LabelEdge): boolean {
  if (other === box) return false;
  const samePos =
    Math.abs(other.x - box.x) < EPS &&
    Math.abs(other.y - box.y) < EPS &&
    Math.abs(other.width - box.width) < EPS &&
    Math.abs(other.length - box.length) < EPS;
  if (samePos) return false;

  if (e === 'left' || e === 'right') {
    const yOverlap =
      other.y < box.y + box.length - EPS &&
      box.y < other.y + other.length - EPS;
    if (!yOverlap) return false;
    return e === 'left'
      ? other.x + other.width <= box.x + EPS
      : other.x >= box.x + box.width - EPS;
  }
  const xOverlap =
    other.x < box.x + box.width - EPS &&
    box.x < other.x + other.width - EPS;
  if (!xOverlap) return false;
  return e === 'front'
    ? other.y + other.length <= box.y + EPS
    : other.y >= box.y + box.length - EPS;
}

export function isBoxOutwardFacing(
  box: Rect2D,
  allBoxes: readonly Rect2D[],
  edge?: LabelEdge
): boolean {
  const checkEdge = (e: LabelEdge): boolean => {
    for (let i = 0; i < allBoxes.length; i++) {
      if (blocksEdge(box, allBoxes[i], e)) return false;
    }
    return true;
  };

  if (edge) return checkEdge(edge);
  return (
    checkEdge('left') ||
    checkEdge('right') ||
    checkEdge('front') ||
    checkEdge('back')
  );
}

export function chooseOutwardLabelEdge(
  box: Rect2D,
  allBoxes: readonly Rect2D[],
  preferred?: LabelEdge
): LabelEdge | null {
  const order: LabelEdge[] = preferred
    ? [
        preferred,
        ...(['left', 'right', 'front', 'back'] as LabelEdge[]).filter(
          (e) => e !== preferred
        ),
      ]
    : ['left', 'right', 'front', 'back'];

  for (const e of order) {
    if (isBoxOutwardFacing(box, allBoxes, e)) return e;
  }
  return null;
}

export interface Rect2DZone {
  x: number;
  y: number;
  width: number;
  length: number;
}

export const WHEEL_ARCH_HEIGHT_4W = 0.24;

/**
 * Inner wheel-arch exclusion zones for 4W Pickup Closed-Box Truck floor (z < 0.24 m).
 * Boxes on Layer 1 cannot overlap these two rear wheel-arch footprints;
 * boxes stacked above z >= 0.24 m may span over them.
 */
export function get4WWheelArchZones(
  deckW: number,
  deckL: number
): Rect2DZone[] {
  const archW = Math.min(0.22, roundCoord(deckW * 0.14));
  const archL = Math.min(0.72, roundCoord(deckL * 0.26));
  const archY = roundCoord(deckL * 0.56);
  return [
    { x: 0, y: archY, width: archW, length: archL },
    { x: roundCoord(deckW - archW), y: archY, width: archW, length: archL },
  ];
}

function overlapsZones(
  x: number,
  y: number,
  w: number,
  l: number,
  zones?: readonly Rect2DZone[]
): boolean {
  if (!zones || zones.length === 0) return false;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (boxesOverlap2D(x, y, w, l, z.x, z.y, z.width, z.length)) {
      return true;
    }
  }
  return false;
}

function hasOverlap(
  placed: readonly LayerBoxPlacement[],
  x: number,
  y: number,
  w: number,
  l: number,
  blockedZones?: readonly Rect2DZone[]
): boolean {
  if (overlapsZones(x, y, w, l, blockedZones)) return true;
  for (let i = 0; i < placed.length; i++) {
    const b = placed[i];
    if (boxesOverlap2D(x, y, w, l, b.x, b.y, b.width, b.length)) {
      return true;
    }
  }
  return false;
}

function computeContactLength(
  placed: readonly LayerBoxPlacement[],
  x: number,
  y: number,
  w: number,
  l: number
): number {
  let contact = 0;
  for (let i = 0; i < placed.length; i++) {
    const b = placed[i];
    // Touching along vertical side (X)
    if (
      Math.abs(x + w - b.x) <= EDGE_EPS ||
      Math.abs(b.x + b.width - x) <= EDGE_EPS
    ) {
      const overlapY =
        Math.min(y + l, b.y + b.length) - Math.max(y, b.y);
      if (overlapY > EPS) contact += overlapY;
    }
    // Touching along horizontal side (Y)
    if (
      Math.abs(y + l - b.y) <= EDGE_EPS ||
      Math.abs(b.y + b.length - y) <= EDGE_EPS
    ) {
      const overlapX =
        Math.min(x + w, b.x + b.width) - Math.max(x, b.x);
      if (overlapX > EPS) contact += overlapX;
    }
  }
  return contact;
}

/**
 * Center a tightly packed block cleanly on the pallet deck so center of gravity is balanced
 * while preserving 0 gap between adjacent boxes and all outward label edges.
 */
function centerLayerOnDeck(
  boxes: LayerBoxPlacement[],
  deckW: number,
  deckL: number
): LayerBoxPlacement[] {
  if (boxes.length === 0) return boxes;

  // Group into non-overlapping Y-bands so partial top/bottom rows center cleanly in X
  let working = boxes.map((b) => ({ ...b }));
  const sortedByY = [...working].sort((a, b) => a.y - b.y);
  const bands: LayerBoxPlacement[][] = [];
  for (const box of sortedByY) {
    const lastBand = bands[bands.length - 1];
    if (!lastBand) {
      bands.push([box]);
    } else {
      const bandMaxY = Math.max(...lastBand.map((b) => b.y + b.length));
      if (box.y < bandMaxY - EPS) {
        lastBand.push(box);
      } else {
        bands.push([box]);
      }
    }
  }

  if (bands.length > 1) {
    const candidate = bands.flatMap((band) => {
      const bMinX = Math.min(...band.map((b) => b.x));
      const bMaxX = Math.max(...band.map((b) => b.x + b.width));
      const bSpanX = bMaxX - bMinX;
      const dxBand = roundCoord(Math.max(0, (deckW - bSpanX) / 2)) - bMinX;
      if (Math.abs(dxBand) < EPS) return band;
      return band.map((b) => ({ ...b, x: roundCoord(b.x + dxBand) }));
    });
    const validCentered = candidate.every((b) =>
      isBoxOutwardFacing(b, candidate)
    );
    if (validCentered) {
      working = candidate;
    }
  }

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = 0;
  let maxY = 0;
  for (const b of working) {
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.length > maxY) maxY = b.y + b.length;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const targetMinX = roundCoord(Math.max(0, (deckW - spanX) / 2));
  const targetMinY = roundCoord(Math.max(0, (deckL - spanY) / 2));
  const dx = targetMinX - minX;
  const dy = targetMinY - minY;
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) return working;

  return working.map((b) => ({
    ...b,
    x: roundCoord(b.x + dx),
    y: roundCoord(b.y + dy),
  }));
}

/**
 * Tight-touching centered outer-ring layout for a single SKU on a 6W pallet:
 * - Zero air gap between adjacent boxes!
 * - For cols <= 2 or rows <= 2 (e.g. 2x2 CB1-M, 2x3 TP-01, 2x3 FC1, 3x2 FZ1), EVERY box
 *   sits tightly touching its neighbors in a solid centered block with outward labels.
 * - For >= 3 cols AND >= 3 rows (e.g. 4x3 FB1, 3x4 SN1, 4x4 small boxes), packs the tight
 *   outer perimeter ring so every box touches its neighbors AND has an unobstructed outward label
 *   (zero trapped interior boxes!).
 */
function buildTightPalletRingGrid(
  order: ResolvedOrderItem,
  maxQty: number,
  orient: OrientationOption,
  settings: PalletSettings,
  preferAxis: 'x' | 'y'
): LayerBoxPlacement[] {
  const deckW = settings.palletWidth;
  const deckL = settings.palletLength;
  const { w, l, rotated } = orient;

  const cols = Math.floor((deckW + EPS) / w);
  const rows = Math.floor((deckL + EPS) / l);
  if (cols === 0 || rows === 0) return [];

  const placed: LayerBoxPlacement[] = [];

  if (preferAxis === 'x') {
    // Fill left column, right column (adjacent when cols <= 2), then front/back ring cells
    const orderedCells: Array<{ c: number; r: number; edge: LabelEdge }> = [];
    if (cols <= 2) {
      for (let c = 0; c < cols; c++) {
        const edge: LabelEdge = c === 0 ? 'left' : 'right';
        for (let r = 0; r < rows; r++) {
          orderedCells.push({ c, r, edge });
        }
      }
    } else if (rows <= 2) {
      for (let r = 0; r < rows; r++) {
        const edge: LabelEdge = r === 0 ? 'front' : 'back';
        for (let c = 0; c < cols; c++) {
          orderedCells.push({ c, r, edge });
        }
      }
    } else {
      // Hollow tight outer ring: left col, right col, front inner cols, back inner cols
      for (let r = 0; r < rows; r++) orderedCells.push({ c: 0, r, edge: 'left' });
      for (let r = 0; r < rows; r++)
        orderedCells.push({ c: cols - 1, r, edge: 'right' });
      for (let c = 1; c < cols - 1; c++)
        orderedCells.push({ c, r: 0, edge: 'front' });
      for (let c = 1; c < cols - 1; c++)
        orderedCells.push({ c, r: rows - 1, edge: 'back' });
    }

    for (const cell of orderedCells) {
      if (placed.length >= maxQty) break;
      const x = roundCoord(cell.c * w);
      const y = roundCoord(cell.r * l);
      if (
        isBoxWithinPalletBounds(x, y, w, l, settings) &&
        !hasOverlap(placed, x, y, w, l)
      ) {
        placed.push({
          order,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(order.height),
          rotated,
          labelEdge: cell.edge,
        });
      }
    }
  } else {
    // Y-first tight outer ring
    const orderedCells: Array<{ c: number; r: number; edge: LabelEdge }> = [];
    if (rows <= 2) {
      for (let r = 0; r < rows; r++) {
        const edge: LabelEdge = r === 0 ? 'front' : 'back';
        for (let c = 0; c < cols; c++) {
          orderedCells.push({ c, r, edge });
        }
      }
    } else if (cols <= 2) {
      for (let c = 0; c < cols; c++) {
        const edge: LabelEdge = c === 0 ? 'left' : 'right';
        for (let r = 0; r < rows; r++) {
          orderedCells.push({ c, r, edge });
        }
      }
    } else {
      for (let c = 0; c < cols; c++) orderedCells.push({ c, r: 0, edge: 'front' });
      for (let c = 0; c < cols; c++)
        orderedCells.push({ c, r: rows - 1, edge: 'back' });
      for (let r = 1; r < rows - 1; r++)
        orderedCells.push({ c: 0, r, edge: 'left' });
      for (let r = 1; r < rows - 1; r++)
        orderedCells.push({ c: cols - 1, r, edge: 'right' });
    }

    for (const cell of orderedCells) {
      if (placed.length >= maxQty) break;
      const x = roundCoord(cell.c * w);
      const y = roundCoord(cell.r * l);
      if (
        isBoxWithinPalletBounds(x, y, w, l, settings) &&
        !hasOverlap(placed, x, y, w, l)
      ) {
        placed.push({
          order,
          x,
          y,
          width: w,
          length: l,
          height: roundCoord(order.height),
          rotated,
          labelEdge: cell.edge,
        });
      }
    }
  }

  // Always prefer the box's configured tagSide (e.g. 'front'), switching ONLY if blocked
  const centered = centerLayerOnDeck(placed, deckW, deckL);
  return centered.map((b) => ({
    ...b,
    labelEdge:
      chooseOutwardLabelEdge(b, centered, b.order.tagSide ?? 'front') ??
      b.labelEdge,
  }));
}

/**
 * Dense full-grid layout for 4W closed box truck floor loading (zero air gaps, uses full W x L floor).
 */
function buildDenseFloorGrid(
  order: ResolvedOrderItem,
  maxQty: number,
  orient: OrientationOption,
  settings: PalletSettings
): LayerBoxPlacement[] {
  const deckW = settings.palletWidth;
  const deckL = settings.palletLength;
  const { w, l, rotated } = orient;

  const cols = Math.floor((deckW + EPS) / w);
  const rows = Math.floor((deckL + EPS) / l);
  if (cols === 0 || rows === 0) return [];

  const placed: LayerBoxPlacement[] = [];
  // Load front-to-back (r = 0..rows-1) and left-to-right (c = 0..cols-1) tightly touching
  for (let r = 0; r < rows && placed.length < maxQty; r++) {
    for (let c = 0; c < cols && placed.length < maxQty; c++) {
      const x = roundCoord(c * w);
      const y = roundCoord(r * l);
      const edge: LabelEdge =
        r === 0
          ? 'front'
          : r === rows - 1
            ? 'back'
            : c === 0
              ? 'left'
              : 'right';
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
  return placed;
}

/**
 * Find the tightest adjacent placement for a mixed-SKU / residual box.
 * - On 6W pallets (`requireOutward = true`): guarantees every box in the layer maintains
 *   an unobstructed outward-facing label edge while maximizing box-to-box contact (zero air gap!).
 * - On 4W floors (`requireOutward = false`): packs densely front-to-back across the entire floor!
 */
function findBestTightPlacement(
  placed: LayerBoxPlacement[],
  order: ResolvedOrderItem,
  settings: PalletSettings,
  requireOutward: boolean,
  blockedZones?: readonly Rect2DZone[],
  /** Extra rule a spot must pass, e.g. resting on the layer below. */
  accepts?: (spot: Rect2D) => boolean
): {
  x: number;
  y: number;
  w: number;
  l: number;
  rotated: boolean;
  edge: LabelEdge;
} | null {
  const deckW = settings.palletWidth;
  const deckL = settings.palletLength;
  const orientations = getValidOrientations(order, deckW, deckL);
  if (orientations.length === 0) return null;

  let best: {
    x: number;
    y: number;
    w: number;
    l: number;
    rotated: boolean;
    edge: LabelEdge;
    score: number;
  } | null = null;

  // Edges of each placed box that still see the outside (worked out once, on first need).
  let openCache: LabelEdge[][] | undefined;
  const openEdges = () => openCache ??= placed.map((box) =>
    LABEL_EDGES.filter((e) => !placed.some((other) => blocksEdge(box, other, e))));

  for (const orient of orientations) {
    const { w, l, rotated } = orient;

    const xAnchors = new Set<number>([0]);
    const yAnchors = new Set<number>([0]);
    if (blockedZones) {
      for (const bz of blockedZones) {
        xAnchors.add(roundCoord(bz.x + bz.width));
        xAnchors.add(roundCoord(bz.x - w));
        yAnchors.add(roundCoord(bz.y + bz.length));
        yAnchors.add(roundCoord(bz.y - l));
      }
    }

    for (let i = 0; i < placed.length; i++) {
      const b = placed[i];
      xAnchors.add(roundCoord(b.x));
      xAnchors.add(roundCoord(b.x + b.width));
      xAnchors.add(roundCoord(b.x - w));
      yAnchors.add(roundCoord(b.y));
      yAnchors.add(roundCoord(b.y + b.length));
      yAnchors.add(roundCoord(b.y - l));
    }

    const sortedX = Array.from(xAnchors)
      .filter((x) => x >= -EPS && x + w <= deckW + EPS)
      .sort((a, b) => a - b);
    const sortedY = Array.from(yAnchors)
      .filter((y) => y >= -EPS && y + l <= deckL + EPS)
      .sort((a, b) => a - b);

    for (const y of sortedY) {
      for (const x of sortedX) {
        if (!isBoxWithinPalletBounds(x, y, w, l, settings)) continue;
        if (hasOverlap(placed, x, y, w, l, blockedZones)) continue;

        const candRect: Rect2D = { x, y, width: w, length: l };
        if (accepts && !accepts(candRect)) continue;
        let chosenEdge: LabelEdge =
          x <= EDGE_EPS
            ? 'left'
            : y <= EDGE_EPS
              ? 'front'
              : x + w >= deckW - EDGE_EPS
                ? 'right'
                : 'back';

        if (requireOutward) {
          const allRects: Rect2D[] = [...placed, candRect];
          const myEdge = chooseOutwardLabelEdge(
            candRect,
            allRects,
            order.tagSide ?? 'front'
          );
          if (!myEdge) continue;

          // Ensure adding this box does NOT trap any existing box in the interior:
          // a box is trapped once the new box blocks every edge that was still open.
          let trapsExisting = false;
          for (let i = 0; i < placed.length; i++) {
            const open = openEdges()[i];
            if (open.length === 0 || open.every((e) => blocksEdge(placed[i], candRect, e))) {
              trapsExisting = true;
              break;
            }
          }
          if (trapsExisting) continue;
          chosenEdge = myEdge;
        }

        // Strongly prefer touching existing boxes tightly (zero gap!) and compact bounding spread
        const contact = computeContactLength(placed, x, y, w, l);
        let maxX = x + w;
        let maxY = y + l;
        for (let i = 0; i < placed.length; i++) {
          if (placed[i].x + placed[i].width > maxX) {
            maxX = placed[i].x + placed[i].width;
          }
          if (placed[i].y + placed[i].length > maxY) {
            maxY = placed[i].y + placed[i].length;
          }
        }
        const spreadPenalty = (maxX + maxY) * 8;
        const posPenalty = y * 3 + x * 1.5;
        const unrotBonus = !rotated ? 0.2 : 0;
        const score = contact * 30 - spreadPenalty - posPenalty + unrotBonus;

        if (!best || score > best.score) {
          best = { x, y, w, l, rotated, edge: chosenEdge, score };
        }
      }
    }
  }

  return best
    ? {
        x: best.x,
        y: best.y,
        w: best.w,
        l: best.l,
        rotated: best.rotated,
        edge: best.edge,
      }
    : null;
}

type LayerShape = Omit<LayerBoxPlacement, 'order'>[];
const layerShapeCache = new Map<string, LayerShape>();
const LAYER_CACHE_LIMIT = 20000;

/**
 * The best single-SKU layer depends only on the box size, label side, the deck and the
 * quantity cap, so the balancer's many trial packs reuse it instead of rebuilding it.
 */
export function computeBestHomogeneousLayer(
  order: ResolvedOrderItem,
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS,
  maxQty: number = 200
): LayerBoxPlacement[] {
  const eff = getEffectivePackingSettings(settings);
  const key = [
    order.width, order.length, order.height, order.tagSide ?? '', maxQty,
    eff.vehicleType, eff.palletWidth, eff.palletLength,
  ].join('|');
  let shape = layerShapeCache.get(key);
  if (!shape) {
    shape = buildBestHomogeneousLayer(order, eff, maxQty).map(({ order: _order, ...box }) => box);
    if (layerShapeCache.size >= LAYER_CACHE_LIMIT) layerShapeCache.clear();
    layerShapeCache.set(key, shape);
  }
  return shape.map((box) => ({ ...box, order }));
}

/**
 * Two-block layer of one box: a grid in one orientation, then the strip left over along
 * the other axis filled with the box turned 90°. E.g. 0.50 x 0.67 on a 1.10 x 1.20 deck:
 * two boxes side by side (1.00 x 0.67) plus one turned box behind them (0.67 x 0.50) =
 * 3 per layer, where a single orientation fits only 2. Every layer uses the same pattern,
 * so stacked layers stay flush. Each strip is centered across the deck.
 */
function buildMixedOrientationLayer(
  order: ResolvedOrderItem,
  maxQty: number,
  orientations: readonly OrientationOption[],
  settings: PalletSettings
): LayerBoxPlacement[] {
  if (orientations.length < 2 || maxQty <= 0) return [];
  const deckW = settings.palletWidth;
  const deckL = settings.palletLength;
  const height = roundCoord(order.height);
  let best: LayerBoxPlacement[] = [];

  for (const splitAlong of ['y', 'x'] as const) {
    for (const [first, second] of [
      [orientations[0], orientations[1]],
      [orientations[1], orientations[0]],
    ]) {
      // "across" is the deck side the strips span; "along" is the side the strips stack on.
      const across = splitAlong === 'y' ? deckW : deckL;
      const along = splitAlong === 'y' ? deckL : deckW;
      const size = (o: OrientationOption) =>
        splitAlong === 'y' ? { a: o.w, b: o.l } : { a: o.l, b: o.w };
      const s1 = size(first);
      const s2 = size(second);
      const per1 = Math.floor((across + EPS) / s1.a);
      const per2 = Math.floor((across + EPS) / s2.a);
      if (per1 === 0 || per2 === 0) continue;
      const maxRows1 = Math.floor((along + EPS) / s1.b);
      for (let rows1 = 1; rows1 <= maxRows1; rows1++) {
        const rows2 = Math.floor((along - rows1 * s1.b + EPS) / s2.b);
        if (rows2 < 1) continue;
        if (per1 * rows1 + per2 * rows2 <= best.length) continue;
        const placed: LayerBoxPlacement[] = [];
        const strips = [
          { o: first, s: s1, per: per1, rows: rows1, start: 0 },
          { o: second, s: s2, per: per2, rows: rows2, start: rows1 * s1.b },
        ];
        for (const strip of strips) {
          const offset = (across - strip.per * strip.s.a) / 2;
          for (let r = 0; r < strip.rows; r++) {
            for (let c = 0; c < strip.per; c++) {
              if (placed.length >= maxQty) break;
              const a = roundCoord(offset + c * strip.s.a);
              const b = roundCoord(strip.start + r * strip.s.b);
              placed.push({
                order,
                x: splitAlong === 'y' ? a : b,
                y: splitAlong === 'y' ? b : a,
                width: strip.o.w,
                length: strip.o.l,
                height,
                rotated: strip.o.rotated,
                labelEdge: 'front',
              });
            }
          }
        }
        if (
          placed.length > best.length &&
          placed.every((box) => isBoxWithinPalletBounds(box.x, box.y, box.width, box.length, settings))
        ) {
          best = placed;
        }
      }
    }
  }

  if (!best.length) return [];
  const centered = centerLayerOnDeck(best, deckW, deckL);
  const labelled = centered.map((box) => ({
    ...box,
    labelEdge: chooseOutwardLabelEdge(box, centered, box.order.tagSide ?? 'front'),
  }));
  // Every box needs a tag that faces out; otherwise keep the single-orientation layer.
  if (labelled.some((box) => !box.labelEdge)) return [];
  return labelled.map((box) => ({ ...box, labelEdge: box.labelEdge! }));
}

function buildBestHomogeneousLayer(
  order: ResolvedOrderItem,
  eff: PalletSettings,
  maxQty: number
): LayerBoxPlacement[] {
  const settings = eff;
  const is4W = settings.vehicleType === '4w';
  const orientations = getValidOrientations(
    order,
    eff.palletWidth,
    eff.palletLength
  );
  if (orientations.length === 0 || maxQty <= 0) return [];

  let best: LayerBoxPlacement[] = [];
  let bestScore = -1;

  for (const orient of orientations) {
    const candidates = is4W
      ? [buildDenseFloorGrid(order, maxQty, orient, eff)]
      : [
          buildTightPalletRingGrid(order, maxQty, orient, eff, 'x'),
          buildTightPalletRingGrid(order, maxQty, orient, eff, 'y'),
        ];

    for (const layout of candidates) {
      const count = layout.length;
      if (count === 0) continue;
      const unrotBonus = !orient.rotated ? 0.1 : 0;
      const score = count * 10 + unrotBonus;
      if (score > bestScore) {
        bestScore = score;
        best = layout;
      }
    }
  }

  // Mixed orientations only when they fit strictly more boxes than one orientation.
  if (!is4W) {
    const mixed = buildMixedOrientationLayer(order, maxQty, orientations, eff);
    if (mixed.length > best.length) best = mixed;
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
  const eff = getEffectivePackingSettings(settings);
  const layerCap = getSingleOrderLayerCapacity(order, settings);
  if (layerCap <= 0) return 0;
  if (!order.boxStackable) return layerCap;
  const netH = getNetStackableHeight(eff);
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
  deckArea: number,
  isPartial = false
): BuiltLayer {
  let maxH = 0;
  let areaUsed = 0;
  let noPalletStack = false;
  for (const b of boxes) {
    if (b.height > maxH) maxH = b.height;
    areaUsed += b.width * b.length;
    if (b.order.noPalletStack) noPalletStack = true;
  }
  const areaPct = Math.min(100, round1((areaUsed / deckArea) * 100));
  return {
    boxType,
    boxStackable,
    noPalletStack,
    height: round3(maxH),
    boxes,
    areaUsed: roundCoord(areaUsed),
    areaUtilizationPct: areaPct,
    isPartial,
  };
}

const mixedLayerCache = new Map<string, { boxes: LayerBoxPlacement[]; consumed: Map<number, number> }>();
const MIXED_CACHE_LIMIT = 4000;

/** Cached: trial packs of a round try the same remainder combinations again and again. */
function packMixedTightLayer(
  pools: OrderPool[],
  seedPool: OrderPool,
  effSettings: PalletSettings,
  requireOutward: boolean
): { boxes: LayerBoxPlacement[]; consumed: Map<number, number> } {
  const key = JSON.stringify([
    seedPool.poolId, requireOutward, effSettings,
    pools.map((pool) => [pool.poolId, pool.remaining, pool.order]),
  ]);
  let result = mixedLayerCache.get(key);
  if (!result) {
    result = packMixedTightLayerUncached(pools, seedPool, effSettings, requireOutward);
    if (mixedLayerCache.size >= MIXED_CACHE_LIMIT) mixedLayerCache.clear();
    mixedLayerCache.set(key, result);
  }
  return { boxes: result.boxes.map((box) => ({ ...box })), consumed: new Map(result.consumed) };
}

function packMixedTightLayerUncached(
  pools: OrderPool[],
  seedPool: OrderPool,
  effSettings: PalletSettings,
  requireOutward: boolean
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

  // Start with the seed pool's tight layout shifted to (0, 0) so mixed boxes snap tightly beside it
  const seedLayout = computeBestHomogeneousLayer(
    seedPool.order,
    effSettings,
    seedPool.remaining
  );
  if (seedLayout.length > 0) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    for (const b of seedLayout) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
    }
    for (const b of seedLayout) {
      placed.push({
        ...b,
        x: roundCoord(b.x - minX),
        y: roundCoord(b.y - minY),
      });
    }
    consumed.set(seedPool.poolId, seedLayout.length);
  }

  for (const pool of orderedPools) {
    let used = consumed.get(pool.poolId) ?? 0;
    while (used < pool.remaining) {
      const cand = findBestTightPlacement(
        placed,
        pool.order,
        effSettings,
        requireOutward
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

  if (requireOutward && placed.length > 0) {
    const centered = centerLayerOnDeck(
      placed,
      effSettings.palletWidth,
      effSettings.palletLength
    );
    const relabeled = centered.map((b) => ({
      ...b,
      labelEdge:
        chooseOutwardLabelEdge(b, centered, b.order.tagSide ?? 'front') ??
        b.labelEdge,
    }));
    return { boxes: relabeled, consumed };
  }

  return { boxes: placed, consumed };
}

const bucketCache = new Map<string, BuiltLayer[]>();
const BUCKET_CACHE_LIMIT = 4000;

/**
 * The layers of one Box No. bucket depend only on its orders and the settings. The balancer
 * repacks a round many times changing one order at a time, so the other buckets come from
 * this cache. Callers get fresh copies of the layers and boxes, so later edits stay local.
 */
function buildLayersForBucket(
  orders: ResolvedOrderItem[],
  boxType: string,
  boxStackable: boolean,
  settings: PalletSettings
): BuiltLayer[] {
  if (orders.length === 0) return [];
  const key = JSON.stringify([boxType, boxStackable, settings, orders]);
  let layers = bucketCache.get(key);
  if (!layers) {
    layers = buildLayersForBucketUncached(orders, boxType, boxStackable, settings);
    if (bucketCache.size >= BUCKET_CACHE_LIMIT) bucketCache.clear();
    bucketCache.set(key, layers);
  }
  return layers.map((layer) => ({ ...layer, boxes: layer.boxes.map((box) => ({ ...box })) }));
}

function buildLayersForBucketUncached(
  orders: ResolvedOrderItem[],
  boxType: string,
  boxStackable: boolean,
  settings: PalletSettings
): BuiltLayer[] {
  const eff = getEffectivePackingSettings(settings);
  const is4W = settings.vehicleType === '4w';
  const deckArea = eff.palletWidth * eff.palletLength;

  const pools: OrderPool[] = orders.map((order, idx) => {
    const fullCap = getSingleOrderLayerCapacity(order, settings);
    const areaUsed = fullCap * order.width * order.length;
    const areaPct = Math.min(100, round1((areaUsed / deckArea) * 100));
    return {
      poolId: idx,
      order,
      remaining: order.qtyBox,
      layerCapacity: fullCap,
      homogeneousAreaPct: areaPct,
    };
  });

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

  // Phase 1: full layers of one box size share one layout, even across orders, so they stack
  // on each other. A sparse layout (< 65% deck) is used only when no other box size could mix in.
  const sizeKey = (order: ResolvedOrderItem) => `${order.width}|${order.length}|${order.height}`;
  const sizeGroups = new Map<string, OrderPool[]>();
  for (const pool of pools) {
    if (pool.layerCapacity <= 0) continue;
    const group = sizeGroups.get(sizeKey(pool.order));
    if (group) group.push(pool);
    else sizeGroups.set(sizeKey(pool.order), [pool]);
  }
  for (const group of sizeGroups.values()) {
    if (group[0].homogeneousAreaPct < 65 && sizeGroups.size > 1) continue;
    const template = computeBestHomogeneousLayer(group[0].order, settings, group[0].layerCapacity);
    if (template.length === 0) continue;
    while (group.reduce((sum, pool) => sum + pool.remaining, 0) >= template.length) {
      let next = 0;
      const boxes = template.map((box) => {
        while (group[next].remaining === 0) next++;
        group[next].remaining--;
        return { ...box, order: group[next].order };
      });
      layers.push(finalizeLayer(boxType, boxStackable, boxes, deckArea, false));
    }
  }

  // Phase 2: Tight mixed-order / residual layers
  while (true) {
    const activePools = pools.filter((p) => p.remaining > 0);
    if (activePools.length === 0) break;

    const seed = activePools[0];
    let attempt = packMixedTightLayer(activePools, seed, eff, !is4W);
    if (attempt.boxes.length === 0) break;

    const footprint = (boxes: readonly LayerBoxPlacement[]) =>
      boxes.reduce((area, box) => area + box.width * box.length, 0);
    let layerArea = footprint(attempt.boxes);
    if (!is4W && attempt.boxes.some((box) =>
      Math.abs(box.height - attempt.boxes[0].height) > STACK_PLANE_TOLERANCE
    )) {
      // Preserve the usable footprint when a level residual layer fits as well.
      const sameHeight = activePools.filter((pool) =>
        Math.abs(pool.order.height - seed.order.height) <= STACK_PLANE_TOLERANCE
      );
      const flatAttempt = packMixedTightLayer(sameHeight, seed, eff, true);
      const flatArea = footprint(flatAttempt.boxes);
      if (flatArea >= layerArea - EPS) {
        attempt = flatAttempt;
        layerArea = flatArea;
      }
    }
    const areaPct = Math.min(100, round1((layerArea / deckArea) * 100));
    const isPartial =
      attempt.boxes.length < seed.layerCapacity && areaPct < 55;

    layers.push(
      finalizeLayer(boxType, boxStackable, attempt.boxes, deckArea, isPartial)
    );
    for (const [poolId, qty] of attempt.consumed.entries()) {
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
 * whose total height is within maxHeight while maximizing loaded box volume.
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

  const volumeByLayer = new Map(available.map((layer) => [
    layer,
    layer.boxes.reduce((volume, box) => volume + box.width * box.length * box.height, 0),
  ]));
  const groups: HeightGroup[] = Array.from(groupMap.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([hMm, layers]) => {
      layers.sort((a, b) => {
        const volumeDiff = (volumeByLayer.get(b) ?? 0) - (volumeByLayer.get(a) ?? 0);
        if (Math.abs(volumeDiff) > EPS) return volumeDiff;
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
    const volumes = new Float64Array(maxTake + 1);
    for (let k = 1; k <= maxTake; k++) {
      volumes[k] = volumes[k - 1] + (volumeByLayer.get(layers[k - 1]) ?? 0);
    }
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
        const candScore = prevScore[h] + volumes[k];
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
    if (prevScore[h] > NEG_INF && (bestH === 0 || prevScore[h] > prevScore[bestH] + EPS)) {
      bestH = h;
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

export function isLayerSupportedBy(upper: BuiltLayer, lower: BuiltLayer, allowUneven = false): boolean {
  if (!allowUneven && (lower.isPartial || lower.boxes.some((box) => lower.height - box.height > STACK_PLANE_TOLERANCE))) return false;
  if (lower.boxes.length === 0) return false;
  if (putsBlackOnOther(upper.boxes, lower.boxes)) return false;
  for (const ub of upper.boxes) {
    const ubArea = ub.width * ub.length;
    if (ubArea <= EPS) continue;
    let supported = 0;
    for (const lb of lower.boxes) {
      // Only boxes whose top is flush with lower.height can physically support upper boxes
      if (Math.abs(lb.height - lower.height) > STACK_PLANE_TOLERANCE) continue;
      const ix = Math.max(0, Math.min(ub.x + ub.width, lb.x + lb.width) - Math.max(ub.x, lb.x));
      const iy = Math.max(0, Math.min(ub.y + ub.length, lb.y + lb.length) - Math.max(ub.y, lb.y));
      supported += ix * iy;
    }
    if (!hasEnoughBoxSupport(supported, ubArea)) return false;
  }
  return true;
}

function placeLayerOnSupport(
  remainder: BuiltLayer,
  top: BuiltLayer,
  settings: PalletSettings,
): BuiltLayer | undefined {
  const levelBoxes = top.boxes.filter((box) => Math.abs(top.height - box.height) <= STACK_PLANE_TOLERANCE);
  if (!levelBoxes.length) return undefined;
  if (isLayerSupportedBy(remainder, top, true)) return remainder;

  // Translate the whole layer to a supporting edge. Box orientations and label sightlines stay intact.
  const minX = Math.min(...remainder.boxes.map((box) => box.x));
  const minY = Math.min(...remainder.boxes.map((box) => box.y));
  const maxX = Math.max(...remainder.boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...remainder.boxes.map((box) => box.y + box.length));
  const tested = new Set<string>();
  for (const support of levelBoxes) {
    for (const dx of [support.x - minX, support.x + support.width - maxX]) {
      for (const dy of [support.y - minY, support.y + support.length - maxY]) {
        const key = `${roundCoord(dx)}|${roundCoord(dy)}`;
        if (tested.has(key)) continue;
        tested.add(key);
        const boxes = remainder.boxes.map((box) => ({ ...box, x: roundCoord(box.x + dx), y: roundCoord(box.y + dy) }));
        if (boxes.some((box) => !isBoxWithinPalletBounds(box.x, box.y, box.width, box.length, settings))) continue;
        const shifted = { ...remainder, boxes };
        if (isLayerSupportedBy(shifted, top, true)) return shifted;
      }
    }
  }
  return undefined;
}

function alignUpperLayerToLower(
  upper: BuiltLayer,
  lower: BuiltLayer
): BuiltLayer {
  if (upper.boxes.length === 0 || upper.boxes.length > lower.boxes.length) {
    return upper;
  }
  const usedSlots = new Set<number>();
  const aligned: LayerBoxPlacement[] = [];
  for (const ub of upper.boxes) {
    const uw = Math.min(ub.width, ub.length);
    const ul = Math.max(ub.width, ub.length);
    let matchIdx = -1;
    for (let j = 0; j < lower.boxes.length; j++) {
      if (usedSlots.has(j)) continue;
      const lb = lower.boxes[j];
      const lw = Math.min(lb.width, lb.length);
      const ll = Math.max(lb.width, lb.length);
      if (Math.abs(uw - lw) <= EPS && Math.abs(ul - ll) <= EPS) {
        matchIdx = j;
        break;
      }
    }
    if (matchIdx < 0) return upper;
    usedSlots.add(matchIdx);
    const slot = lower.boxes[matchIdx];
    aligned.push({
      ...ub,
      x: slot.x,
      y: slot.y,
      width: slot.width,
      length: slot.length,
      rotated: slot.rotated,
      labelEdge: slot.labelEdge,
    });
  }
  return { ...upper, boxes: aligned };
}

function makeDraftFromLayers(
  layers: BuiltLayer[],
  fallbackBoxType?: string,
  isFloorZone?: boolean
): PalletDraft {
  const sorted = [...layers].sort((a, b) => {
    const aTier = !a.boxStackable ? 2 : a.noPalletStack ? 1 : 0;
    const bTier = !b.boxStackable ? 2 : b.noPalletStack ? 1 : 0;
    if (aTier !== bTier) return aTier - bTier;
    const aPart = a.isPartial ? 1 : 0;
    const bPart = b.isPartial ? 1 : 0;
    if (aPart !== bPart) return aPart - bPart;
    const rankDiff = blackBoxRank(a.boxes) - blackBoxRank(b.boxes);
    if (rankDiff !== 0) return rankDiff;
    if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
      return b.areaUtilizationPct - a.areaUtilizationPct;
    }
    return b.height - a.height;
  });

  // Align upper boxes flush with matching lower slots so edges always line up. Neither the
  // sort nor the alignment may take a layer off the boxes the caller checked it rests on, so
  // use the first arrangement that keeps every layer supported (sorted first, as before).
  const align = (stack: BuiltLayer[]) =>
    stack.reduce<BuiltLayer[]>((done, layer, i) =>
      [...done, i === 0 ? layer : alignUpperLayerToLower(layer, done[i - 1])], []);
  const supported = (stack: BuiltLayer[]) =>
    stack.every((layer, i) => i === 0 || isLayerSupportedBy(layer, stack[i - 1], true));
  const arrangements = [align(sorted), sorted, align(layers), layers];
  const ordered = isFloorZone
    ? arrangements[0]
    : arrangements.find(supported) ?? arrangements[0];

  const distinctTypes = new Set<string>();
  const countByType = new Map<string, number>();
  let noPalletStack = false;
  let hasMovedItems = false;
  let usedHeight = 0;

  for (const l of ordered) {
    usedHeight = round3(usedHeight + l.height);
    for (const b of l.boxes) {
      distinctTypes.add(b.order.boxType);
      countByType.set(
        b.order.boxType,
        (countByType.get(b.order.boxType) ?? 0) + 1
      );
      if (b.order.noPalletStack) noPalletStack = true;
    }
    if (l.noPalletStack) noPalletStack = true;
    if (layerHasMoved(l)) hasMovedItems = true;
  }

  noPalletStack ||= Boolean(findPalletStackBlock(ordered));

  let primaryBoxType = fallbackBoxType ?? (ordered[0]?.boxType ?? 'Mixed');
  if (distinctTypes.size > 1) {
    let bestCount = -1;
    for (const [bt, cnt] of countByType.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        primaryBoxType = bt;
      }
    }
  } else if (distinctTypes.size === 1) {
    primaryBoxType = Array.from(distinctTypes)[0];
  }

  const primaryDeliveryPoint =
    ordered[0]?.boxes[0]?.order.deliveryPoint ?? '7D';

  return {
    deliveryPoint: primaryDeliveryPoint,
    primaryBoxType,
    isMixedRemainder: distinctTypes.size > 1,
    noPalletStack,
    ...(isFloorZone ? { isFloorZone: true } : {}),
    layers: ordered,
    usedHeight,
    hasMovedItems,
  };
}

/**
 * `upper` as it can rest on `lower`: as built, or with its boxes moved onto the matching slots below.
 * Undefined when neither is supported. Keep the returned layer so later support checks see its real place.
 */
/**
 * A finished pallet of one Box No.: every layer holds the same number of boxes and the top
 * is flat (e.g. 3 + 3 + 3 of a box that fits 3 per layer). It is not a remainder, so other
 * leftovers must not be piled on it; they form their own pallet, which can ride on top.
 */
function isFinishedFlatPallet(layers: readonly BuiltLayer[], netH: number): boolean {
  const boxes = layers.flatMap((layer) => layer.boxes);
  if (!layers.length || !boxes.length) return false;
  const { boxNo, height } = boxes[0].order;
  const usedHeight = layers.reduce((sum, layer) => sum + layer.height, 0);
  return boxes.every((box) => box.order.boxNo === boxNo) &&
    layers.every((layer) => layer.boxes.length === layers[0].boxes.length) &&
    // Full height: another layer of the same box would not fit.
    usedHeight + height > netH + EPS &&
    !findPalletStackBlock(layers);
}

/** True when adding layers would turn a finished flat pallet's top uneven. */
function spoilsFinishedPallet(
  before: readonly BuiltLayer[],
  after: readonly BuiltLayer[],
  netH: number,
): boolean {
  return isFinishedFlatPallet(before, netH) && Boolean(findPalletStackBlock(after));
}

function stackOn(upper: BuiltLayer, lower: BuiltLayer, isFloorZone?: boolean): BuiltLayer | undefined {
  if (isFloorZone || isLayerSupportedBy(upper, lower)) return upper;
  const aligned = alignUpperLayerToLower(upper, lower);
  return isLayerSupportedBy(aligned, lower) ? aligned : undefined;
}

function packLayersIntoDrafts(
  stackableLayers: BuiltLayer[],
  capLayers: BuiltLayer[],
  netH: number,
  fallbackBoxType?: string,
  isFloorZone?: boolean
): PalletDraft[] {
  const drafts: PalletDraft[] = [];
  let fullStackable = stackableLayers.filter((l) => !l.isPartial);
  const partialStackable = stackableLayers.filter((l) => Boolean(l.isPartial));

  const sortedCaps = [...capLayers].sort((a, b) => b.height - a.height);
  for (const cap of sortedCaps) {
    const headroom = round3(netH - cap.height);
    const base: BuiltLayer[] = [];
    let topCap = cap;
    if (headroom > EPS && fullStackable.length > 0) {
      const { chosen, remaining } = selectBestLayerSubset(
        fullStackable,
        headroom
      );
      if (chosen.length > 0) {
        const sortedCand = [...chosen].sort((a, b) => {
          const rankDiff = blackBoxRank(a.boxes) - blackBoxRank(b.boxes);
          if (rankDiff !== 0) return rankDiff;
          if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
            return b.areaUtilizationPct - a.areaUtilizationPct;
          }
          return b.height - a.height;
        });
        const validBase: BuiltLayer[] = [sortedCand[0]];
        const rejected: BuiltLayer[] = [];
        for (let i = 1; i < sortedCand.length; i++) {
          const prevL = validBase[validBase.length - 1];
          const placed = stackOn(sortedCand[i], prevL, isFloorZone);
          if (placed) {
            validBase.push(placed);
          } else {
            rejected.push(sortedCand[i]);
          }
        }
        const placedCap = stackOn(cap, validBase[validBase.length - 1], isFloorZone);
        if (placedCap) {
          topCap = placedCap;
          base.push(...validBase);
          fullStackable = [...rejected, ...remaining];
        }
      }
    }
    drafts.push(
      makeDraftFromLayers([...base, topCap], fallbackBoxType, isFloorZone)
    );
  }

  while (fullStackable.length > 0) {
    const { chosen, remaining } = selectBestLayerSubset(
      fullStackable,
      netH
    );
    if (chosen.length <= 1) {
      const single = chosen.length === 1 ? chosen[0] : fullStackable.shift()!;
      drafts.push(makeDraftFromLayers([single], fallbackBoxType, isFloorZone));
      if (chosen.length === 1) fullStackable = remaining;
    } else {
      // Sort candidate layers bottom-to-top and enforce physical support at every step
      const sortedCand = [...chosen].sort((a, b) => {
        const rankDiff = blackBoxRank(a.boxes) - blackBoxRank(b.boxes);
        if (rankDiff !== 0) return rankDiff;
        if (Math.abs(b.areaUtilizationPct - a.areaUtilizationPct) > EPS) {
          return b.areaUtilizationPct - a.areaUtilizationPct;
        }
        return b.height - a.height;
      });
      const validStack: BuiltLayer[] = [sortedCand[0]];
      const rejected: BuiltLayer[] = [];
      for (let i = 1; i < sortedCand.length; i++) {
        const nextL = sortedCand[i];
        const prevL = validStack[validStack.length - 1];
        const placed = stackOn(nextL, prevL, isFloorZone);
        if (placed) {
          validStack.push(placed);
        } else {
          rejected.push(nextL);
        }
      }
      drafts.push(makeDraftFromLayers(validStack, fallbackBoxType, isFloorZone));
      fullStackable = [...rejected, ...remaining];
    }
  }

  // Partial stackable layers can ONLY sit on top of a full supporting base (never beneath another layer)
  for (const part of partialStackable) {
    let placedOnExisting = false;
    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      if (d.noPalletStack) continue;
      if (d.usedHeight + part.height > netH + EPS) continue;
      const topL = d.layers[d.layers.length - 1];
      if (!topL || topL.isPartial || !topL.boxStackable || topL.noPalletStack) {
        continue;
      }
      const placed = stackOn(part, topL, isFloorZone);
      // Leftovers do not go on top of a finished flat pallet of one Box No.
      if (placed && !isFloorZone && spoilsFinishedPallet(d.layers, [...d.layers, placed], netH)) {
        continue;
      }
      if (placed) {
        drafts[i] = makeDraftFromLayers(
          [...d.layers, placed],
          fallbackBoxType,
          isFloorZone
        );
        placedOnExisting = true;
        break;
      }
    }
    if (!placedOnExisting) {
      drafts.push(makeDraftFromLayers([part], fallbackBoxType, isFloorZone));
    }
  }

  return drafts;
}

/**
 * Direct floor-load packing for 4-Wheel Closed Box Truck (settings.vehicleType === '4w'):
 * - Packs directly across truck4W.width x truck4W.length x truck4W.height (NO pallets).
 * - Multiple SKUs / boxTypes share the truck floor tightly (zero air gaps).
 * - noPalletStack === false && boxStackable === true form lower stackable layers;
 *   noPalletStack === true or !boxStackable sit strictly on the top-most layer (never stacked on!).
 * - Each resulting PalletDraft represents 1 4W truck floor load (isFloorZone: true).
 */
function build4WFloorDraftsForRound(
  validOrders: ResolvedOrderItem[],
  settings: PalletSettings
): PalletDraft[] {
  const eff = getEffectivePackingSettings(settings);
  const netH = getNetStackableHeight(eff);
  if (netH <= EPS) return [];

  const wheelArches = settings.floorWheelArches === false ? [] : get4WWheelArchZones(eff.palletWidth, eff.palletLength);

  // Build Layer 0 avoiding inner wheel arches using tight placement
  const buildFloorAwareLayers = (
    orders: ResolvedOrderItem[],
    boxType: string,
    boxStackable: boolean
  ): BuiltLayer[] => {
    if (orders.length === 0) return [];
    const deckArea = eff.palletWidth * eff.palletLength;
    const pools: OrderPool[] = orders.map((order, idx) => {
      const fullCap = getSingleOrderLayerCapacity(order, settings);
      const areaUsed = fullCap * order.width * order.length;
      return {
        poolId: idx,
        order,
        remaining: order.qtyBox,
        layerCapacity: fullCap,
        homogeneousAreaPct: Math.min(100, round1((areaUsed / deckArea) * 100)),
      };
    });

    const layers: BuiltLayer[] = [];
    // First floor layer (z = 0): strictly avoid left/right wheel-arch zones
    const floorPlaced: LayerBoxPlacement[] = [];
    for (const pool of pools) {
      while (pool.remaining > 0) {
        const cand = findBestTightPlacement(
          floorPlaced,
          pool.order,
          eff,
          false,
          wheelArches
        );
        if (!cand) break;
        floorPlaced.push({
          order: pool.order,
          x: cand.x,
          y: cand.y,
          width: cand.w,
          length: cand.l,
          height: roundCoord(pool.order.height),
          rotated: cand.rotated,
          labelEdge: cand.edge,
        });
        pool.remaining--;
      }
    }
    if (floorPlaced.length > 0) {
      layers.push(finalizeLayer(boxType, boxStackable, floorPlaced, deckArea));
    }

    // Upper layers (z >= wheelArchHeight): stack freely over full 4W cargo width
    const remainingOrders = pools
      .filter((p) => p.remaining > 0)
      .map((p) => ({ ...p.order, qtyBox: p.remaining }));
    if (remainingOrders.length > 0) {
      layers.push(
        ...buildLayersForBucket(remainingOrders, boxType, boxStackable, settings)
      );
    }
    return layers;
  };

  const baseOrders = validOrders.filter(
    (o) => !o.noPalletStack && o.boxStackable
  );
  const topOrders = validOrders.filter(
    (o) => o.noPalletStack || !o.boxStackable
  );

  const baseLayers = buildFloorAwareLayers(baseOrders, 'Floor Base', true);
  const topLayers =
    baseLayers.length > 0
      ? buildLayersForBucket(topOrders, 'Floor Top', false, settings)
      : buildFloorAwareLayers(topOrders, 'Floor Top', false);

  return packLayersIntoDrafts(baseLayers, topLayers, netH, 'Floor Load', true);
}

/**
 * Try to insert compatible smaller boxes from remainder layers into empty corners/gaps
 * of an existing partial layer (e.g. L-shaped 3-box layer) so space is used cleanly.
 */
function fillPartialLayersWithSmallRemainders(
  drafts: PalletDraft[],
  remLayers: BuiltLayer[],
  settings: PalletSettings
): { drafts: PalletDraft[]; remainingLayers: BuiltLayer[] } {
  if (drafts.length === 0 || remLayers.length === 0) {
    return { drafts, remainingLayers: remLayers };
  }
  const deckArea = settings.palletWidth * settings.palletLength;
  const remBoxes: { order: ResolvedOrderItem; qty: number }[] = [];
  for (const rl of remLayers) {
    for (const b of rl.boxes) {
      const existing = remBoxes.find(
        (rb) =>
          rb.order.id === b.order.id &&
          rb.order.boxNo === b.order.boxNo &&
          rb.order.fgCode === b.order.fgCode
      );
      if (existing) existing.qty++;
      else remBoxes.push({ order: b.order, qty: 1 });
    }
  }
  if (remBoxes.length === 0) return { drafts, remainingLayers: remLayers };

  const updatedDrafts = drafts.map((d) => ({
    ...d,
    layers: d.layers.map((l) => ({ ...l, boxes: [...l.boxes] })),
  }));

  for (const draft of updatedDrafts) {
    for (let li = 0; li < draft.layers.length; li++) {
      const layer = draft.layers[li];
      if (layer.areaUtilizationPct >= 82) continue;
      const hasLayerAbove = li < draft.layers.length - 1;
      const below = li > 0 ? draft.layers[li - 1] : undefined;
      // A box added above the first layer must rest on the layer below (not over a gap).
      const restsOnBelow = below
        ? (spot: Rect2D) => isLayerSupportedBy(
          { ...layer, boxes: [{ ...layer.boxes[0], ...spot }] }, below, true)
        : undefined;
      const sizeBefore = layer.boxes.length;

      for (const rb of remBoxes) {
        if (rb.qty <= 0) continue;
        // Boxes that take nothing on top cannot go under another layer.
        if (hasLayerAbove && !rb.order.boxStackable) continue;
        // Black boxes stay at the bottom: keep other boxes from ending up beneath them.
        if (below && putsBlackOnOther([rb], below.boxes)) continue;
        if (hasLayerAbove && putsBlackOnOther(draft.layers[li + 1].boxes, [rb])) continue;
        // Must fit within this layer's height; if there is an upper layer above this one,
        // require exact matching height so the supporting surface stays 100% flat.
        if (rb.order.height > layer.height + 0.015) continue;
        if (
          li < draft.layers.length - 1 &&
          Math.abs(rb.order.height - layer.height) > STACK_PLANE_TOLERANCE
        ) {
          continue;
        }
        if (rb.order.noPalletStack !== layer.noPalletStack && !layer.noPalletStack) {
          continue;
        }
        while (rb.qty > 0) {
          const cand = findBestTightPlacement(
            layer.boxes,
            rb.order,
            settings,
            true,
            undefined,
            restsOnBelow
          );
          if (!cand) break;
          layer.boxes.push({
            order: rb.order,
            x: cand.x,
            y: cand.y,
            width: cand.w,
            length: cand.l,
            height: roundCoord(rb.order.height),
            rotated: cand.rotated,
            labelEdge: cand.edge,
          });
          rb.qty--;
        }
      }
      if (layer.boxes.length === sizeBefore) continue;
      // Re-center a single-layer pallet so it does not sit flush to one edge. Layers with
      // others above or below keep their place, or they would slide off their support.
      const shouldCenter = draft.layers.length === 1;
      const centeredBoxes = (shouldCenter
        ? centerLayerOnDeck(layer.boxes, settings.palletWidth, settings.palletLength)
        : layer.boxes
      ).map((b) => ({
        ...b,
        labelEdge:
          chooseOutwardLabelEdge(b, layer.boxes, b.order.tagSide ?? 'front') ??
          b.labelEdge,
      }));
      draft.layers[li] = finalizeLayer(
        layer.boxType,
        layer.boxStackable,
        centeredBoxes,
        deckArea
      );
    }
  }

  // Re-evaluate drafts cleanly with makeDraftFromLayers
  const finalDrafts = updatedDrafts.map((d) =>
    makeDraftFromLayers(d.layers, d.primaryBoxType, d.isFloorZone)
  );

  // Rebuild remaining unconsumed remainder layers
  const unconsumedOrders: ResolvedOrderItem[] = remBoxes
    .filter((rb) => rb.qty > 0)
    .map((rb) => ({ ...rb.order, qtyBox: rb.qty }));

  if (unconsumedOrders.length === 0) {
    return { drafts: finalDrafts, remainingLayers: [] };
  }

  const stackableRem = unconsumedOrders.filter((o) => o.boxStackable);
  const nonStackRem = unconsumedOrders.filter((o) => !o.boxStackable);
  const rebuiltLayers = [
    ...buildLayersForBucket(
      stackableRem,
      stackableRem[0]?.boxType ?? 'Mixed',
      true,
      settings
    ),
    ...buildLayersForBucket(
      nonStackRem,
      nonStackRem[0]?.boxType ?? 'Mixed',
      false,
      settings
    ),
  ];

  return { drafts: finalDrafts, remainingLayers: rebuiltLayers };
}

/** Black boxes and other boxes as separate, non-empty groups. */
function splitBlackOrders(orders: ResolvedOrderItem[]): ResolvedOrderItem[][] {
  return [
    orders.filter((order) => blackBoxRank([order]) === 0),
    orders.filter((order) => blackBoxRank([order]) !== 0),
  ].filter((group) => group.length > 0);
}

/** A pallet takes no pallet on top when a box forbids it or its top surface is not safe. */
export function blocksPalletOnTop(layers: BuiltLayer[]): boolean {
  return layers.some((layer) => layer.noPalletStack || layer.boxes.some((box) => box.order.noPalletStack)) ||
    Boolean(findPalletStackBlock(layers));
}

/**
 * Check pairs that were separated by SKU or the height-based remainder threshold.
 * Work within one delivery point and only replace the originals if both fit on one deck.
 */
function mergeCompatibleDrafts(
  drafts: PalletDraft[],
  settings: PalletSettings,
  netHeight: number,
): PalletDraft[] {
  const deckArea = settings.palletWidth * settings.palletLength;
  const volume = (draft: PalletDraft) => draft.layers.reduce((total, layer) =>
    total + layer.boxes.reduce((sum, box) => sum + box.width * box.length * box.height, 0), 0);
  const candidates = drafts.map((draft) => ({ draft, volume: volume(draft) }));

  const mergeStack = (lower: PalletDraft, upper: PalletDraft, uneven: boolean) => {
    const supportingLayer = lower.layers.at(-1);
    if (!supportingLayer?.boxStackable || lower.usedHeight + upper.usedHeight > netHeight + EPS ||
      (uneven && upper.layers.length !== 1)) return;
    const differentHeights = supportingLayer.boxes.some((box) => supportingLayer.height - box.height > EPS);
    if (differentHeights !== uneven) return;
    const bottom = placeLayerOnSupport(upper.layers[0], supportingLayer, settings);
    if (!bottom) return;
    // Translate the whole upper draft so support between its own layers stays the same.
    const dx = bottom.boxes[0].x - upper.layers[0].boxes[0].x;
    const dy = bottom.boxes[0].y - upper.layers[0].boxes[0].y;
    const rest = upper.layers.slice(1).map((layer) => ({
      ...layer,
      boxes: layer.boxes.map((box) => ({ ...box, x: roundCoord(box.x + dx), y: roundCoord(box.y + dy) })),
    }));
    if (rest.some((layer) => layer.boxes.some((box) =>
      !isBoxWithinPalletBounds(box.x, box.y, box.width, box.length, settings)))) return;
    const layers = [...lower.layers, { ...bottom, unevenSupport: uneven || bottom.unevenSupport }, ...rest];
    return {
      ...lower,
      layers,
      noPalletStack: blocksPalletOnTop(layers),
      usedHeight: round3(lower.usedHeight + upper.usedHeight),
      isMixedRemainder: lower.isMixedRemainder || upper.isMixedRemainder || lower.primaryBoxType !== upper.primaryBoxType,
      hasMovedItems: lower.hasMovedItems || upper.hasMovedItems,
    };
  };

  const collectOrders = (boxes: LayerBoxPlacement[]): ResolvedOrderItem[] => {
    const counts = new Map<string, ResolvedOrderItem>();
    for (const { order } of boxes) {
      const entry = counts.get(order.id);
      if (entry) entry.qtyBox++;
      else counts.set(order.id, { ...order, qtyBox: 1 });
    }
    return [...counts.values()];
  };

  const repackTopLayer = (base: PalletDraft, extra: PalletDraft, uneven: boolean) => {
    if (extra.layers.length !== 1) return;
    const top = base.layers.at(-1)!;
    const support = base.layers.at(-2);
    const boxes = [...top.boxes, ...extra.layers[0].boxes];
    const footprint = boxes.reduce((sum, box) => sum + box.width * box.length, 0);
    if (footprint > deckArea + EPS) return;
    const differentHeights = boxes.some((box) => Math.abs(box.height - boxes[0].height) > EPS);
    if (differentHeights !== uneven) return;
    const pools: OrderPool[] = collectOrders(boxes).map((order, poolId) => ({
      poolId, order, remaining: order.qtyBox, layerCapacity: order.qtyBox, homogeneousAreaPct: 0,
    }));
    for (const seed of pools) {
      const packed = packMixedTightLayer(pools, seed, settings, true).boxes;
      if (packed.length !== boxes.length ||
        packed.some((box) => !isBoxOutwardFacing(box, packed, box.labelEdge))) continue;
      const layer = finalizeLayer('Mixed', packed.every((box) => box.order.boxStackable), packed, deckArea);
      const usedHeight = round3(base.usedHeight - top.height + layer.height);
      if (usedHeight > netHeight + EPS) continue;
      if (!support) {
        return makeDraftFromLayers([layer]);
      }
      if (!support.boxStackable || !isLayerSupportedBy(layer, support, true)) continue;
      const usesUnevenSupport = support.boxes.some((box) => support.height - box.height > EPS);
      if (usesUnevenSupport && !uneven) continue;
      const layers = [...base.layers.slice(0, -1), { ...layer, unevenSupport: usesUnevenSupport }];
      return {
        ...base,
        layers,
        usedHeight,
        isMixedRemainder: base.isMixedRemainder || extra.isMixedRemainder || base.primaryBoxType !== extra.primaryBoxType,
        noPalletStack: blocksPalletOnTop(layers),
        hasMovedItems: base.hasMovedItems || extra.hasMovedItems,
      };
    }
  };

  const repackMultipleLayers = (first: PalletDraft, second: PalletDraft) => {
    if (first.layers.length < 2 || second.layers.length < 2) return;
    const orders = collectOrders([...first.layers, ...second.layers].flatMap((layer) => layer.boxes));
    const byHeightAndStackability = new Map<string, ResolvedOrderItem[]>();
    for (const order of orders) {
      const key = `${order.height}|${order.boxStackable}`;
      const group = byHeightAndStackability.get(key) ?? [];
      group.push(order);
      byHeightAndStackability.set(key, group);
    }
    const groups = [...byHeightAndStackability.values()];
    return repackGroups(groups, orders) ??
      (blackBoxRank(orders) === 1 ? repackGroups(groups.flatMap(splitBlackOrders), orders) : undefined);
  };

  const repackGroups = (groups: ResolvedOrderItem[][], orders: ResolvedOrderItem[]) => {
    const layers = groups.flatMap((group) =>
      buildLayersForBucket(group, 'Mixed', group[0].boxStackable, settings));
    if (layers.reduce((sum, layer) => sum + layer.height, 0) > netHeight + EPS) return;
    const expectedBoxes = orders.reduce((sum, order) => sum + order.qtyBox, 0);
    const result = packLayersIntoDrafts(
      layers.filter((layer) => layer.boxStackable),
      layers.filter((layer) => !layer.boxStackable),
      netHeight,
    );
    if (result.length !== 1) return;
    const draft = result[0];
    if (draft.layers.reduce((sum, layer) => sum + layer.boxes.length, 0) !== expectedBoxes) return;
    if (draft.layers.some((layer, index) => index > 0 && (
      !draft.layers[index - 1].boxStackable || !isLayerSupportedBy(layer, draft.layers[index - 1], true)
    ))) return;
    return draft;
  };

  for (const uneven of [false, true]) {
    for (let i = 0; i < candidates.length; i++) {
      const first = candidates[i];
      for (let j = i + 1; j < candidates.length;) {
        const second = candidates[j];
        const totalVolume = first.volume + second.volume;
        const merged = totalVolume <= deckArea * netHeight + EPS
          ? repackTopLayer(first.draft, second.draft, uneven) ??
            repackTopLayer(second.draft, first.draft, uneven) ??
            mergeStack(first.draft, second.draft, uneven) ??
            mergeStack(second.draft, first.draft, uneven) ??
            (uneven ? undefined : repackMultipleLayers(first.draft, second.draft))
          : undefined;
        // A finished flat pallet of one Box No. keeps its flat top: the remainder stays a
        // pallet of its own and can ride on top instead.
        const losesFlatTop = merged !== undefined && (
          spoilsFinishedPallet(first.draft.layers, merged.layers, netHeight) ||
          spoilsFinishedPallet(second.draft.layers, merged.layers, netHeight));
        if (!merged || losesFlatTop) {
          j++;
          continue;
        }
        first.draft = merged;
        first.volume = totalVolume;
        candidates.splice(j, 1);
        // A successful repack can change the footprint enough to fit an earlier candidate.
        j = i + 1;
      }
    }
  }
  return candidates.map(({ draft }) => draft);
}

/**
 * Pack all valid orders of a single Bin Time round into PalletDrafts:
 * - For '4w': direct floor-load packing inside truck4W (no pallets).
 * - For '6w':
 *   1) Group by Box Type, then sub-group by Box No. FIRST so identical Box No.
 *      (e.g. T-414 with T-414, T-513 with T-513) form pure single-SKU/BoxNo pallets first.
 *   2) Consolidate only partial (<55% height) remainder layers within the same Box Type.
 *   3) Consolidate remaining cross-type partial (<55% height) pallets only when saving pallets.
 */
function build6WDraftsForDeliveryPoint(
  ordersInDp: ResolvedOrderItem[],
  settings: PalletSettings,
  netH: number
): PalletDraft[] {
  const typeGroups = new Map<
    string,
    { displayType: string; orders: ResolvedOrderItem[] }
  >();
  for (const order of ordersInDp) {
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
    // Sub-group by Box No. first so identical Box No. boxes pack onto their own pallets first
    const boxNoGroups = new Map<string, ResolvedOrderItem[]>();
    for (const order of orders) {
      const boxNoKey = order.boxNo.trim().toUpperCase() || order.fgCode;
      const list = boxNoGroups.get(boxNoKey);
      if (list) list.push(order);
      else boxNoGroups.set(boxNoKey, [order]);
    }

    const sameTypeRemStackable: BuiltLayer[] = [];
    const sameTypeRemCaps: BuiltLayer[] = [];
    const groupFullDrafts: PalletDraft[] = [];
    const groupRemLayers: BuiltLayer[] = [];

    for (const boxNoOrders of boxNoGroups.values()) {
      const stackableOrders = boxNoOrders.filter((o) => o.boxStackable);
      const nonStackableOrders = boxNoOrders.filter((o) => !o.boxStackable);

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

      const boxNoDrafts = packLayersIntoDrafts(
        stackableLayers,
        capLayers,
        netH,
        displayType
      );

      for (const draft of boxNoDrafts) {
        const heightFillRatio = draft.usedHeight / netH;
        if (heightFillRatio < 0.55 - EPS) {
          groupRemLayers.push(...draft.layers);
        } else {
          groupFullDrafts.push(draft);
        }
      }
    }

    const gapFilled = fillPartialLayersWithSmallRemainders(
      groupFullDrafts,
      groupRemLayers,
      settings
    );
    fullDrafts.push(...gapFilled.drafts);

    for (const l of gapFilled.remainingLayers) {
      if (l.boxStackable) sameTypeRemStackable.push(l);
      else sameTypeRemCaps.push(l);
    }

    // Consolidate partial remainders across different Box No.s within the same Box Type
    if (sameTypeRemStackable.length > 0 || sameTypeRemCaps.length > 0) {
      const typeDraftsForThisGroup = packLayersIntoDrafts(
        sameTypeRemStackable,
        sameTypeRemCaps,
        netH,
        displayType
      );
      for (const draft of typeDraftsForThisGroup) {
        const heightFillRatio = draft.usedHeight / netH;
        if (heightFillRatio < 0.55 - EPS) {
          remainderCandidates.push(draft);
        } else {
          fullDrafts.push(draft);
        }
      }
    }
  }

  // Within the SAME delivery point:
  // 1) Try placing single-layer remainders onto existing fullDrafts with flat full top & headroom
  const unmergedRemainders: PalletDraft[] = [];
  for (const cand of remainderCandidates) {
    if (cand.layers.length === 1) {
      const remL = cand.layers[0];
      let merged = false;
      for (let i = 0; i < fullDrafts.length; i++) {
        const fd = fullDrafts[i];
        if (fd.noPalletStack) continue;
        if (fd.usedHeight + remL.height > netH + EPS) continue;
        const topL = fd.layers[fd.layers.length - 1];
        if (!topL || topL.isPartial || !topL.boxStackable || topL.noPalletStack) {
          continue;
        }
        // A remainder that would leave a finished flat pallet uneven (e.g. one box in the
        // middle of a 3 + 3 + 3 pallet) becomes its own pallet instead of riding on top.
        if (spoilsFinishedPallet(fd.layers, [...fd.layers, remL], netH)) continue;
        if (isLayerSupportedBy(remL, topL)) {
          fullDrafts[i] = makeDraftFromLayers(
            [...fd.layers, remL],
            fd.primaryBoxType,
            fd.isFloorZone
          );
          merged = true;
          break;
        }
      }
      if (merged) continue;
    }
    unmergedRemainders.push(cand);
  }

  // 2) Unpack & 2D-repack remaining partial pallets side-by-side before forming new pallets
  if (unmergedRemainders.length >= 2) {
    const orderCounts = new Map<string, { order: ResolvedOrderItem; qty: number }>();
    for (const d of unmergedRemainders) {
      for (const l of d.layers) {
        for (const b of l.boxes) {
          const k = `${b.order.id}||${b.order.boxNo}||${b.order.movedFromBinTime ?? ''}`;
          const cur = orderCounts.get(k);
          if (cur) cur.qty++;
          else orderCounts.set(k, { order: b.order, qty: 1 });
        }
      }
    }
    const unpacked = Array.from(orderCounts.values()).map((v) => ({
      ...v.order,
      qtyBox: v.qty,
    }));
    const remStackableOrders = unpacked.filter((o) => o.boxStackable);
    const remCapOrders = unpacked.filter((o) => !o.boxStackable);

    const repack = (stackableGroups: ResolvedOrderItem[][], capGroups: ResolvedOrderItem[][]) => {
      const build = (groups: ResolvedOrderItem[][], boxStackable: boolean) => groups.flatMap((group) =>
        buildLayersForBucket(group, group[0]?.boxType ?? 'Mixed', boxStackable, settings));
      return packLayersIntoDrafts(build(stackableGroups, true), build(capGroups, false), netH);
    };
    let consolidated = repack([remStackableOrders], [remCapOrders]);
    if (blackBoxRank(unpacked) === 1) {
      // Layers mixing black and other boxes cannot be stacked on each other, separate ones can.
      const separate = repack(splitBlackOrders(remStackableOrders), splitBlackOrders(remCapOrders));
      if (separate.length < consolidated.length) consolidated = separate;
    }
    if (consolidated.length < unmergedRemainders.length) {
      unmergedRemainders.length = 0;
      unmergedRemainders.push(...consolidated);
    }
  }

  // 3) Last-resort fallback: place any remaining single-layer remainder onto a Tier-2 (noPalletStack)
  //    pallet in the SAME delivery point if its top layer is full, flat, boxStackable, and has headroom.
  const finalRemainders: PalletDraft[] = [];
  for (const cand of unmergedRemainders) {
    if (cand.layers.length === 1) {
      const remL = cand.layers[0];
      let mergedLastResort = false;
      for (let i = 0; i < fullDrafts.length; i++) {
        const fd = fullDrafts[i];
        if (!fd.noPalletStack) continue;
        if (fd.usedHeight + remL.height > netH + EPS) continue;
        const topL = fd.layers[fd.layers.length - 1];
        if (!topL || topL.isPartial || !topL.boxStackable) continue;
        if (isLayerSupportedBy(remL, topL)) {
          fullDrafts[i] = makeDraftFromLayers(
            [...fd.layers, remL],
            fd.primaryBoxType,
            fd.isFloorZone
          );
          mergedLastResort = true;
          break;
        }
      }
      if (mergedLastResort) continue;
    }
    // A different-height supporting surface is considered only after regular merges.
    const remainder = cand.layers.length === 1 ? cand.layers[0] : undefined;
    let placedUneven = false;
    if (remainder) {
      for (let index = 0; index < fullDrafts.length; index++) {
        const draft = fullDrafts[index];
        const top = draft.layers.at(-1);
        if (!top?.boxStackable || draft.usedHeight + remainder.height > netH + EPS) continue;
        if (top.boxes.every((box) => top.height - box.height <= EPS)) continue;
        const placement = placeLayerOnSupport(remainder, top, settings);
        if (!placement) continue;
        fullDrafts[index] = {
          ...draft,
          layers: [...draft.layers, { ...placement, unevenSupport: true }],
          usedHeight: round3(draft.usedHeight + placement.height),
          isMixedRemainder: draft.isMixedRemainder || placement.boxType !== draft.primaryBoxType,
          noPalletStack: true,
          hasMovedItems: draft.hasMovedItems || layerHasMoved(placement),
        };
        placedUneven = true;
        break;
      }
    }
    if (placedUneven) continue;
    finalRemainders.push(cand);
  }

  return mergeCompatibleDrafts([...fullDrafts, ...finalRemainders], settings, netH);
}

/**
 * Pack all valid orders of a single Bin Time round into PalletDrafts:
 * - For '4w': direct floor-load packing inside truck4W (no pallets).
 * - For '6w': strictly separate pallets by Delivery Point (e.g. 7D vs 7E);
 *   within the same Delivery Point, pack identical Box No. first, then allow
 *   remainder consolidation across Box Types (TP-Box + CB1 + Color Box).
 */
export function buildPalletDraftsForRound(
  validOrders: ResolvedOrderItem[],
  settings: PalletSettings = DEFAULT_TRUCK_SETTINGS
): PalletDraft[] {
  if (validOrders.length === 0) return [];
  const isFloorLoad = settings.vehicleType === '4w';
  const netH = getNetStackableHeight(getEffectivePackingSettings(settings));

  const dpGroups = new Map<string, ResolvedOrderItem[]>();
  for (const order of validOrders) {
    const dp = (order.deliveryPoint ?? '').trim().toUpperCase() || '7D';
    const list = dpGroups.get(dp);
    if (list) list.push(order);
    else dpGroups.set(dp, [order]);
  }

  const sortedDps = Array.from(dpGroups.keys()).sort();
  const result: PalletDraft[] = [];
  for (const dp of sortedDps) {
    const dpOrders = dpGroups.get(dp) ?? [];
    const rackOrders = dpOrders.filter(order => isRackType(order.boxType));
    const palletOrders = dpOrders.filter(order => !isRackType(order.boxType));
    if (netH > EPS) result.push(...(isFloorLoad
      ? build4WFloorDraftsForRound(palletOrders, settings)
      : build6WDraftsForDeliveryPoint(palletOrders, settings, netH)));
    result.push(...buildRackFloorDrafts(rackOrders, settings));
  }
  return result;
}

function rackFloorObstacles(settings: PalletSettings) {
  return settings.vehicleType === '4w' && settings.floorWheelArches !== false
    ? get4WWheelArchZones(settings.palletWidth, settings.palletLength)
    : [];
}

function buildRackFloorDrafts(orders: ResolvedOrderItem[], settings: PalletSettings): PalletDraft[] {
  const deck = getVehicleFloorSettings(settings);
  const obstacles = rackFloorObstacles(deck);
  const remaining = orders.map(order => ({
    order: { ...order, boxStackable: false, noPalletStack: true }, quantity: order.qtyBox,
  }));
  const drafts: PalletDraft[] = [];
  // Fill one truck floor greedily, optionally after a seed layout; quantities are not consumed.
  const fill = (seed: LayerBoxPlacement[]) => {
    const boxes = [...seed];
    const left = remaining.map((entry) => entry.quantity - seed.filter((box) => box.order === entry.order).length);
    remaining.forEach((entry, index) => {
      while (left[index] > 0) {
        const spot = findBestTightPlacement(boxes, entry.order, deck, true, obstacles);
        if (!spot) break;
        boxes.push({
          order: entry.order, x: spot.x, y: spot.y, width: spot.w, length: spot.l,
          height: entry.order.height, rotated: spot.rotated, labelEdge: spot.edge,
        });
        left[index]--;
      }
    });
    return boxes;
  };
  while (remaining.some(entry => entry.quantity > 0)) {
    // Same-size racks fill a truck best as a plain grid (2 × 5 in a 6W); try it beside the greedy fill.
    const first = remaining.find((entry) => entry.quantity > 0)!;
    const grids = obstacles.length ? [] : getValidOrientations(first.order, deck.palletWidth, deck.palletLength)
      .map((orient) => buildDenseFloorGrid(first.order, first.quantity, orient, deck))
      .filter((grid) => grid.length && grid.every((box) => chooseOutwardLabelEdge(box, grid, box.order.tagSide)));
    const boxes = [fill([]), ...grids.map((grid) => fill(grid))]
      .reduce((best, layout) => layout.length > best.length ? layout : best);
    for (const entry of remaining) entry.quantity -= boxes.filter((box) => box.order === entry.order).length;
    if (!boxes.length) break;
    for (const box of boxes) {
      box.labelEdge = chooseOutwardLabelEdge(box, boxes, box.order.tagSide) ?? box.labelEdge;
    }
    const layer = finalizeLayer('Rack', false, boxes, deck.palletWidth * deck.palletLength);
    drafts.push(makeDraftFromLayers([layer], 'Rack', true));
  }
  return drafts;
}

/**
 * Materialize a BuiltLayer's boxes into PlacedBox instances at a given pallet/layer Z coordinate,
 * propagating supplier, rimColor, and baseColor cleanly.
 */
export function materializeLayerBoxes(
  layer: BuiltLayer,
  binTime: string,
  palletNumber: number,
  layerIndex: number,
  zStart: number
): PlacedBox[] {
  const layerZ = round3(zStart);
  const safeBin = binTime.replace(/[^a-zA-Z0-9]/g, '');
  return layer.boxes.map((b, boxIdx) => ({
    id: `bt${safeBin}-p${palletNumber}-l${layerIndex}-b${boxIdx}-${b.order.id}`,
    orderId: b.order.id,
    fgCode: b.order.fgCode,
    partName: b.order.partName,
    supplier: b.order.supplier,
    deliveryPoint: b.order.deliveryPoint,
    boxNo: b.order.boxNo,
    boxType: b.order.boxType,
    color: b.order.color,
    ...(b.order.rimColor ? { rimColor: b.order.rimColor } : {}),
    ...(b.order.baseColor ? { baseColor: b.order.baseColor } : {}),
    noPalletStack: b.order.noPalletStack,
    boxStackable: b.order.boxStackable,
    x: roundCoord(b.x),
    y: roundCoord(b.y),
    z: b.z === undefined ? layerZ : round3(b.z),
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
