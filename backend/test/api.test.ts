import { describe, expect, it } from 'vitest';
import { handleApi, type ApiDeps, type Profile } from '../src/api';

function fakeDeps(profiles: Record<string, Profile>) {
  const store = new Map<string, string>();
  const deps: ApiDeps = {
    async verifyToken(token) { return token.startsWith('tok-') ? { uid: token.slice(4) } : null; },
    async getProfile(uid) { return profiles[uid] ?? null; },
    async readDataset(uid, key) { return store.get(`${uid}/${key}`) ?? null; },
    async writeOrders(uid, expect, next, previous) {
      const cur = store.get(`${uid}/milkrun-orders-current`);
      if ((cur ? JSON.parse(cur).revision : 0) !== expect) return false;
      if (previous) store.set(`${uid}/milkrun-orders-previous`, previous);
      store.set(`${uid}/milkrun-orders-current`, next);
      return true;
    },
  };
  return { deps, store };
}

const row = { id: 'o1', fgCode: 'FG-1', partName: 'Part', qtyBox: 4, binTime: '08:00', deliveryPoint: '7D' };

describe('API', () => {
  const { deps, store } = fakeDeps({
    alice: { status: 'approved', role: 'user', email: 'a@x' },
    bob: { status: 'pending', role: 'user' },
  });

  it('health needs no sign-in', async () => {
    expect((await handleApi({ method: 'GET', path: '/health' }, deps)).status).toBe(200);
  });

  it('refuses missing tokens, bad tokens and accounts not yet approved', async () => {
    expect((await handleApi({ method: 'GET', path: '/v1/me' }, deps)).status).toBe(401);
    expect((await handleApi({ method: 'GET', path: '/v1/me', authorization: 'Bearer nope' }, deps)).status).toBe(401);
    expect((await handleApi({ method: 'GET', path: '/v1/me', authorization: 'Bearer tok-bob' }, deps)).status).toBe(403);
  });

  it('replaces orders, keeps the previous copy and detects conflicts', async () => {
    const auth = 'Bearer tok-alice';
    let res = await handleApi({ method: 'PUT', path: '/v1/orders', authorization: auth, body: { rows: [row] } }, deps);
    expect(res).toEqual({ status: 200, body: { revision: 1, count: 1 } });
    res = await handleApi({ method: 'PUT', path: '/v1/orders', authorization: auth, body: { rows: [{ ...row, qtyBox: 9 }], baseRevision: 1 } }, deps);
    expect(res.status).toBe(200);
    res = await handleApi({ method: 'PUT', path: '/v1/orders', authorization: auth, body: { rows: [], baseRevision: 1 } }, deps);
    expect(res.status).toBe(409);
    res = await handleApi({ method: 'GET', path: '/v1/datasets/orders', authorization: auth }, deps);
    expect(res.body).toMatchObject({ revision: 2, rows: [{ qtyBox: 9 }] });
    expect(JSON.parse(store.get('alice/milkrun-orders-previous')!).rows[0].qtyBox).toBe(4);
  });

  it('rejects invalid order rows', async () => {
    const res = await handleApi({ method: 'PUT', path: '/v1/orders', authorization: 'Bearer tok-alice', body: { rows: [{ ...row, qtyBox: 0 }] } }, deps);
    expect(res.status).toBe(400);
  });

  it('returns empty lists for datasets that were never saved', async () => {
    const res = await handleApi({ method: 'GET', path: '/v1/datasets/fgMaster', authorization: 'Bearer tok-alice' }, deps);
    expect(res).toEqual({ status: 200, body: { data: [] } });
    expect((await handleApi({ method: 'GET', path: '/v1/datasets/secret', authorization: 'Bearer tok-alice' }, deps)).status).toBe(404);
  });
});
