import { DATASET_KEYS } from '../../shared/datasetFormat';
import { parseOrderRows } from '../../src/utils/orderValidation';

/**
 * The HTTP API of Milk Run Planner. Kept free of Firebase calls so it can be tested;
 * index.ts plugs in the real Firebase services.
 *
 *   GET  /health                      is the API up
 *   GET  /v1/me                       the signed-in person's profile
 *   GET  /v1/datasets/{name}          one dataset: orders | fgMaster | boxMaster | settings | palletPatterns
 *   PUT  /v1/orders                   replace the orders, e.g. pushed from ERP: { rows, baseRevision? }
 *
 * Every /v1 call needs "Authorization: Bearer <Firebase ID token>" of an approved account.
 */

export interface Profile { status: string; role: string; email?: string; displayName?: string }

export interface ApiDeps {
  verifyToken(token: string): Promise<{ uid: string } | null>;
  getProfile(uid: string): Promise<Profile | null>;
  readDataset(uid: string, key: string): Promise<string | null>;
  /** Replace the orders only if the stored revision still equals expectRevision. Returns false on conflict. */
  writeOrders(uid: string, expectRevision: number, nextText: string, previousText: string | null): Promise<boolean>;
}

export interface ApiRequest { method: string; path: string; authorization?: string; body?: unknown }
export interface ApiResponse { status: number; body: unknown }

const PUBLIC_NAMES = ['orders', 'fgMaster', 'boxMaster', 'settings', 'palletPatterns'] as const;
type PublicName = typeof PUBLIC_NAMES[number];

const json = (status: number, body: unknown): ApiResponse => ({ status, body });
const fail = (status: number, error: string, message: string) => json(status, { error, message });

function parseStored(text: string | null): unknown {
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export async function handleApi(req: ApiRequest, deps: ApiDeps): Promise<ApiResponse> {
  const path = req.path.replace(/\/+$/, '') || '/';
  if (req.method === 'GET' && (path === '/health' || path === '/')) return json(200, { ok: true, service: 'milk-run-planner' });
  if (!path.startsWith('/v1/')) return fail(404, 'not_found', 'Unknown path');

  const match = /^Bearer\s+(.+)$/i.exec(req.authorization ?? '');
  if (!match) return fail(401, 'unauthenticated', 'Send Authorization: Bearer <Firebase ID token>');
  const who = await deps.verifyToken(match[1].trim());
  if (!who) return fail(401, 'unauthenticated', 'The token is not valid or has expired');
  const profile = await deps.getProfile(who.uid);
  if (!profile || profile.status !== 'approved') return fail(403, 'not_approved', 'This account is not approved yet');

  if (req.method === 'GET' && path === '/v1/me') {
    return json(200, { uid: who.uid, email: profile.email ?? '', displayName: profile.displayName ?? '', role: profile.role, status: profile.status });
  }

  const datasetMatch = /^\/v1\/datasets\/([A-Za-z]+)$/.exec(path);
  if (req.method === 'GET' && datasetMatch) {
    const name = datasetMatch[1] as PublicName;
    if (!PUBLIC_NAMES.includes(name)) return fail(404, 'not_found', `Datasets: ${PUBLIC_NAMES.join(', ')}`);
    const stored = parseStored(await deps.readDataset(who.uid, DATASET_KEYS[name]));
    if (name === 'orders') {
      const snap = stored as { revision?: number; rows?: unknown } | null;
      return json(200, { revision: Number(snap?.revision) || 0, rows: Array.isArray(snap?.rows) ? snap.rows : [] });
    }
    return json(200, { data: stored ?? (name === 'settings' ? null : []) });
  }

  if (req.method === 'PUT' && path === '/v1/orders') {
    const body = req.body as { rows?: unknown; baseRevision?: unknown } | undefined;
    let rows;
    try {
      rows = parseOrderRows(body?.rows);
    } catch (error) {
      return fail(400, 'invalid_orders', error instanceof Error ? error.message : 'Invalid rows');
    }
    const currentText = await deps.readDataset(who.uid, DATASET_KEYS.orders);
    const current = parseStored(currentText) as { revision?: number } | null;
    const revision = Number(current?.revision) || 0;
    if (body?.baseRevision !== undefined && body.baseRevision !== revision) {
      return fail(409, 'conflict', `Orders changed: current revision is ${revision}`);
    }
    const next = { revision: revision + 1, rows };
    const ok = await deps.writeOrders(who.uid, revision, JSON.stringify(next), currentText);
    if (!ok) return fail(409, 'conflict', 'Orders changed while saving, try again');
    return json(200, { revision: next.revision, count: rows.length });
  }

  return fail(404, 'not_found', 'Unknown path or method');
}
