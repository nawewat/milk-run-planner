import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import App from '../App';
import { DATASET_KEYS } from '../../shared/datasetFormat';
import { localKvStore, setKvStore } from '../data/kvStore';
import { openOrders } from '../data/orderDatabase';
import type { Lang } from '../i18n/translations';
import type { OrderRow } from '../types/milkrun';
import { AdminUsersPage } from './AdminUsersPage';
import { cloudText, describeError } from './cloudText';
import { createCloudKvStore, type CloudKvStore, type SyncState } from './cloudStore';
import { ensureProfile, watchProfile, type UserProfile } from './profiles';

const LANG_KEY = 'milkrun-lang-v1';
const LOCAL_KEYS = [DATASET_KEYS.fgMaster, DATASET_KEYS.boxMaster, DATASET_KEYS.settings, DATASET_KEYS.palletPatterns];

function readLang(): Lang {
  try { return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'th'; } catch { return 'th'; }
}

/** Sign-up writes the profile with the person's name; the auth listener waits for it instead of racing it. */
let signUpTask: Promise<unknown> | null = null;

type Ready = { store: CloudKvStore; initial: { revision: number; rows: OrderRow[] } };
type LocalData = { values: Map<string, string>; orders: OrderRow[] };

/** Data this browser saved before cloud accounts existed. */
async function readLocalData(): Promise<LocalData | null> {
  const values = new Map<string, string>();
  for (const key of LOCAL_KEYS) {
    try {
      const raw = localKvStore.get(key);
      if (raw && raw !== '[]') values.set(key, raw);
    } catch { /* ignore */ }
  }
  let orders: OrderRow[] = [];
  try { orders = (await openOrders()).rows; } catch { /* no local orders */ }
  return values.size || orders.length ? { values, orders } : null;
}

