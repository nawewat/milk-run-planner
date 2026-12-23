import type { BoxMasterRecord } from '../../types/boxMaster';
import type { FgMasterRecord } from '../../types/fgMaster';
import type { OrderRow } from '../../types/milkrun';

/** Small deterministic random generator, so a failing seed can be replayed. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export function randomScenario(seed: number) {
  const rnd = random(seed);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(rnd() * items.length)];
  const step = (min: number, max: number) => Math.round((min + rnd() * (max - min)) * 20) / 20;
  const boxes: BoxMasterRecord[] = Array.from({ length: 3 + Math.floor(rnd() * 8) }, (_, i) => ({
    id: `b${i}`, boxNo: `BX-${i}`, boxName: `Box ${i}`, boxType: pick(['TP-Box', 'CB', 'FB']),
    width: step(0.25, 0.6), length: step(0.2, 0.6), height: step(0.12, 0.45),
    color: '#2563eb', noPalletStack: rnd() < 0.15, boxStackable: rnd() > 0.1,
  }));
  const fgs: FgMasterRecord[] = Array.from({ length: 25 }, (_, i) => ({
    id: `f${i}`, fgCode: `FG-${i}`, partName: `Part ${i}`, supplier: pick(['SUP-A', 'SUP-B', 'SUP-C']),
    boxNo: boxes[i % boxes.length].boxNo,
  }));
  const orders: OrderRow[] = Array.from({ length: 5 + Math.floor(rnd() * 30) }, (_, i) => ({
    id: `o${i}`, date: pick(['2026-12-13', '2026-12-14']), fgCode: pick(fgs).fgCode, partName: '',
    qtyBox: 1 + Math.floor(rnd() * 60), binTime: pick(['08:00', '10:00', '13:00']), deliveryPoint: pick(['7D', '7E']),
  }));
  return { boxes, fgs, orders };
}

