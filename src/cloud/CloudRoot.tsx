import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  getAuth,
  onAuthStateChanged,
  reload,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import App from '../App';
import { DATASET_KEYS } from '../../shared/datasetFormat';
import { setKvStore } from '../data/kvStore';
import { ORDER_STORAGE_KEY } from '../data/sampleData';
import { openOrders } from '../data/orderDatabase';
import type { Lang } from '../i18n/translations';
import type { OrderRow } from '../types/milkrun';
import { AdminUsersPage } from './AdminUsersPage';
import { layerShared, readShare, readSharedDataset, watchShare, watchSharedDatasets, type Share } from './shares';
import { squareImageDataUrl } from '../utils/imageResize';
import { cloudText, describeError } from './cloudText';
import { createCloudKvStore, type CloudKvStore } from './cloudStore';
import {
  createProfile,
  emailForUsername,
  isUsernameTaken,
  normalizeUsername,
  setProfilePhoto,
  USERNAME_PATTERN,
  watchProfile,
  type UserProfile,
} from './profiles';

const LANG_KEY = 'milkrun-lang-v1';
const LOCAL_KEYS = [DATASET_KEYS.fgMaster, DATASET_KEYS.boxMaster, DATASET_KEYS.settings, DATASET_KEYS.palletPatterns];

function readLang(): Lang {
  try { return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'th'; } catch { return 'th'; }
}

/** Sign-up writes the profile with the person's name; the auth listener waits for it instead of racing it. */
let signUpTask: Promise<unknown> | null = null;

type Ready = { store: CloudKvStore; initial: { revision: number; rows: OrderRow[] }; share: Share | null };
/**
 * Cloud mode keeps everything in Firebase. Data an older version saved in this browser is removed,
 * so nothing stale or belonging to someone else stays on a shared computer. Language and dark mode stay.
 */
