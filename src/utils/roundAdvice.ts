import type { BinTimeRoundPlan, MilkRunPlanResult, OrderRow } from '../types/milkrun';

/** One transfer of boxes between two Bin Time rounds of the same day. */
export interface RoundMove {
  date?: string;
  fgCode: string;
  partName: string;
  boxNo: string;
  qtyBox: number;
  fromBinTime: string;
  toBinTime: string;
}

/** Boxes on the extra truck(s) of a round, listed so the planner knows what to cut first. */
export interface TrimCandidate {
  fgCode: string;
  partName: string;
  boxNo: string;
  qtyBox: number;
  /** On a mixed remainder pallet (the leftover boxes that did not fill a pallet). */
  remainder: boolean;
}

export interface RoundAdvice {
  key: string;
  date?: string;
  binTime: string;
  trucksUsed: number;
  /** Round is still over one truck after balancing: cut boxes or add a truck. */
  overflow: TrimCandidate[];
  /** Boxes the planner moves on to the next round because this truck is full. */
  spill: RoundMove[];
  /** Boxes the planner pulls back from the next round to fill this truck. */
  pull: RoundMove[];
  /** Pallet slots (6W) still free, when nothing more can be pulled in. */
  freeSlots: number;
  /** 4W load use in percent, when the truck is under-used. */
  utilizationPct: number;
  nextBinTime?: string;
}

const moveOf = (round: BinTimeRoundPlan) => (m: BinTimeRoundPlan['spilledToNext'][number]): RoundMove => ({
  date: round.date,
  fgCode: m.fgCode,
  partName: m.partName,
  boxNo: m.boxNo,
  qtyBox: m.qtyBox,
  fromBinTime: m.fromBinTime,
  toBinTime: m.toBinTime,
});

function trimCandidates(round: BinTimeRoundPlan): TrimCandidate[] {
  const extra = round.pallets
    .filter((pallet) => pallet.truckNumber > 1)
    .sort((a, b) => Number(b.isMixedRemainder) - Number(a.isMixedRemainder) || a.boxCount - b.boxCount);
  const byItem = new Map<string, TrimCandidate>();
  for (const pallet of extra) {
    for (const layer of pallet.layers) {
      for (const box of layer.boxes) {
        const key = `${box.fgCode}|${box.boxNo}`;
        const item = byItem.get(key);
        if (item) {
          item.qtyBox += 1;
          item.remainder ||= pallet.isMixedRemainder;
        } else {
          byItem.set(key, {
            fgCode: box.fgCode,
            partName: box.partName,
            boxNo: box.boxNo,
            qtyBox: 1,
            remainder: pallet.isMixedRemainder,
          });
        }
      }
    }
  }
  return [...byItem.values()].sort((a, b) => Number(b.remainder) - Number(a.remainder));
}

/** What to tell the planner about each round of the plan, in plan order. */
export function buildRoundAdvice(plan: MilkRunPlanResult): RoundAdvice[] {
  return plan.rounds.map((round, index) => {
    const next = plan.rounds[index + 1];
    const nextBinTime = next && next.date === round.date ? next.binTime : undefined;
    const is4w = round.vehicleType === '4w';
    const spill = round.spilledToNext.map(moveOf(round));
    const pull = round.pulledFromNext.map(moveOf(round));
    const overflow = round.trucksUsed > 1 && spill.length === 0 ? trimCandidates(round) : [];
    const freeSlots = !is4w && round.trucksUsed === 1
      ? Math.max(0, round.truckCapacityPallets - round.totalPallets)
      : 0;
    return {
      key: `${round.date ?? ''}|${round.binTime}`,
      date: round.date,
      binTime: round.binTime,
      trucksUsed: round.trucksUsed,
      overflow,
      spill,
      pull,
      freeSlots,
      utilizationPct: round.overallUtilizationPct,
      nextBinTime,
    };
  });
}

/** True when the round has something worth showing. */
export function hasAdvice(advice: RoundAdvice, is4w: boolean): boolean {
  return advice.overflow.length > 0 || advice.spill.length > 0 || advice.pull.length > 0 ||
    advice.freeSlots > 0 || (is4w && advice.trucksUsed === 1 && advice.utilizationPct < 92);
}

const sameExtras = (a: OrderRow, b: OrderRow) =>
  (a.deliveryPoint ?? '7D') === (b.deliveryPoint ?? '7D') &&
  a.boxNoOverride === b.boxNoOverride &&
  a.boxTypeOverride === b.boxTypeOverride &&
  a.widthOverride === b.widthOverride &&
  a.lengthOverride === b.lengthOverride &&
  a.heightOverride === b.heightOverride;

/**
 * Apply moves to the order list: take the boxes off the orders of the source round
 * (splitting an order when only part of it moves) and add them to the target round,
 * joining an order there for the same FG when one exists.
 * `boxNoOf` gives the box number an order resolves to (FG Master or override).
 */
export function applyRoundMoves(
  orders: OrderRow[],
  moves: RoundMove[],
  boxNoOf: (order: OrderRow) => string,
  newId: () => string,
): OrderRow[] {
  let rows = orders.map((order) => ({ ...order }));
  const fg = (code: string) => code.trim().toUpperCase();
  for (const move of moves) {
    let left = move.qtyBox;
    const taken: { source: OrderRow; qty: number }[] = [];
    for (const order of rows) {
      if (left <= 0) break;
      if ((order.date ?? '') !== (move.date ?? '') || order.binTime.trim() !== move.fromBinTime) continue;
      if (fg(order.fgCode) !== fg(move.fgCode) || boxNoOf(order) !== move.boxNo || order.qtyBox <= 0) continue;
      const qty = Math.min(left, order.qtyBox);
      order.qtyBox -= qty;
      left -= qty;
      taken.push({ source: { ...order }, qty });
    }
    rows = rows.filter((order) => order.qtyBox > 0);
    for (const { source, qty } of taken) {
      const target = rows.find((order) =>
        (order.date ?? '') === (move.date ?? '') && order.binTime.trim() === move.toBinTime &&
        fg(order.fgCode) === fg(source.fgCode) && sameExtras(order, source));
      if (target) target.qtyBox += qty;
      else rows.push({ ...source, id: newId(), qtyBox: qty, binTime: move.toBinTime });
    }
  }
  return rows;
}
