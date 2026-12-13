import { afterEach, describe, expect, it } from 'vitest';
import { joinDatasets, partDocId, splitIntoParts } from '../../../shared/datasetFormat';
import { readFirebaseConfig } from '../config';
import { localKvStore, setKvStore, type KvStore } from '../../data/kvStore';
import { openOrders, previousOrders, writeOrders } from '../../data/orderDatabase';
import { loadBoxMasters, saveBoxMasters, DEFAULT_BOX_MASTERS } from '../../types/boxMaster';
import { loadFgMasters } from '../../types/fgMaster';
import { loadPalletPatterns } from '../../types/palletPattern';
import { loadSettings } from '../../data/sampleData';

function memoryStore(): KvStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    kind: 'cloud',
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => { data.set(k, v); },
    remove: (k) => { data.delete(k); },
  };
}

afterEach(() => setKvStore(localKvStore));

describe('dataset format', () => {
  it('splits large text into parts and joins them back, keeping Thai and emoji intact', () => {
    const text = 'ไทย😀abc'.repeat(5000);
    const parts = splitIntoParts(text, 997);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join('')).toBe(text);
    const docs = new Map<string, { json?: unknown; parts?: unknown }>();
    docs.set('orders', { parts: parts.length });
    parts.forEach((json, i) => docs.set(partDocId('orders', i), { json }));
    docs.set('small', { json: '[1]', parts: 0 });
    const joined = joinDatasets(docs);
    expect(joined.get('orders')).toBe(text);
    expect(joined.get('small')).toBe('[1]');
    expect([...joined.keys()].sort()).toEqual(['orders', 'small']);
  });

  it('skips a dataset whose parts are missing', () => {
    const docs = new Map([['orders', { parts: 2 }], [partDocId('orders', 0), { json: 'a' }]]);
    expect(joinDatasets(docs).has('orders')).toBe(false);
  });
});

describe('firebase config', () => {
  it('needs the four main values, otherwise the app stays in local mode', () => {
    expect(readFirebaseConfig({})).toBeNull();
    expect(readFirebaseConfig({ VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_AUTH_DOMAIN: 'd', VITE_FIREBASE_PROJECT_ID: 'p' })).toBeNull();
    expect(readFirebaseConfig({ VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_AUTH_DOMAIN: 'd', VITE_FIREBASE_PROJECT_ID: 'p', VITE_FIREBASE_APP_ID: 'a' }))
      .toMatchObject({ apiKey: 'k', authDomain: 'd', projectId: 'p', appId: 'a' });
  });
});

describe('per-user store', () => {
  it('a new user starts with no sample data', () => {
    setKvStore(memoryStore());
    expect(loadFgMasters()).toEqual([]);
    expect(loadBoxMasters()).toEqual([]);
    expect(loadPalletPatterns()).toEqual([]);
    expect(loadSettings().palletWidth).toBeGreaterThan(0);
  });

  it('reads and writes masters through the signed-in user store only', () => {
    const a = memoryStore();
    const b = memoryStore();
    setKvStore(a);
    saveBoxMasters([DEFAULT_BOX_MASTERS[0]]);
    expect(loadBoxMasters()).toHaveLength(1);
    setKvStore(b);
    expect(loadBoxMasters()).toEqual([]);
  });

  it('saves orders with a previous copy and rejects a stale revision', async () => {
    const store = memoryStore();
    setKvStore(store);
    const empty = await openOrders();
    expect(empty).toEqual({ revision: 0, rows: [] });
    const row = { id: 'o1', fgCode: 'FG-1', partName: 'Part', qtyBox: 3, binTime: '08:00', deliveryPoint: '7D' };
    const first = await writeOrders(empty, [row]);
    expect(first.revision).toBe(1);
    const second = await writeOrders(first, [{ ...row, qtyBox: 5 }]);
    expect((await openOrders()).rows[0].qtyBox).toBe(5);
    expect((await previousOrders())[0].qtyBox).toBe(3);
    await expect(writeOrders(first, [])).rejects.toThrow();
    expect(second.revision).toBe(2);
  });
});

describe('full backup', () => {
  it('round-trips every dataset and accepts the old orders-only file', async () => {
    const { buildFullBackup, parseFullBackup } = await import('../../data/fullBackup');
    const store = memoryStore();
    setKvStore(store);
    saveBoxMasters([DEFAULT_BOX_MASTERS[0]]);
    store.set('milkrun-settings-v2', JSON.stringify({ palletWidth: 1.2 }));
    const row = { id: 'o1', fgCode: 'FG-1', partName: 'Part', qtyBox: 3, binTime: '08:00', deliveryPoint: '7D' };
    const parsed = parseFullBackup(buildFullBackup([row]));
    expect(parsed.counts).toMatchObject({ orders: 1, boxMaster: 1, settings: true });
    expect(parsed.counts.fgMaster).toBeUndefined();
    expect(JSON.parse(parsed.datasets.get('milkrun-box-master-v2')!)[0].boxNo).toBe(DEFAULT_BOX_MASTERS[0].boxNo);
    const old = parseFullBackup(JSON.stringify({ format: 'milk-run-orders-v1', rows: [row] }));
    expect(old.orders).toHaveLength(1);
    expect(old.datasets.size).toBe(0);
    expect(() => parseFullBackup('{"format":"other"}')).toThrow();
    expect(() => parseFullBackup(JSON.stringify({ format: 'milk-run-backup-v1', orders: [], boxMaster: {} }))).toThrow();
  });
});
