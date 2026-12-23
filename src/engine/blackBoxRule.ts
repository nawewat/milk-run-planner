import { isTpBoxType } from '../types/fgMaster';

/**
 * Black boxes (TP-Box) go at the bottom: within one delivery point, no other box may be
 * underneath a black box, neither inside a pallet nor between pallets of one bay.
 */
interface TypedBox {
  boxType?: string;
  order?: { boxType: string };
}

interface StackedLoad {
  deliveryPoint: string;
  layers: readonly { boxes: readonly TypedBox[] }[];
}

const isBlack = (box: TypedBox) => isTpBoxType(box.order?.boxType ?? box.boxType ?? '');
const boxesOf = (load: StackedLoad) => load.layers.flatMap((layer) => layer.boxes);
const dockOf = (load: StackedLoad) => load.deliveryPoint.trim().toUpperCase();

/** 0 = only black boxes, 1 = black and other boxes, 2 = no black box. Lower ranks go lower. */
export function blackBoxRank(boxes: readonly TypedBox[]): 0 | 1 | 2 {
  if (!boxes.some(isBlack)) return 2;
  return boxes.every(isBlack) ? 0 : 1;
}

/** True when `upper` would put a black box above another kind of box. */
export function putsBlackOnOther(upper: readonly TypedBox[], lower: readonly TypedBox[]): boolean {
  return upper.some(isBlack) && lower.some((box) => !isBlack(box));
}

export function loadRank(load: StackedLoad): 0 | 1 | 2 {
  return blackBoxRank(boxesOf(load));
}

/** Pallets of one bay, bottom to top. Pallets of different delivery points do not affect each other. */
export function keepsBlackAtBottom(stack: readonly StackedLoad[]): boolean {
  return stack.every((upper, i) => stack.slice(0, i).every((lower) =>
    dockOf(upper) !== dockOf(lower) || !putsBlackOnOther(boxesOf(upper), boxesOf(lower))));
}
