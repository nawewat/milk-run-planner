import { DATASET_KEYS } from '../../shared/datasetFormat';
import type { OrderRow } from '../types/milkrun';
import { parseOrderRows } from '../utils/orderValidation';
import { kv } from './kvStore';

/**
 * One file holding everything a person has: orders, FG master, box master, settings and pallet patterns.
 * The free Firebase plan has no automatic backups, so people keep this file themselves.
 */
export const FULL_BACKUP_FORMAT = 'milk-run-backup-v1';
const ORDERS_ONLY_FORMAT = 'milk-run-orders-v1';

const PARTS = {
  fgMaster: DATASET_KEYS.fgMaster,
  boxMaster: DATASET_KEYS.boxMaster,
  settings: DATASET_KEYS.settings,
  palletPatterns: DATASET_KEYS.palletPatterns,
} as const;
type Part = keyof typeof PARTS;

export function buildFullBackup(orders: OrderRow[], now = new Date()): string {
  const backup: Record<string, unknown> = { format: FULL_BACKUP_FORMAT, createdAt: now.toISOString(), orders };
  for (const [part, key] of Object.entries(PARTS)) {
    const raw = kv().get(key);
    if (raw) {
      try { backup[part] = JSON.parse(raw); } catch { /* skip unreadable data */ }
    }
  }
  return JSON.stringify(backup, null, 1);
}

export interface ParsedBackup {
  orders: OrderRow[];
  /** Raw JSON text per dataset key, only for the parts the file contains. */
  datasets: Map<string, string>;
  counts: { orders: number; fgMaster?: number; boxMaster?: number; palletPatterns?: number; settings: boolean };
}

export function parseFullBackup(text: string): ParsedBackup {
  const data = JSON.parse(text);
  if (!data || (data.format !== FULL_BACKUP_FORMAT && data.format !== ORDERS_ONLY_FORMAT)) {
    throw Error('รูปแบบไฟล์สำรองไม่ถูกต้อง');
  }
  const orders = parseOrderRows(data.rows ?? data.orders ?? []);
  const datasets = new Map<string, string>();
  const counts: ParsedBackup['counts'] = { orders: orders.length, settings: false };
  if (data.format === FULL_BACKUP_FORMAT) {
    for (const part of Object.keys(PARTS) as Part[]) {
      const value = data[part];
      if (value === undefined) continue;
      if (part === 'settings') {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('ตรวจ settings ในไฟล์สำรอง');
        counts.settings = true;
      } else {
        if (!Array.isArray(value)) throw Error('ตรวจ ' + part + ' ในไฟล์สำรอง');
        counts[part] = value.length;
      }
      datasets.set(PARTS[part], JSON.stringify(value));
    }
  }
  return { orders, datasets, counts };
}
