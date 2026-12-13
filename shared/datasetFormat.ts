/**
 * Shared by the web app (frontend) and the API (backend): how a user's data is laid out in Firestore.
 *
 *   users/{uid}                    profile: email, displayName, status (pending|approved|rejected), role (user|admin)
 *   users/{uid}/data/{datasetKey}  one dataset as JSON text: { json, parts: 0 } or, when large, { parts: n }
 *   users/{uid}/data/{key}~{i}     part i of a large dataset: { json }
 */

export const DATASET_KEYS = {
  fgMaster: 'milkrun-fg-master-v2',
  boxMaster: 'milkrun-box-master-v2',
  settings: 'milkrun-settings-v2',
  palletPatterns: 'milkrun-pallet-patterns-v1',
  /** { revision, rows: OrderRow[] } */
  orders: 'milkrun-orders-current',
  /** The orders as they were before the last save, for "restore previous save". */
  ordersPrevious: 'milkrun-orders-previous',
} as const;

/**
 * A Firestore document holds at most 1 MiB, so a large dataset is split into parts.
 * Thai text takes 3 bytes per character in UTF-8, so a part keeps well under the limit.
 */
export const PART_CHARS = 250_000;

export function splitIntoParts(text: string, size = PART_CHARS): string[] {
  if (text.length <= size) return [text];
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    let end = Math.min(i + size, text.length);
    // Never cut a UTF-16 surrogate pair in half.
    const code = text.charCodeAt(end - 1);
    if (end < text.length && code >= 0xd800 && code <= 0xdbff) end -= 1;
    parts.push(text.slice(i, end));
    i = end - size;
  }
  return parts;
}

export function partDocId(key: string, index: number): string {
  return `${key}~${index}`;
}

export function isPartDocId(id: string): boolean {
  return id.includes('~');
}

export interface HeadDoc { json?: string; parts?: number }

/** Rebuild every dataset from the documents of a user's data collection. */
export function joinDatasets(docs: Map<string, { json?: unknown; parts?: unknown }>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, data] of docs) {
    if (isPartDocId(id)) continue;
    const parts = typeof data.parts === 'number' ? data.parts : 0;
    if (parts <= 0) {
      if (typeof data.json === 'string') out.set(id, data.json);
      continue;
    }
    let text = '';
    let complete = true;
    for (let i = 0; i < parts; i++) {
      const part = docs.get(partDocId(id, i))?.json;
      if (typeof part !== 'string') { complete = false; break; }
      text += part;
    }
    if (complete) out.set(id, text);
  }
  return out;
}
