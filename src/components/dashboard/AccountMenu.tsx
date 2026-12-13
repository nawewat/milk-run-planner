import { useEffect, useRef, useState } from 'react';
import { Camera, LogOut, Trash2 } from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import type { AppAccount } from '../../types/account';

export function roleLabel(isAdmin: boolean) {
  return isAdmin ? 'Admin' : 'Staff';
}

export function Avatar({ name, photo, size = 40 }: { name: string; photo?: string; size?: number }) {
  const initials = (name || '?').replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
  return photo ? (
    <img src={photo} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-teal-700 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials}
    </span>
  );
}

/** Small round picture at the top right; opens a pop-up with the person's name, role, picture and sign out. */
export function AccountMenu({ account, lang }: { account: AppAccount; lang: Lang }) {
  const th = lang === 'th';
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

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
    setBusy(true);
    try { await account.onRemovePhoto(); } finally { setBusy(false); }
  };

  const name = account.username || account.email;
  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open}
        title={`${name} · ${roleLabel(account.isAdmin)}`}
        className="flex rounded-full ring-2 ring-transparent transition hover:ring-teal-600/40 focus-visible:ring-teal-600">
        <Avatar name={name} photo={account.photo} size={32} />
        <span className="sr-only">{th ? 'บัญชีผู้ใช้' : 'Account'}</span>
      </button>

      {open && (
        <div role="dialog" aria-label={th ? 'บัญชีผู้ใช้' : 'Account'}
          className="absolute right-0 top-11 z-50 w-72 max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-col items-center gap-2 text-center">
            <div className={busy ? 'opacity-50' : ''}><Avatar name={name} photo={account.photo} size={72} /></div>
            <div className="max-w-full break-all text-sm font-semibold text-slate-900 dark:text-slate-100">
              {name} <span className={account.isAdmin ? 'text-teal-700 dark:text-teal-300' : 'text-slate-500 dark:text-slate-400'}>· {roleLabel(account.isAdmin)}</span>
            </div>
            <div className="max-w-full break-all text-xs text-slate-500 dark:text-slate-400">{account.email}</div>
          </div>
          <div className="mt-3 flex gap-2">
            <label className={`btn-flat flex-1 cursor-pointer ${busy ? 'pointer-events-none opacity-50' : ''}`}>
              <Camera className="h-3.5 w-3.5" />
              {account.photo ? (th ? 'เปลี่ยนรูป' : 'Change photo') : (th ? '+ เพิ่มรูป' : '+ Add photo')}
              <input type="file" accept="image/*" className="sr-only" disabled={busy}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f); }} />
            </label>
            {account.photo && (
              <button type="button" className="btn-flat flex-1 text-rose-600 dark:text-rose-400" disabled={busy} onClick={() => void remove()}>
                <Trash2 className="h-3.5 w-3.5" />
                {th ? 'ลบรูป' : 'Remove'}
              </button>
            )}
          </div>
          <button type="button" onClick={account.onSignOut}
            className="btn-flat mt-2 w-full text-slate-700 dark:text-slate-200">
            <LogOut className="h-3.5 w-3.5" />
            {th ? 'ออกจากระบบ' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
