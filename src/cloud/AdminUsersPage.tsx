import { useEffect, useMemo, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import type { Lang } from '../i18n/translations';
import { cloudText, describeError } from './cloudText';
import { Avatar } from '../components/dashboard/AccountCard';
import { setProfileRole, setProfileStatus, watchAllProfiles, type UserProfile, type UserStatus } from './profiles';

const STATUS_ORDER: Record<UserStatus, number> = { pending: 0, approved: 1, rejected: 2 };
const STATUS_STYLE: Record<UserStatus, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  rejected: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export function AdminUsersPage({ db, myUid, lang }: { db: Firestore; myUid: string; lang: Lang }) {
  const t = cloudText(lang);
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [filter, setFilter] = useState<UserStatus | 'all'>('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string>('');

  useEffect(() => watchAllProfiles(db, setUsers, (e) => setError(describeError(e, lang))), [db, lang]);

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
                    <span className="break-all">{u.username || u.email}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[u.status]}`}>{statusLabel(u.status)}</span>
                    {u.role === 'admin' && <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-medium text-teal-800 dark:bg-teal-900/40 dark:text-teal-200">{t('admin')}</span>}
                    {me && <span className="text-[11px] font-normal text-slate-500">({t('you')})</span>}
                  </div>
                  {u.username && <div className="break-all text-xs text-slate-500">{u.email}</div>}
                  <div className="text-[11px] text-slate-400">{t('signedUp')} {dateText(u.createdAt)}</div>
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
    </section>
  );
}
