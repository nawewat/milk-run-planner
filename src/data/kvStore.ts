import { DATASET_KEYS } from '../../shared/datasetFormat';

/**
 * Where the app keeps its datasets (FG master, box master, settings, pallet patterns, orders).
 * By default this is the browser's localStorage. When a user signs in to the cloud, the cloud
 * module swaps in a store that is backed by that user's Firestore data.
 */
export interface KvStore {
  readonly kind: 'local' | 'cloud';
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const localKvStore: KvStore = {
  kind: 'local',
  get(key) {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  },
  set(key, value) {
    if (typeof window === 'undefined' || !window.localStorage) throw Error('no storage');
    window.localStorage.setItem(key, value);
  },
  remove(key) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  },
};

let current: KvStore = localKvStore;

export function kv(): KvStore {
  return current;
}

export function setKvStore(store: KvStore): void {
  current = store;
}

export const CLOUD_ORDERS_KEY = DATASET_KEYS.orders;
export const CLOUD_ORDERS_PREVIOUS_KEY = DATASET_KEYS.ordersPrevious;