export function CloudRoot({ config }: { config: FirebaseOptions }) {
  const { auth, db } = useMemo(() => {
    const app = initializeApp(config);
    const auth = getAuth(app);
    const db = getFirestore(app);
    // For local testing only: VITE_FIREBASE_EMULATOR_HOST=127.0.0.1 uses the Firebase emulators.
    const emulatorHost = import.meta.env.VITE_FIREBASE_EMULATOR_HOST;
    if (emulatorHost) {
      connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
      connectFirestoreEmulator(db, emulatorHost, 8080);
    }
    return { auth, db };
  }, [config]);
  const [lang, setLang] = useState<Lang>(readLang);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [ready, setReady] = useState<Ready | null>(null);
  const [localOffer, setLocalOffer] = useState<{ store: CloudKvStore; local: LocalData } | null>(null);
  const [error, setError] = useState<string>('');
  const [attempt, setAttempt] = useState(0);
  const t = cloudText(lang);

  const changeLang = (next: Lang) => {
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* ignore */ }
  };

  useEffect(() => {
    try { document.documentElement.classList.toggle('dark', localStorage.getItem('milkrun-darkmode-v1') === 'true'); } catch { /* ignore */ }
    return onAuthStateChanged(auth, setUser);
  }, [auth]);

  // Watch the signed-in person's profile so approval opens the app without a reload.
  useEffect(() => {
    setProfile(undefined);
    if (!user) return;
    let cancelled = false;
    let unsubscribe = () => {};
    Promise.resolve(signUpTask).catch(() => {})
      .then(() => ensureProfile(db, user.uid, user.email ?? '', user.displayName ?? ''))
      .then(() => {
        if (cancelled) return;
        unsubscribe = watchProfile(db, user.uid, setProfile, (e) => setError(describeError(e, readLang())));
      })
      .catch((e) => !cancelled && setError(describeError(e, readLang())));
    return () => { cancelled = true; unsubscribe(); };
  }, [db, user, attempt]);

  const approved = profile?.status === 'approved';

  // Load the person's data once they are approved.
  useEffect(() => {
    if (!user || !approved || ready || localOffer) return;
    let cancelled = false;
    (async () => {
      const store = await createCloudKvStore(db, user.uid);
      if (cancelled) return;
      if (store.keys().length === 0) {
        const local = await readLocalData();
        if (cancelled) return;
        if (local) { setLocalOffer({ store, local }); return; }
      }
      setKvStore(store);
      setReady({ store, initial: await openOrders() });
    })().catch((e) => !cancelled && setError(describeError(e, readLang())));
    return () => { cancelled = true; };
  }, [db, user, approved, ready, localOffer, attempt]);

  const finishImport = async (upload: boolean) => {
    if (!localOffer) return;
    const { store, local } = localOffer;
    if (upload) {
      local.values.forEach((value, key) => store.set(key, value));
      if (local.orders.length) store.set(DATASET_KEYS.orders, JSON.stringify({ revision: 1, rows: local.orders }));
    }
    setKvStore(store);
    setLocalOffer(null);
    setReady({ store, initial: await openOrders() });
  };

  // Warn before closing the tab while changes are still on their way to the cloud.
  useEffect(() => {
    if (!ready) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!ready.store.hasPending()) return;
      event.preventDefault();
      event.returnValue = t('leaveWarning');
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [ready, t]);

  const handleSignOut = useCallback(async () => {
    try { await Promise.race([ready?.store.flush(), new Promise((r) => setTimeout(r, 8000))]); } catch { /* ignore */ }
    await signOut(auth);
    window.location.reload();
  }, [auth, ready]);

  if (error) {
    return (
      <Shell lang={lang} onLang={changeLang}>
        <h1 className="text-lg font-bold">{t('errorTitle')}</h1>
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={() => { setError(''); setAttempt((n) => n + 1); }}>{t('retry')}</button>
          {user && <button className="btn-flat" onClick={handleSignOut}>{t('signOut')}</button>}
        </div>
      </Shell>
    );
  }

  if (user === undefined || (user && profile === undefined)) {
    return <Shell lang={lang} onLang={changeLang}><p className="text-sm text-slate-500">{t('loading')}</p></Shell>;
  }

  if (!user) return <AuthScreen lang={lang} onLang={changeLang} auth={auth} db={db} />;

  if (!profile || profile.status === 'pending' || profile.status === 'rejected') {
    const rejected = profile?.status === 'rejected';
    return (
      <Shell lang={lang} onLang={changeLang}>
        <h1 className="text-lg font-bold">{rejected ? t('rejectedTitle') : t('pendingTitle')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{rejected ? t('rejectedBody') : t('pendingBody')}</p>
        <p className="text-xs text-slate-500">{user.email}</p>
        <button className="btn-flat self-start" onClick={handleSignOut}>{t('signOut')}</button>
      </Shell>
    );
  }

  if (localOffer) {
    return (
      <Shell lang={lang} onLang={changeLang}>
        <h1 className="text-lg font-bold">{t('importTitle')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{t('importBody')}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={() => void finishImport(true)}>{t('importYes')}</button>
          <button className="btn-flat" onClick={() => void finishImport(false)}>{t('importNo')}</button>
        </div>
      </Shell>
    );
  }

  if (!ready) {
    return <Shell lang={lang} onLang={changeLang}><p className="text-sm text-slate-500">{t('loadingData')}</p></Shell>;
  }

  return (
    <App
      key={user.uid}
      initial={ready.initial}
      account={{
        email: user.email ?? '',
        displayName: profile.displayName,
        isAdmin: profile.role === 'admin',
        onSignOut: () => void handleSignOut(),
        statusSlot: <SyncBadge store={ready.store} />,
        renderUsersPage: profile.role === 'admin'
          ? (pageLang) => <AdminUsersPage db={db} myUid={user.uid} lang={pageLang} />
          : undefined,
      }}
    />
  );
}

function SyncBadge({ store }: { store: CloudKvStore }) {
  const [state, setState] = useState<SyncState>(() => store.getState());
  useEffect(() => {
    setState(store.getState());
    return store.subscribe(setState);
  }, [store]);
  const t = cloudText(readLang());
  const style = state === 'error' ? 'bg-rose-500' : state === 'saving' ? 'bg-amber-400' : 'bg-emerald-500';
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400" role="status">
      <span className={`h-2 w-2 rounded-full ${style}`} />
      {state === 'error' ? t('saveError') : state === 'saving' ? t('saving') : t('saved')}
    </span>
  );
}

