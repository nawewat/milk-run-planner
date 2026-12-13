import { collection, doc, getDocs, serverTimestamp, writeBatch, type Firestore } from 'firebase/firestore';
import type { KvStore } from '../data/kvStore';
import { joinDatasets, partDocId, splitIntoParts } from '../../shared/datasetFormat';

export type SyncState = 'saved' | 'saving' | 'error';

export interface CloudKvStore extends KvStore {
  /** Datasets this user has in the cloud. */
  keys(): string[];
  /** Write every pending change now. */
  flush(): Promise<void>;
  hasPending(): boolean;
  getState(): SyncState;
  subscribe(listener: (state: SyncState) => void): () => void;
}

const SAVE_DELAY_MS = 1200;
const RETRY_DELAY_MS = 5000;
const PARTS_PER_BATCH = 8;

/** Loads all of one user's datasets from users/{uid}/data and keeps writing changes back. */
export async function createCloudKvStore(db: Firestore, uid: string): Promise<CloudKvStore> {
  const dataCol = collection(db, 'users', uid, 'data');
  const snap = await getDocs(dataCol);
  const docs = new Map<string, { json?: unknown; parts?: unknown }>();
  const partCounts = new Map<string, number>();
  snap.forEach((d) => {
    const data = d.data();
    docs.set(d.id, data);
    if (typeof data.parts === 'number') partCounts.set(d.id, data.parts);
  });
  const values = joinDatasets(docs);

  const dirty = new Set<string>();
  const listeners = new Set<(state: SyncState) => void>();
  let state: SyncState = 'saved';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;

  const setState = (next: SyncState) => {
    if (next === state) return;
    state = next;
    listeners.forEach((l) => l(state));
  };

  async function writeKey(key: string, value: string | null) {
    const oldParts = partCounts.get(key) ?? 0;
    const headRef = doc(dataCol, key);
    if (value === null) {
      const batch = writeBatch(db);
      batch.delete(headRef);
      for (let i = 0; i < oldParts; i++) batch.delete(doc(dataCol, partDocId(key, i)));
      await batch.commit();
      partCounts.delete(key);
      return;
    }
    const parts = splitIntoParts(value);
    if (parts.length === 1) {
      const batch = writeBatch(db);
      batch.set(headRef, { json: value, parts: 0, updatedAt: serverTimestamp() });
      for (let i = 0; i < oldParts; i++) batch.delete(doc(dataCol, partDocId(key, i)));
      await batch.commit();
      partCounts.set(key, 0);
      return;
    }
    // Parts first, then the head that says how many parts to read, so a reader never sees a half-written set.
    for (let start = 0; start < parts.length; start += PARTS_PER_BATCH) {
      const batch = writeBatch(db);
      parts.slice(start, start + PARTS_PER_BATCH).forEach((json, offset) =>
        batch.set(doc(dataCol, partDocId(key, start + offset)), { json }));
      await batch.commit();
    }
    const batch = writeBatch(db);
    batch.set(headRef, { parts: parts.length, updatedAt: serverTimestamp() });
    for (let i = parts.length; i < oldParts; i++) batch.delete(doc(dataCol, partDocId(key, i)));
    await batch.commit();
    partCounts.set(key, parts.length);
  }

  async function runWrites() {
    while (dirty.size) {
      const keys = [...dirty];
      dirty.clear();
      for (const key of keys) {
        try {
          await writeKey(key, values.get(key) ?? null);
        } catch (error) {
          keys.slice(keys.indexOf(key)).forEach((k) => dirty.add(k));
          setState('error');
          console.error('Cloud save failed', error);
          schedule(RETRY_DELAY_MS);
          return;
        }
      }
    }
    setState('saved');
  }

  function start(): Promise<void> {
    if (!running) running = runWrites().finally(() => { running = null; });
    return running;
  }

  function schedule(delay = SAVE_DELAY_MS) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; void start(); }, delay);
  }

  function markDirty(key: string) {
    dirty.add(key);
    setState('saving');
    schedule();
  }

  return {
    kind: 'cloud',
    get: (key) => values.get(key) ?? null,
    set(key, value) {
      if (values.get(key) === value) return;
      values.set(key, value);
      markDirty(key);
    },
    remove(key) {
      if (!values.has(key)) return;
      values.delete(key);
      markDirty(key);
    },
    keys: () => [...values.keys()],
    async flush() {
      if (timer) { clearTimeout(timer); timer = undefined; }
      if (running) await running;
      await start();
    },
    getState: () => state,
    hasPending: () => dirty.size > 0 || running !== null || timer !== undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
