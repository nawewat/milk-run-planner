import type { OrderRow } from '../types/milkrun';

export const MIN_DIM_M = 0.05;
export const MAX_DIM_M = 2.5;

export function validOrderDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validBinTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validBoxQuantity(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1;
}

export function validateOrder(
  order: Omit<OrderRow, 'id'>,
  requireDate = false,
  lang: 'th' | 'en' = 'en',
): string[] {
  const text = (th: string, en: string) => lang === 'th' ? th : en;
  const issues: string[] = [];
  if (!order.fgCode.trim()) issues.push(text('รหัส FG · กรอกรหัสสินค้า', 'FG Code: enter a product code'));
  if (!validBoxQuantity(order.qtyBox)) issues.push(text('จำนวนกล่อง · กรอกจำนวนเต็มตั้งแต่ 1 ขึ้นไป', 'Qty_Box: enter a positive whole number'));
  if (!validBinTime(order.binTime)) issues.push(text('รอบเวลา · กรอกเวลาตั้งแต่ 00:00 ถึง 23:59', 'Bin Time: enter a time from 00:00 to 23:59'));
  if ((requireDate || order.date) && !validOrderDate(order.date ?? '')) {
    issues.push(text('วันที่จัดส่ง · เลือกวันที่ที่ถูกต้อง', 'Date: enter a calendar date as YYYY-MM-DD'));
  }
  if (!order.deliveryPoint?.trim()) issues.push(text('จุดส่ง · ระบุรหัสจุดส่ง', 'Delivery Point: enter a delivery point'));
  const dimensions = [
    ['Width_m', order.widthOverride],
    ['Length_m', order.lengthOverride],
    ['Height_m', order.heightOverride],
  ] as const;
  for (const [field, value] of dimensions) {
    if (value !== undefined && (!Number.isFinite(value) || value < MIN_DIM_M || value > MAX_DIM_M)) {
      issues.push(text(`${field} · กรอกขนาด ${MIN_DIM_M}–${MAX_DIM_M} เมตร`,
        `${field}: enter a dimension between ${MIN_DIM_M} and ${MAX_DIM_M} meters`));
    }
  }
  return issues;
}

/** Check rows read from storage, a backup file or the API. Throws on the first bad row. */
export function parseOrderRows(rows: unknown): OrderRow[] {
  if (!Array.isArray(rows)) throw Error('รูปแบบข้อมูลออเดอร์ไม่ถูกต้อง');
  const ids = new Set<string>();
  return rows.map((row, index) => {
    if (!row || typeof row.id !== 'string' || typeof row.fgCode !== 'string' || ids.has(row.id))
      throw Error('ตรวจออเดอร์แถว ' + (index + 1));
    for (const key of ['partName', 'date', 'binTime', 'deliveryPoint', 'boxNoOverride', 'boxTypeOverride']) {
      if (row[key] !== undefined && typeof row[key] !== 'string') throw Error('ตรวจ ' + key + ' แถว ' + (index + 1));
    }
    const normalized = { ...row, partName: typeof row.partName === 'string' ? row.partName : '' };
    if (validateOrder(normalized).length) throw Error('ตรวจออเดอร์แถว ' + (index + 1));
    ids.add(row.id);
    return normalized;
  });
}
