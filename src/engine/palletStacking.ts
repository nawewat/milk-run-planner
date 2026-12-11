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
  order?: { noPalletStack: boolean };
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
  if (boxes.some((box) => box.noPalletStack || box.order?.noPalletStack)) return 'box-rule';
  const last = loaded[loaded.length - 1];
  const previous = loaded.at(-2);
  if (last.areaUtilizationPct < (previous ? previous.areaUtilizationPct * 0.72 : 55) - AREA_TOLERANCE) {
    return 'limited-surface';
  }
}
