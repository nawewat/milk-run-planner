import { useState } from 'react';
import { Camera, LogOut } from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import type { AppAccount } from '../../types/account';

export function Avatar({ name, photo, size = 40 }: { name: string; photo?: string; size?: number }) {
  const initials = (name || '?').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
  return photo ? (
    <img src={photo} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-teal-700 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      {initials}
    </span>
  );
}

/** The signed-in person at the bottom of the menu: picture, username, role, save status and sign out. */
export function AccountCard({ account, lang }: { account: AppAccount; lang: Lang }) {
  const th = lang === 'th';
  const [busy, setBusy] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await account.onChangePhoto(file);
    } catch {
      window.alert(th ? 'ใช้รูปนี้ไม่ได้ กรุณาเลือกไฟล์รูปภาพ (JPG, PNG)' : 'Could not use this picture. Choose an image file (JPG, PNG).');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(th ? 'ลบรูปโปรไฟล์?' : 'Remove profile picture?')) return;
    setBusy(true);
    try { await account.onRemovePhoto(); } finally { setBusy(false); }
  };

  return (
    <div className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
      <div className="flex items-center gap-2.5">
        <label className={`group relative cursor-pointer rounded-full ${busy ? 'opacity-50' : ''}`}
          title={th ? 'เปลี่ยนรูปโปรไฟล์' : 'Change profile picture'}>
          <Avatar name={account.username} photo={account.photo} />
          <span className="absolute -bottom-0.5 -right-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full border border-white bg-slate-700 text-white group-hover:bg-teal-700 dark:border-slate-900">
            <Camera className="h-2.5 w-2.5" />
          </span>
          <input type="file" accept="image/*" className="sr-only" disabled={busy}
            aria-label={th ? 'เปลี่ยนรูปโปรไฟล์' : 'Change profile picture'}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f); }} />
        </label>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-slate-800 dark:text-slate-100" title={account.username}>
            {account.username || account.email}
          </div>
          <span className={`mt-0.5 inline-block rounded-full px-1.5 py-px text-[10px] font-semibold ${
            account.isAdmin
              ? 'bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}>
            {account.isAdmin ? 'Admin' : 'User'}
          </span>
        </div>
      </div>
      <div className="mt-1.5 truncate text-[11px] text-slate-400" title={account.email}>{account.email}</div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        {account.statusSlot}
        <button type="button" onClick={account.onSignOut}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400">
          <LogOut className="h-3 w-3" />
          {th ? 'ออกจากระบบ' : 'Sign out'}
        </button>
      </div>
      {account.photo && (
        <button type="button" onClick={() => void remove()} disabled={busy}
          className="mt-1 text-[11px] text-slate-400 hover:text-rose-600 hover:underline">
          {th ? 'ลบรูปโปรไฟล์' : 'Remove picture'}
        </button>
      )}
    </div>
  );
}
