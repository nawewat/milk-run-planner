import type { PalletStackBlockReason } from '../types/milkrun';

// One millimeter is the plan's vertical coordinate resolution.
export const STACK_PLANE_TOLERANCE = 0.001;
const AREA_TOLERANCE = 1e-6;

export function hasEnoughBoxSupport(supportedArea: number, footprint: number): boolean {
  return supportedArea >= footprint * 0.85 - AREA_TOLERANCE;
}

interface SurfaceBox {
  x: number;
  y: number;
  width: number;
  length: number;
  height: number;
  z?: number;
  noPalletStack?: boolean;
  /** false: nothing may rest on this box, a pallet included. */
  boxStackable?: boolean;
  order?: { noPalletStack: boolean; boxStackable?: boolean };
}

interface SurfaceLayer {
  height: number;
  zStart?: number;
  areaUtilizationPct: number;
  boxes: readonly SurfaceBox[];
  unevenSupport?: boolean;
}

const overlapArea = (a: SurfaceBox, b: SurfaceBox) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.length, b.y + b.length) - Math.max(a.y, b.y));

export function findPalletStackBlock(layers: readonly SurfaceLayer[]): PalletStackBlockReason | undefined {
  const loaded = layers.filter((layer) => layer.boxes.length);
  if (!loaded.length) return;
  let z = 0;
  const boxes = loaded.flatMap((layer) => {
    const start = layer.zStart ?? z;
    z = start + layer.height;
    return layer.boxes.map((box) => ({ ...box, top: (box.z ?? start) + box.height }));
  });
  const top = Math.max(...boxes.map((box) => box.top));
  const topPlane = boxes.filter((box) => top - box.top <= STACK_PLANE_TOLERANCE);
  // A box entirely covered by the top plane does not create an exposed lower surface.
  for (const below of boxes) {
    if (top - below.top <= STACK_PLANE_TOLERANCE) continue;
    const covered = topPlane.reduce((area, upper) => area + overlapArea(below, upper), 0);
    if (covered + AREA_TOLERANCE < below.width * below.length) return 'uneven-top';
  }
  if (loaded.some((layer) => layer.unevenSupport)) return 'uneven-support';
  if (boxes.some((box) => box.noPalletStack || box.order?.noPalletStack ||
    box.boxStackable === false || box.order?.boxStackable === false)) return 'box-rule';
  const last = loaded[loaded.length - 1];
  const previous = loaded.at(-2);
  if (last.areaUtilizationPct < (previous ? previous.areaUtilizationPct * 0.72 : 55) - AREA_TOLERANCE) {
    return 'limited-surface';
  }
}

export interface StackInputBox {
  x: number;
  y: number;
  width: number;
  length: number;
  height: number;
  /** Placement order: a box rests on boxes from lower layer indexes only. */
  layerIndex: number;
  boxStackable: boolean;
}

export interface ResolvedStackBox {
  /** Height of the box bottom above the pallet deck. */
  z: number;
  /** True when the box rests on the deck or on enough stackable box tops. */
  supported: boolean;
  /** Index of every box whose top touches this box's bottom. */
  restsOn: number[];
}

/**
 * Box-on-box stacking: each box drops onto the highest box top under its footprint
 * (from lower layer indexes), instead of onto one shared plane per layer. Layer 0 stands
 * on the pallet deck; a higher-layer box with nothing beneath it is unsupported. Boxes of different heights can share
 * a layer, and each box above them sits directly on the box it covers.
 */
export function resolveBoxStack(boxes: readonly StackInputBox[]): ResolvedStackBox[] {
  const result: ResolvedStackBox[] = boxes.map(() => ({ z: 0, supported: true, restsOn: [] }));
  const order = boxes.map((_, index) => index).sort((a, b) => boxes[a].layerIndex - boxes[b].layerIndex || a - b);
  for (const index of order) {
    const box = boxes[index];
    const beneath = order.filter((other) =>
      boxes[other].layerIndex < box.layerIndex && overlapArea(box, boxes[other]) > AREA_TOLERANCE);
    // Only the first layer stands on the deck; a box in a higher layer needs boxes beneath it.
    if (!beneath.length) {
      result[index].supported = box.layerIndex === 0;
      continue;
    }
    const z = Math.max(...beneath.map((other) => result[other].z + boxes[other].height));
    const restsOn = beneath.filter((other) =>
      Math.abs(result[other].z + boxes[other].height - z) <= STACK_PLANE_TOLERANCE);
    const supportedArea = restsOn.reduce((area, other) => area + overlapArea(box, boxes[other]), 0);
    result[index] = {
      z: Math.round(z * 1000) / 1000,
      restsOn,
      supported: restsOn.every((other) => boxes[other].boxStackable) &&
        hasEnoughBoxSupport(supportedArea, box.width * box.length),
    };
  }
  return result;
}
