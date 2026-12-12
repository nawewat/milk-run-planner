import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { Lang } from '../../i18n/translations';

const dateKey = (date: Date) => date.toISOString().slice(0, 10);
const bangkokToday = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function formatOrderDate(value: string, lang: Lang): string {
  if (!value) return lang === 'th' ? 'ยังไม่ระบุวันที่' : 'Undated';
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-GB', {
    dateStyle: 'medium', timeZone: 'UTC',
  }).format(date);
}

interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lang: Lang;
  filter?: boolean;
  dates?: string[];
}

export function DatePicker({ value, onChange, label, lang, filter, dates }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const today = bangkokToday();
  const shownMonth = month || today.slice(0, 7);
  const [year, monthNumber] = shownMonth.split('-').map(Number);
  const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (monthStart.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const th = lang === 'th';
  const allLabel = th ? 'ทุกวันที่' : 'All dates';
  const monthTitle = new Intl.DateTimeFormat(th ? 'th-TH-u-ca-gregory' : 'en-GB', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(monthStart);
  const availableDates = dates ? new Set(dates) : null;
  const hasOrdersThisMonth = dates?.some(date => date.startsWith(shownMonth + '-'));
  const availabilityHint = hasOrdersThisMonth
    ? (th ? 'วันที่มีกรอบทึบคือวันที่มีออเดอร์' : 'Solid-bordered dates have orders.')
    : (th ? 'เดือนนี้ไม่มีออเดอร์' : 'No orders this month.');
  const displayValue = value === 'ALL' ? allLabel : value || filter ? formatOrderDate(value, lang) : label;

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const place = () => {
      const button = trigger.current?.getBoundingClientRect();
      const panel = popup.current;
      if (!button || !panel) return;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? window.innerHeight;
      panel.style.maxHeight = Math.max(0, height - 16) + 'px';
      const width = viewport?.width ?? window.innerWidth;
      panel.style.maxWidth = Math.max(0, width - 16) + 'px';
      const maxLeft = x + width - panel.offsetWidth - 8;
      const top = button.bottom + panel.offsetHeight + 8 > y + height
        ? Math.max(y + 8, button.top - panel.offsetHeight - 6)
        : button.bottom + 6;
      panel.style.left = Math.max(x + 8, Math.min(button.left, maxLeft)) + 'px';
      panel.style.top = Math.max(y + 8, Math.min(top, y + height - panel.offsetHeight - 8)) + 'px';
    };
    place();
    popup.current?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"], button[aria-current="date"]:enabled'
    )?.focus({ preventScroll: true });
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, month]);

  // Cancel: close without calling onChange and hand focus back to the opener.
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const select = (date: string) => {
    onChange(date);
    close();
  };
  const closeLabel = th ? 'ปิดปฏิทิน' : 'Close calendar';
  const shiftMonth = (delta: number) =>
    setMonth(dateKey(new Date(Date.UTC(year, monthNumber - 1 + delta, 1))).slice(0, 7));

  return (
    <div ref={root} className="relative min-w-0" onKeyDown={(event) => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }}>
      <button ref={trigger} type="button" className="btn-flat min-h-8 w-full justify-start max-sm:min-h-10"
        aria-haspopup="dialog" aria-expanded={open} aria-label={label}
        onClick={() => {
          if (!open) {
            const initial = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dates?.find((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)) || today;
            setMonth(initial.slice(0, 7));
          }
          setOpen(!open);
        }}>
        <CalendarDays className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
        <span className="whitespace-nowrap">{displayValue}</span>
      </button>
      {open && createPortal(<div ref={popup} role="dialog" aria-label={label}
        className="picker-calendar fixed z-[80] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="picker-calendar-head sticky -top-2.5 z-10 -mx-2.5 -mt-2.5 mb-2 flex items-center gap-1 border-b px-2.5 pb-2 pt-2.5">
          <button type="button" className="btn-flat p-1" onClick={() => shiftMonth(-1)}
            aria-label={th ? 'เดือนก่อน' : 'Previous month'}><ChevronLeft className="h-4 w-4" /></button>
          <span aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-bold">{monthTitle}</span>
          <button type="button" className="btn-flat p-1" onClick={() => shiftMonth(1)}
            aria-label={th ? 'เดือนถัดไป' : 'Next month'}><ChevronRight className="h-4 w-4" /></button>
          <button type="button" className="btn-flat ml-1 p-1" onClick={close}
            aria-label={closeLabel} title={closeLabel}><X className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 text-center">
          {(th ? ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
            .map((day, index) => <span key={index} className="calendar-weekday pb-1 font-semibold">{day}</span>)}
          {Array.from({ length: offset }, (_, index) => <span key={'blank-' + index} />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const date = shownMonth + '-' + String(day).padStart(2, '0');
            const selected = value === date;
            return <button type="button" key={date} aria-label={date} aria-pressed={selected}
              aria-current={today === date ? 'date' : undefined}
              disabled={Boolean(availableDates && !availableDates.has(date))}
              onClick={() => select(date)}
              className="calendar-day h-9 rounded-md font-mono">
              {day}
            </button>;
          })}
        </div>
        {availableDates && <p className="calendar-weekday mt-2 text-xs">
          {availabilityHint}
        </p>}
        <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
          {filter ? <>
            <button type="button" className="btn-flat px-1.5" onClick={() => select('ALL')}>{allLabel}</button>
            {dates?.includes('') && <button type="button" className="btn-flat px-1.5" onClick={() => select('')}>
              {formatOrderDate('', lang)}
            </button>}
          </> : <button type="button" className="btn-flat px-1.5"
            onClick={() => select(today)}>{th ? 'วันนี้' : 'Today'}</button>}
        </div>
      </div>, document.body)}
    </div>
  );
}
