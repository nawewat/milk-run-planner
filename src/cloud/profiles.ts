import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';

export type UserStatus = 'pending' | 'approved' | 'rejected';
export type UserRole = 'user' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  status: UserStatus;
  role: UserRole;
  createdAt?: Date;
  approvedAt?: Date;
}

function toDate(value: unknown): Date | undefined {
  return value && typeof (value as Timestamp).toDate === 'function' ? (value as Timestamp).toDate() : undefined;
}

function toProfile(uid: string, data: Record<string, unknown>): UserProfile {
  return {
    uid,
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    status: data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending',
    role: data.role === 'admin' ? 'admin' : 'user',
    createdAt: toDate(data.createdAt),
    approvedAt: toDate(data.approvedAt),
  };
}

/** Create the waiting-for-approval profile of a new account (the security rules allow nothing else). */
export async function ensureProfile(db: Firestore, uid: string, email: string, displayName: string): Promise<void> {
  const ref = doc(db, 'users', uid);
  const existing = await getDoc(ref);
  if (existing.exists()) return;
  await setDoc(ref, {
    email,
    displayName: displayName.trim().slice(0, 80),
    status: 'pending',
    role: 'user',
    createdAt: serverTimestamp(),
  });
}

export function watchProfile(
  db: Firestore,
  uid: string,
  onChange: (profile: UserProfile | null) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onChange(snap.exists() ? toProfile(uid, snap.data()) : null),
    onError,
  );
}

export function watchAllProfiles(
  db: Firestore,
  onChange: (profiles: UserProfile[]) => void,
  onError: (error: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, 'users'),
    (snap) => onChange(snap.docs.map((d) => toProfile(d.id, d.data()))),
    onError,
  );
}

export function setProfileStatus(db: Firestore, uid: string, status: UserStatus, adminUid: string) {
  return updateDoc(doc(db, 'users', uid), status === 'approved'
    ? { status, approvedAt: serverTimestamp(), approvedBy: adminUid }
    : { status });
}

export function setProfileRole(db: Firestore, uid: string, role: UserRole) {
  return updateDoc(doc(db, 'users', uid), { role });
}
