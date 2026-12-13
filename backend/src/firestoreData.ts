import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { DATASET_KEYS, partDocId, splitIntoParts } from '../../shared/datasetFormat';

/** Read and write a user's datasets in the same layout the web app uses (shared/datasetFormat.ts). */

function dataCol(db: Firestore, uid: string) {
  return db.collection('users').doc(uid).collection('data');
}

export async function readDataset(db: Firestore, uid: string, key: string, tx?: Transaction): Promise<string | null> {
  const col = dataCol(db, uid);
  const head = tx ? await tx.get(col.doc(key)) : await col.doc(key).get();
  if (!head.exists) return null;
  const data = head.data() ?? {};
  const parts = typeof data.parts === 'number' ? data.parts : 0;
  if (parts <= 0) return typeof data.json === 'string' ? data.json : null;
  const refs = Array.from({ length: parts }, (_, i) => col.doc(partDocId(key, i)));
  const snaps = tx ? await tx.getAll(...refs) : await db.getAll(...refs);
  let text = '';
  for (const snap of snaps) {
    const json = snap.data()?.json;
    if (typeof json !== 'string') return null;
    text += json;
  }
  return text;
}

function writeDatasetInTx(tx: Transaction, db: Firestore, uid: string, key: string, text: string, oldParts: number) {
  const col = dataCol(db, uid);
  const parts = splitIntoParts(text);
  if (parts.length === 1) {
    tx.set(col.doc(key), { json: text, parts: 0, updatedAt: FieldValue.serverTimestamp() });
    for (let i = 0; i < oldParts; i++) tx.delete(col.doc(partDocId(key, i)));
    return;
  }
  parts.forEach((json, i) => tx.set(col.doc(partDocId(key, i)), { json }));
  tx.set(col.doc(key), { parts: parts.length, updatedAt: FieldValue.serverTimestamp() });
  for (let i = parts.length; i < oldParts; i++) tx.delete(col.doc(partDocId(key, i)));
}

async function partCount(tx: Transaction, db: Firestore, uid: string, key: string): Promise<number> {
  const head = await tx.get(dataCol(db, uid).doc(key));
  const parts = head.data()?.parts;
  return typeof parts === 'number' ? parts : 0;
}

/** Replace the orders in one transaction, keeping the earlier orders as the "previous" copy. */
export function writeOrders(db: Firestore, uid: string, expectRevision: number, nextText: string, previousText: string | null) {
  return db.runTransaction(async (tx) => {
    const currentText = await readDataset(db, uid, DATASET_KEYS.orders, tx);
    const revision = currentText ? Number(JSON.parse(currentText).revision) || 0 : 0;
    if (revision !== expectRevision) return false;
    const oldCurrentParts = await partCount(tx, db, uid, DATASET_KEYS.orders);
    const oldPreviousParts = await partCount(tx, db, uid, DATASET_KEYS.ordersPrevious);
    if (previousText) writeDatasetInTx(tx, db, uid, DATASET_KEYS.ordersPrevious, previousText, oldPreviousParts);
    writeDatasetInTx(tx, db, uid, DATASET_KEYS.orders, nextText, oldCurrentParts);
    return true;
  });
}
