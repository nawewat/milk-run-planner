import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { handleApi, type Profile } from './api';
import { readDataset, writeOrders } from './firestoreData';

initializeApp();
const db = getFirestore();

/**
 * https://<region>-<project>.cloudfunctions.net/api/...
 * See backend/README.md for the endpoints.
 */
export const api = onRequest({ region: 'asia-southeast1', cors: true, maxInstances: 5 }, async (req, res) => {
  try {
    const result = await handleApi(
      { method: req.method, path: req.path, authorization: req.get('authorization'), body: req.body },
      {
        async verifyToken(token) {
          try { return { uid: (await getAuth().verifyIdToken(token, true)).uid }; } catch { return null; }
        },
        async getProfile(uid) {
          const snap = await db.collection('users').doc(uid).get();
          return snap.exists ? (snap.data() as Profile) : null;
        },
        readDataset: (uid, key) => readDataset(db, uid, key),
        writeOrders: (uid, expect, next, previous) => writeOrders(db, uid, expect, next, previous),
      },
    );
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'internal', message: 'Something went wrong' });
  }
});
