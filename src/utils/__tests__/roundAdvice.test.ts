import { describe, expect, it } from 'vitest';
import { applyRoundMoves } from '../roundAdvice';
import type { OrderRow } from '../../types/milkrun';

const order = (id: string, fgCode: string, qtyBox: number, binTime: string, extra: Partial<OrderRow> = {}): OrderRow =>
  ({ id, fgCode, partName: fgCode, qtyBox, binTime, date: '2026-12-13', deliveryPoint: '7D', ...extra });
const boxNoOf = (o: OrderRow) => o.boxNoOverride ?? 'BOX-' + o.fgCode;
let n = 0;
const newId = () => 'new' + ++n;
const move = (fgCode: string, qtyBox: number, fromBinTime: string, toBinTime: string) =>
  ({ date: '2026-12-13', fgCode, partName: fgCode, boxNo: 'BOX-' + fgCode, qtyBox, fromBinTime, toBinTime });

describe('applyRoundMoves', () => {
  it('splits an order when only part of it moves', () => {
    const rows = applyRoundMoves([order('a', 'FG1', 10, '08:00')], [move('FG1', 4, '08:00', '10:00')], boxNoOf, newId);
    expect(rows.map(r => [r.binTime, r.qtyBox])).toEqual([['08:00', 6], ['10:00', 4]]);
  });

  it('moves a whole order and joins the same FG in the target round', () => {
    const rows = applyRoundMoves(
      [order('a', 'FG1', 5, '08:00'), order('b', 'FG1', 3, '10:00')],
      [move('FG1', 5, '08:00', '10:00')], boxNoOf, newId);
    expect(rows).toEqual([order('b', 'FG1', 8, '10:00')]);
  });

  it('keeps other dates, other delivery points and overrides apart', () => {
    const rows = applyRoundMoves(
      [order('a', 'FG1', 5, '08:00'), order('b', 'FG1', 3, '10:00', { deliveryPoint: '7E' }), order('c', 'FG1', 2, '08:00', { date: '2026-12-14' })],
      [move('FG1', 2, '08:00', '10:00')], boxNoOf, newId);
    expect(rows.find(r => r.id === 'c')?.qtyBox).toBe(2);
    expect(rows.find(r => r.id === 'b')?.qtyBox).toBe(3);
    expect(rows.filter(r => r.binTime === '10:00' && r.deliveryPoint === '7D').map(r => r.qtyBox)).toEqual([2]);
  });

  it('takes boxes across several orders of the round', () => {
    const rows = applyRoundMoves(
      [order('a', 'FG1', 2, '10:00'), order('b', 'FG1', 3, '10:00')],
      [move('FG1', 4, '10:00', '08:00')], boxNoOf, newId);
    expect(rows.map(r => [r.binTime, r.qtyBox])).toEqual([['10:00', 1], ['08:00', 4]]);
  });
});
