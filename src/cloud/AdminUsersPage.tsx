import { useEffect, useMemo, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import type { Lang } from '../i18n/translations';
import { cloudText, describeError } from './cloudText';
import { Avatar, roleLabel } from '../components/dashboard/AccountMenu';
import { saveShare, SHAREABLE, watchAllShares, type Share } from './shares';
import { setProfileRole, setProfileStatus, watchAllProfiles, type UserProfile, type UserStatus } from './profiles';

const STATUS_ORDER: Record<UserStatus, number> = { pending: 0, approved: 1, rejected: 2 };
const STATUS_STYLE: Record<UserStatus, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  rejected: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export function AdminUsersPage({ db, myUid, myUsername, lang }: { db: Firestore; myUid: string; myUsername: string; lang: Lang }) {
  const t = cloudText(lang);
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [filter, setFilter] = useState<UserStatus | 'all'>('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>('');

  const [shares, setShares] = useState<Map<string, Share>>(new Map());
  const [sharing, setSharing] = useState<UserProfile | null>(null);

  useEffect(() => watchAllProfiles(db, setUsers, (e) => setError(describeError(e, lang))), [db, lang]);
  useEffect(() => watchAllShares(db, setShares, (e) => setError(describeError(e, lang))), [db, lang]);

  const datasetName = (key: string) => SHAREABLE.find((d) => d.key === key)?.[lang] ?? key;

  const shown = useMemo(() => (users ?? [])
    .filter((u) => filter === 'all' || u.status === filter)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)), [users, filter]);

  const pendingCount = users?.filter((u) => u.status === 'pending').length ?? 0;

  const run = async (uid: string, action: () => Promise<unknown>) => {
    setBusy(uid);
    setError('');
    try { await action(); } catch (e) { setError(describeError(e, lang)); } finally { setBusy(''); }
  };

  const statusLabel = (s: UserStatus) => t(s === 'pending' ? 'statusPending' : s === 'approved' ? 'statusApproved' : 'statusRejected');
  const dateText = (d?: Date) => d ? d.toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

  return (
    <section className="panel-card">
      <div className="panel-header">
        <span>{t('usersTitle')}{pendingCount > 0 && <span className="ml-2 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] text-white">{pendingCount}</span>}</span>
        <div className="flex flex-wrap gap-1">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)}
              className={f === filter ? 'btn-primary' : 'btn-flat'}>
              {f === 'all' ? t('all') : statusLabel(f)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('usersHint')}</p>
        {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        {users === null && !error && <p className="text-sm text-slate-500">{t('loading')}</p>}
        {users !== null && shown.length === 0 && <p className="text-sm text-slate-500">{t('noUsers')}</p>}
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {shown.map((u) => {
            const me = u.uid === myUid;
            return (
              <li key={u.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                <Avatar name={u.username || u.email} photo={u.photo} size={36} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    <span className="break-all">{u.username || u.email}
                      <span className={`font-normal ${u.role === 'admin' ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500'}`}> · {roleLabel(u.role === 'admin')}</span>
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[u.status]}`}>{statusLabel(u.status)}</span>
                    {me && <span className="text-[11px] font-normal text-slate-500">({t('you')})</span>}
                  </div>
                  {u.username && <div className="break-all text-xs text-slate-500">{u.email}</div>}
                  <div className="text-[11px] text-slate-400">{t('signedUp')} {dateText(u.createdAt)}</div>
                  {u.role !== 'admin' && u.status === 'approved' && (
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {shares.get(u.uid)?.keys.length
                        ? <>{t('sharedWith')} <span className="font-medium text-teal-700 dark:text-teal-300">{shares.get(u.uid)!.keys.map(datasetName).join(', ')}</span>
                            {shares.get(u.uid)!.fromUid !== myUid && ` (${shares.get(u.uid)!.fromUsername})`}</>
                        : t('notShared')}
                    </div>
                  )}
                </div>
                </div>
                {!me && (
                  <div className="flex flex-wrap gap-1.5">
                    {u.status !== 'approved' && (
                      <button className="btn-primary" disabled={busy === u.uid}
                        onClick={() => run(u.uid, () => setProfileStatus(db, u.uid, 'approved', myUid))}>{t('approve')}</button>
                    )}
                    {u.status === 'pending' && (
                      <button className="btn-flat" disabled={busy === u.uid}
                        onClick={() => run(u.uid, () => setProfileStatus(db, u.uid, 'rejected', myUid))}>{t('reject')}</button>
                    )}
                    {u.status === 'approved' && u.role !== 'admin' && (
                      <button className="btn-primary" disabled={busy === u.uid} onClick={() => setSharing(u)}>{t('share')}</button>
                    )}
                    {u.status === 'approved' && (
                      <button className="btn-flat" disabled={busy === u.uid}
                        onClick={() => window.confirm(`${t('confirmRevoke')} ${u.email}?`) &&
                          run(u.uid, () => setProfileStatus(db, u.uid, 'rejected', myUid))}>{t('revoke')}</button>
                    )}
                    {u.status === 'approved' && (
                      <button className="btn-flat" disabled={busy === u.uid}
                        onClick={() => run(u.uid, () => setProfileRole(db, u.uid, u.role === 'admin' ? 'user' : 'admin'))}>
                        {u.role === 'admin' ? t('removeAdmin') : t('makeAdmin')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {sharing && (
        <ShareDialog lang={lang} user={sharing} current={shares.get(sharing.uid)?.keys ?? []}
          onClose={() => setSharing(null)}
          onSave={async (keys) => {
            await saveShare(db, sharing.uid, myUid, myUsername, keys);
            setSharing(null);
          }} />
      )}
    </section>
  );
}

function ShareDialog({ lang, user, current, onClose, onSave }: {
  lang: Lang; user: UserProfile; current: string[];
  onClose: () => void; onSave: (keys: string[]) => Promise<void>;
}) {
  const t = cloudText(lang);
  const [keys, setKeys] = useState<string[]>(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const toggle = (key: string) => setKeys((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t('shareTitle')}
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl dark:bg-slate-900" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <Avatar name={user.username || user.email} photo={user.photo} size={40} />
          <div className="min-w-0">
            <div className="text-xs text-slate-500">{t('shareTitle')}</div>
            <div className="break-all text-sm font-semibold">{user.username || user.email} <span className="font-normal text-slate-500">· Staff</span></div>
          </div>
        </div>
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('shareHint')}</p>
        <div className="mt-3 flex flex-col gap-1.5">
          {SHAREABLE.map((d) => (
            <label key={d.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
              <input type="checkbox" className="h-4 w-4 accent-teal-700" checked={keys.includes(d.key)} onChange={() => toggle(d.key)} />
              {d[lang]}
            </label>
          ))}
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-flat" onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try { await onSave(SHAREABLE.map((d) => d.key).filter((k) => keys.includes(k))); }
            catch (e) { setError(describeError(e, lang)); setBusy(false); }
          }}>{t('save')}</button>
        </div>
      </div>
    </div>
  );
}
