import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';

export type UserStatus = 'pending' | 'approved' | 'rejected';
export type UserRole = 'user' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  username: string;
  photo?: string;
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
    username: typeof data.username === 'string' ? data.username : '',
    photo: typeof data.photo === 'string' && data.photo.startsWith('data:image/') ? data.photo : undefined,
    status: data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending',
    role: data.role === 'admin' ? 'admin' : 'user',
    createdAt: toDate(data.createdAt),
    approvedAt: toDate(data.approvedAt),
  };
}

/** Usernames: 3–30 characters of a–z, 0–9, dot, dash or underscore. Stored in lower case. */
export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

/** The email behind a username, so people can sign in with their username. */
export async function emailForUsername(db: Firestore, username: string): Promise<string | null> {
  const name = normalizeUsername(username);
  if (!USERNAME_PATTERN.test(name)) return null;
  const snap = await getDoc(doc(db, 'usernames', name));
  const email = snap.exists() ? snap.data().email : null;
  return typeof email === 'string' ? email : null;
}

export async function isUsernameTaken(db: Firestore, username: string): Promise<boolean> {
  return (await getDoc(doc(db, 'usernames', normalizeUsername(username)))).exists();
}

/**
 * Create the waiting-for-approval profile of a new account together with its username,
 * in one batch (the security rules allow nothing else).
 */
export async function createProfile(db: Firestore, uid: string, email: string, username: string): Promise<void> {
  const name = normalizeUsername(username);
  const batch = writeBatch(db);
  batch.set(doc(db, 'usernames', name), { uid, email });
  batch.set(doc(db, 'users', uid), {
    email,
    username: name,
    status: 'pending',
    role: 'user',
    createdAt: serverTimestamp(),
  });
  await batch.commit();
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

/** A person's own profile picture (a small JPEG data URL), or null to remove it. */
export function setProfilePhoto(db: Firestore, uid: string, photo: string | null) {
  return updateDoc(doc(db, 'users', uid), { photo: photo ?? deleteField() });
}