function clearBrowserData() {
  for (const key of [...LOCAL_KEYS, ORDER_STORAGE_KEY]) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
  try { indexedDB.deleteDatabase('milk-run-planner'); } catch { /* ignore */ }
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
  const [verified, setVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null | undefined>(undefined);
  const [ready, setReady] = useState<Ready | null>(null);
  const [error, setError] = useState<string>('');
  const [attempt, setAttempt] = useState(0);
  const t = cloudText(lang);

  const changeLang = (next: Lang) => {
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* ignore */ }
  };

  useEffect(() => {
    clearBrowserData();
    try { document.documentElement.classList.toggle('dark', localStorage.getItem('milkrun-darkmode-v1') === 'true'); } catch { /* ignore */ }
    return onAuthStateChanged(auth, (next) => { setUser(next); setVerified(Boolean(next?.emailVerified)); });
  }, [auth]);

  // Watch the signed-in person's profile so approval opens the app without a reload.
  useEffect(() => {
    setProfile(undefined);
    if (!user) return;
    let cancelled = false;
    let unsubscribe = () => {};
    Promise.resolve(signUpTask).catch(() => {})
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
    if (!user || !approved || ready) return;
    let cancelled = false;
    (async () => {
      const store = await createCloudKvStore(db, user.uid);
      // Data an administrator shares with this person is read from the administrator, read-only.
      const share = profile?.role === 'admin' ? null : await readShare(db, user.uid).catch(() => null);
      const shared = new Map<string, string | null>();
      for (const key of share?.keys ?? []) {
        try { shared.set(key, await readSharedDataset(db, share!.fromUid, key)); } catch { /* not readable: use own data */ }
      }
      if (cancelled) return;
      setKvStore(shared.size ? layerShared(store, shared) : store);
      setReady({ store, initial: await openOrders(), share: share && shared.size ? { ...share, keys: [...shared.keys()] } : null });
    })().catch((e) => !cancelled && setError(describeError(e, readLang())));
    return () => { cancelled = true; };
  }, [db, user, approved, ready, attempt]);

  // When the administrator changes what is shared, or the shared data itself, offer to load it.
  const [sharedChanged, setSharedChanged] = useState(false);
  useEffect(() => {
    if (!ready || !user || profile?.role === 'admin') return;
    const stopShare = watchShare(db, user.uid, () => setSharedChanged(true));
    const stopData = ready.share ? watchSharedDatasets(db, ready.share.fromUid, ready.share.keys, () => setSharedChanged(true)) : () => {};
    return () => { stopShare(); stopData(); };
  }, [db, ready, user, profile?.role]);

  const reloadWithLatest = useCallback(async () => {
    try { await Promise.race([ready?.store.flush(), new Promise((r) => setTimeout(r, 8000))]); } catch { /* ignore */ }
    window.location.reload();
  }, [ready]);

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

  if (!profile && !verified) {
    return <VerifyEmail lang={lang} onLang={changeLang} user={user} onVerified={() => setVerified(true)} onSignOut={handleSignOut} />;
  }

  if (!profile) {
    return <ChooseUsername lang={lang} onLang={changeLang} db={db} user={user} onSignOut={handleSignOut} />;
  }

  if (profile.status === 'pending' || profile.status === 'rejected') {
    const rejected = profile.status === 'rejected';
    return (
      <Shell lang={lang} onLang={changeLang}>
        <h1 className="text-lg font-bold">{rejected ? t('rejectedTitle') : t('pendingTitle')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{rejected ? t('rejectedBody') : t('pendingBody')}</p>
        <p className="text-xs text-slate-500">{user.email}</p>
        <button className="btn-flat self-start" onClick={handleSignOut}>{t('signOut')}</button>
      </Shell>
    );
  }

  if (!ready) {
    return <Shell lang={lang} onLang={changeLang}><p className="text-sm text-slate-500">{t('loadingData')}</p></Shell>;
  }

  return (
    <>
    {sharedChanged && (
      <div role="status" className="fixed inset-x-0 bottom-4 z-[60] mx-auto flex w-fit max-w-[calc(100vw-1rem)] flex-wrap items-center gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-xl">
        {t('sharedUpdated')}
        <button type="button" className="rounded-lg bg-teal-500 px-3 py-1 text-xs font-semibold text-slate-950" onClick={() => void reloadWithLatest()}>{t('reloadNow')}</button>
      </div>
    )}
    <App
      key={user.uid}
      initial={ready.initial}
      account={{
        email: user.email ?? '',
        username: profile.username,
        photo: profile.photo,
        onChangePhoto: async (file) => setProfilePhoto(db, user.uid, await squareImageDataUrl(file)),
        onRemovePhoto: () => setProfilePhoto(db, user.uid, null),
        shared: ready.share ? { from: ready.share.fromUsername, keys: ready.share.keys } : undefined,
        isAdmin: profile.role === 'admin',
        onSignOut: () => void handleSignOut(),
        renderUsersPage: profile.role === 'admin'
          ? (pageLang) => <AdminUsersPage db={db} myUid={user.uid} myUsername={profile.username} lang={pageLang} />
          : undefined,
      }}
    />
    </>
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

/** Check a new username; returns an error text or ''. */
async function checkNewUsername(db: ReturnType<typeof getFirestore>, username: string, t: ReturnType<typeof cloudText>) {
  if (!USERNAME_PATTERN.test(normalizeUsername(username))) return t('usernameInvalid');
  if (await isUsernameTaken(db, username)) return t('usernameTaken');
  return '';
}

const FIELD = 'input-compact w-full !py-2 !text-sm';

function UsernameField({ value, onChange, t, isNew }: {
  value: string; onChange: (v: string) => void; t: ReturnType<typeof cloudText>; isNew: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium">{t('username')}
      <input className={FIELD} required value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30} />
      {isNew && <span className="font-normal text-slate-500 dark:text-slate-400">{t('usernameHint')}</span>}
    </label>
  );
}

function verifyLink() {
  return { url: window.location.origin + window.location.pathname };
}

function VerifyEmail({ lang, onLang, user, onVerified, onSignOut }: {
  lang: Lang; onLang: (lang: Lang) => void; user: User; onVerified: () => void; onSignOut: () => void;
}) {
  const t = cloudText(lang);
  const [message, setMessage] = useState<{ text: string; ok?: boolean } | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const check = useCallback(async (manual: boolean) => {
    try {
      await reload(user);
      if (user.emailVerified) {
        await user.getIdToken(true); // the security rules read "email verified" from a fresh token
        onVerified();
      } else if (manual) {
        setMessage({ text: t('notVerifiedYet') });
      }
    } catch (error) {
      if (manual) setMessage({ text: describeError(error, lang) });
    }
  }, [user, onVerified, t, lang]);

  // Notice the click on the email link by itself, also when it was opened on another device.
  useEffect(() => {
    const timer = setInterval(() => void check(false), 4000);
    return () => clearInterval(timer);
  }, [check]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const resend = async () => {
    try {
      await sendEmailVerification(user, verifyLink());
      setCooldown(60);
      setMessage({ text: t('verifySent'), ok: true });
    } catch (error) {
      setMessage({ text: describeError(error, lang) });
    }
  };

  return (
    <Shell lang={lang} onLang={onLang}>
      <h1 className="text-lg font-bold">{t('verifyTitle')}</h1>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {t('verifyBody1')} <strong className="break-all">{user.email}</strong> {t('verifyBody2')}
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-500 dark:text-slate-400">
        <li>{t('verifyStep1')}</li>
        <li>{t('verifyStep2')}</li>
      </ol>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`text-xs ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
          {message.text}
        </p>
      )}
      <button className="btn-primary !py-2 !text-sm" onClick={() => void check(true)}>{t('verifiedContinue')}</button>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <button type="button" className="text-teal-700 hover:underline disabled:opacity-50 dark:text-teal-300" disabled={cooldown > 0} onClick={() => void resend()}>
          {cooldown > 0 ? `${t('resendVerify')} (${cooldown})` : t('resendVerify')}
        </button>
        <button type="button" className="text-slate-500 hover:underline" onClick={onSignOut}>{t('signOut')}</button>
      </div>
    </Shell>
  );
}

function ChooseUsername({ lang, onLang, db, user, onSignOut }: {
  lang: Lang; onLang: (lang: Lang) => void; db: ReturnType<typeof getFirestore>; user: User; onSignOut: () => void;
}) {
  const t = cloudText(lang);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const problem = await checkNewUsername(db, username, t);
      if (problem) { setMessage(problem); return; }
      await createProfile(db, user.uid, user.email ?? '', username);
    } catch (error) {
      setMessage(describeError(error, lang));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell lang={lang} onLang={onLang}>
      <h1 className="text-lg font-bold">{t('chooseUsernameTitle')}</h1>
      <p className="text-xs text-slate-500">{t('chooseUsernameBody')} {user.email}</p>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <UsernameField value={username} onChange={(v) => { setUsername(v); setMessage(''); }} t={t} isNew />
        {message && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{message}</p>}
        <button className="btn-primary !py-2 !text-sm" type="submit" disabled={busy}>{t('createAccount')}</button>
      </form>
      <button type="button" className="self-start text-xs text-slate-500 hover:underline" onClick={onSignOut}>{t('signOut')}</button>
    </Shell>
  );
}

function AuthScreen({ lang, onLang, auth, db }: {
  lang: Lang; onLang: (lang: Lang) => void;
  auth: ReturnType<typeof getAuth>; db: ReturnType<typeof getFirestore>;
}) {
  const t = cloudText(lang);
  const [mode, setMode] = useState<Mode>('signIn');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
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
        // People who have not finished creating their account yet have no username: they use their email.
        const found = username.includes('@') ? username.trim() : await emailForUsername(db, username);
        if (!found) { setMessage({ text: t('wrongLogin') }); return; }
        try {
          await signInWithEmailAndPassword(auth, found, password);
        } catch {
          setMessage({ text: t('wrongLogin') });
        }
      } else if (mode === 'signUp') {
        signUpTask = (async () => {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          await sendEmailVerification(cred.user, verifyLink());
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

  return (
    <Shell lang={lang} onLang={onLang}>
      <h1 className="text-lg font-bold">{t(mode)}</h1>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        {mode === 'signIn' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('username')}
            <input className={FIELD} required value={username} onChange={(e) => setUsername(e.target.value)}
              autoComplete="username" autoCapitalize="none" spellCheck={false} />
            <span className="font-normal text-slate-500 dark:text-slate-400">{t('signInHint')}</span>
          </label>
        )}
        {mode !== 'signIn' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('email')}
            <input className={FIELD} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            {mode === 'signUp' && <span className="font-normal text-slate-500 dark:text-slate-400">{t('emailHint')}</span>}
          </label>
        )}
        {mode !== 'forgot' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('password')}
            <input className={FIELD} type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'} minLength={mode === 'signUp' ? 8 : undefined} />
          </label>
        )}
        {mode === 'signUp' && (
          <label className="flex flex-col gap-1 text-xs font-medium">{t('passwordAgain')}
            <input className={FIELD} type="password" required value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
          </label>
        )}
        {mode === 'signUp' && <p className="text-xs text-slate-500 dark:text-slate-400">{t('signUpNote')}</p>}
        {mode === 'forgot' && <p className="text-xs text-slate-500 dark:text-slate-400">{t('forgotHint')}</p>}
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