function Shell({ lang, onLang, children }: { lang: Lang; onLang: (lang: Lang) => void; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="panel-card flex w-full max-w-sm flex-col gap-4 p-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img src={import.meta.env.BASE_URL + 'milk-run-mark.svg'} width="32" height="32" alt="" />
            <span className="text-sm font-bold">Milk Run Planner</span>
          </div>
          <div className="inline-flex overflow-hidden rounded-md border border-slate-200 text-[11px] font-semibold dark:border-slate-700">
            {(['th', 'en'] as const).map((code) => (
              <button key={code} type="button" onClick={() => onLang(code)}
                className={`px-2 py-0.5 ${lang === code ? 'bg-teal-700 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

type Mode = 'signIn' | 'signUp' | 'forgot';

function AuthScreen({ lang, onLang, auth, db }: {
  lang: Lang; onLang: (lang: Lang) => void;
  auth: ReturnType<typeof getAuth>; db: ReturnType<typeof getFirestore>;
}) {
  const t = cloudText(lang);
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok?: boolean } | null>(null);

  const switchMode = (next: Mode) => { setMode(next); setMessage(null); };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    if (mode === 'signUp') {
      if (password.length < 8) return setMessage({ text: t('passwordShort') });
      if (password !== password2) return setMessage({ text: t('passwordMismatch') });
    }
    setBusy(true);
    try {
      if (mode === 'signIn') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === 'signUp') {
        signUpTask = (async () => {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
          await ensureProfile(db, cred.user.uid, cred.user.email ?? email.trim(), name);
        })();
        try { await signUpTask; } finally { signUpTask = null; }
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setMessage({ text: t('resetSent'), ok: true });
      }
    } catch (error) {
      setMessage({ text: describeError(error, lang) });
    } finally {
      setBusy(false);
    }
  };

  const field = 'input-compact w-full !py-2 !text-sm';
  return (
    <Shell lang={lang} onLang={onLang}>
      <h1 className="text-lg font-bold">{t(mode)}</h1>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        {mode === 'signUp' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('name')}
            <input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} />
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs font-medium">{t('email')}
          <input className={field} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {mode !== 'forgot' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('password')}
            <input className={field} type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'} minLength={mode === 'signUp' ? 8 : undefined} />
          </label>
        )}
        {mode === 'signUp' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('passwordAgain')}
            <input className={field} type="password" required value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
          </label>
        )}
        {mode === 'signUp' && <p className="text-xs text-slate-500 dark:text-slate-400">{t('signUpNote')}</p>}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-xs ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {message.text}
          </p>
        )}
        <button className="btn-primary !py-2 !text-sm" type="submit" disabled={busy}>
          {mode === 'forgot' ? t('sendReset') : t(mode)}
        </button>
      </form>
      <div className="flex flex-col items-start gap-1 text-xs">
        {mode === 'signIn' && <>
          <button type="button" className="text-teal-700 hover:underline dark:text-teal-300" onClick={() => switchMode('signUp')}>{t('noAccount')}</button>
          <button type="button" className="text-slate-500 hover:underline" onClick={() => switchMode('forgot')}>{t('forgot')}</button>
        </>}
        {mode !== 'signIn' && (
          <button type="button" className="text-teal-700 hover:underline dark:text-teal-300" onClick={() => switchMode('signIn')}>
            {mode === 'signUp' ? t('haveAccount') : t('backToSignIn')}
          </button>
        )}
      </div>
    </Shell>
  );
}
