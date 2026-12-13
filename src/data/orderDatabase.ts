import type { OrderRow } from '../types/milkrun';
import { DEFAULT_SAMPLE_ORDERS, ORDER_STORAGE_KEY } from './sampleData';
import { parseOrderRows } from '../utils/orderValidation';

export { parseOrderRows };
import { CLOUD_ORDERS_KEY, CLOUD_ORDERS_PREVIOUS_KEY, kv } from './kvStore';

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

function readCloud(key: string): Snapshot | null {
  const raw = kv().get(key);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return { revision: Number(parsed?.revision) || 0, rows: parseOrderRows(parsed?.rows) };
}

export async function openOrders(): Promise<Snapshot> {
  if (kv().kind === 'cloud') return readCloud(CLOUD_ORDERS_KEY) ?? { revision: 0, rows: [] };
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
  if (kv().kind === 'cloud') {
    return new Promise((resolve) => {
      const current = readCloud(CLOUD_ORDERS_KEY);
      if ((current?.revision ?? 0) !== previous.revision) throw Error('ข้อมูลเปลี่ยนจากอีกแท็บ กรุณาเปิดหน้าใหม่ก่อนบันทึก');
      const next = { revision: previous.revision + 1, rows: parseOrderRows(rows) };
      kv().set(CLOUD_ORDERS_PREVIOUS_KEY, JSON.stringify(previous));
      kv().set(CLOUD_ORDERS_KEY, JSON.stringify(next));
      resolve(next);
    });
  }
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
  if (kv().kind === 'cloud') {
    return new Promise((resolve) => {
      const prev = readCloud(CLOUD_ORDERS_PREVIOUS_KEY);
      if (!prev) throw Error('ไม่มีสำเนาก่อนหน้าที่กู้คืนได้');
      resolve(prev.rows);
    });
  }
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
