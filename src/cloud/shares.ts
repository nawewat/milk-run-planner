import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { DATASET_KEYS, partDocId } from '../../shared/datasetFormat';
import type { KvStore } from '../data/kvStore';

/**
 * An administrator can let a staff member see some of the administrator's own data, read-only:
 *   shares/{staffUid} = { fromUid, fromUsername, datasets: { <dataset key>: true } }
 */
export const SHAREABLE = [
  { key: DATASET_KEYS.boxMaster, th: 'ข้อมูลกล่อง', en: 'Box master' },
  { key: DATASET_KEYS.fgMaster, th: 'ข้อมูล FG', en: 'FG master' },
  { key: DATASET_KEYS.orders, th: 'ออเดอร์', en: 'Orders' },
  { key: DATASET_KEYS.palletPatterns, th: 'แพทเทิร์นพาเลท', en: 'Pallet patterns' },
  { key: DATASET_KEYS.settings, th: 'การตั้งค่ารถและพาเลท', en: 'Vehicle & pallet settings' },
] as const;

export interface Share {
  targetUid: string;
  fromUid: string;
  fromUsername: string;
  keys: string[];
}

function toShare(targetUid: string, data: Record<string, unknown>): Share | null {
  if (typeof data.fromUid !== 'string') return null;
  const datasets = (data.datasets ?? {}) as Record<string, unknown>;
  return {
    targetUid,
    fromUid: data.fromUid,
    fromUsername: typeof data.fromUsername === 'string' ? data.fromUsername : '',
    keys: SHAREABLE.map((s) => s.key).filter((k) => datasets[k] === true),
  };
}

export async function readShare(db: Firestore, uid: string): Promise<Share | null> {
  const snap = await getDoc(doc(db, 'shares', uid));
  return snap.exists() ? toShare(uid, snap.data()) : null;
}

export function watchShare(db: Firestore, uid: string, onChange: () => void): () => void {
  let first = true;
  return onSnapshot(doc(db, 'shares', uid), () => {
    if (first) { first = false; return; }
    onChange();
  }, () => {});
}

export function watchAllShares(db: Firestore, onChange: (shares: Map<string, Share>) => void, onError: (e: Error) => void) {
  return onSnapshot(collection(db, 'shares'), (snap) => {
    const map = new Map<string, Share>();
    snap.docs.forEach((d) => {
      const share = toShare(d.id, d.data());
      if (share) map.set(d.id, share);
    });
    onChange(map);
  }, onError);
}

export function saveShare(db: Firestore, targetUid: string, fromUid: string, fromUsername: string, keys: string[]) {
  if (!keys.length) return deleteDoc(doc(db, 'shares', targetUid));
  return setDoc(doc(db, 'shares', targetUid), {
    fromUid,
    fromUsername,
    datasets: Object.fromEntries(keys.map((k) => [k, true])),
    updatedAt: serverTimestamp(),
  });
}

/** Read one dataset of another person (allowed by the rules only when it is shared with you). */
export async function readSharedDataset(db: Firestore, ownerUid: string, key: string): Promise<string | null> {
  const col = collection(db, 'users', ownerUid, 'data');
  const head = await getDoc(doc(col, key));
  if (!head.exists()) return null;
  const data = head.data();
  const parts = typeof data.parts === 'number' ? data.parts : 0;
  if (parts <= 0) return typeof data.json === 'string' ? data.json : null;
  const texts = await Promise.all(Array.from({ length: parts }, async (_, i) => {
    const part = await getDoc(doc(col, partDocId(key, i)));
    const json = part.data()?.json;
    if (typeof json !== 'string') throw Error('incomplete shared dataset');
    return json;
  }));
  return texts.join('');
}

/** Fires when the owner changes one of the shared datasets (not for the first, current state). */
export function watchSharedDatasets(db: Firestore, ownerUid: string, keys: string[], onChange: () => void): () => void {
  const stops = keys.map((key) => {
    let first = true;
    return onSnapshot(doc(db, 'users', ownerUid, 'data', key), () => {
      if (first) { first = false; return; }
      onChange();
    }, () => {});
  });
  return () => stops.forEach((stop) => stop());
}

/**
 * The person's own store, with shared datasets laid over it. Shared datasets read the owner's data;
 * writes to them are dropped (the app blocks editing them; the person's own copy stays untouched).
 */
export function layerShared<T extends KvStore>(own: T, shared: Map<string, string | null>): T {
  return {
    ...own,
    get: (key: string) => (shared.has(key) ? shared.get(key) ?? null : own.get(key)),
    set: (key: string, value: string) => { if (!shared.has(key)) own.set(key, value); },
    remove: (key: string) => { if (!shared.has(key)) own.remove(key); },
  };
}
