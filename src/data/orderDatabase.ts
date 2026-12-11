import type { OrderRow } from '../types/milkrun';
import { DEFAULT_SAMPLE_ORDERS, ORDER_STORAGE_KEY } from './sampleData';
import { validateOrder } from '../utils/orderValidation';

interface Snapshot { revision: number; rows: OrderRow[] }
let db: IDBDatabase;

function readLegacy(): OrderRow[] {
  const raw = localStorage.getItem(ORDER_STORAGE_KEY);
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('รูปแบบข้อมูลออเดอร์ไม่ถูกต้อง');
  return parseOrderRows(rows.filter(row => !DEFAULT_SAMPLE_ORDERS.some(sample =>
    row && sample.id === row.id && Object.keys(sample).length === Object.keys(row).length &&
    Object.entries(row).every(([key, value]) => sample[key as keyof OrderRow] === value)
  )));
}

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

export async function openOrders(): Promise<Snapshot> {
  db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('milk-run-planner', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('orders');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
    open.onblocked = () => reject(Error('กรุณาปิดแท็บแอปอื่นแล้วเปิดใหม่'));
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readwrite');
    const store = tx.objectStore('orders');
    const read = store.get('current');
    let snapshot: Snapshot;
    read.onsuccess = () => {
      try {
        snapshot = read.result ?? { revision: 0, rows: readLegacy() };
        if (!read.result) store.add(snapshot, 'current');
      } catch (error) { reject(error); tx.abort(); }
    };
    tx.oncomplete = () => resolve(snapshot);
    tx.onabort = () => reject(tx.error);
  });
}

export function writeOrders(previous: Snapshot, rows: OrderRow[]): Promise<Snapshot> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('orders', 'readwrite');
    const store = tx.objectStore('orders');
    const read = store.get('current');
    const next = { revision: previous.revision + 1, rows: parseOrderRows(rows) };
    read.onsuccess = () => {
      if (read.result?.revision !== previous.revision) {
        reject(Error('ข้อมูลเปลี่ยนจากอีกแท็บ กรุณาเปิดหน้าใหม่ก่อนบันทึก'));
        tx.abort();
        return;
      }
      store.put(previous, 'previous');
      store.put(next, 'current');
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(tx.error ?? Error('บันทึกไม่สำเร็จ โปรดตรวจพื้นที่ว่าง'));
  });
}

export function previousOrders(): Promise<OrderRow[]> {
  return new Promise((resolve, reject) => {
    const read = db.transaction('orders').objectStore('orders').get('previous');
    read.onerror = () => reject(read.error);
    read.onsuccess = () => {
      try { resolve(parseOrderRows(read.result?.rows)); }
      catch { reject(Error('ไม่มีสำเนาก่อนหน้าที่กู้คืนได้')); }
    };
  });
}

export function downloadOrders(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
