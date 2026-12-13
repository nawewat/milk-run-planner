import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Lightbulb, Truck } from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import type { RoundAdvice, RoundMove } from '../../utils/roundAdvice';

const MAX_CHIPS = 8;
const OPEN_KEY = 'milkrun-advice-open';

function Chips({ items, onPick }: {
  items: { key: string; fgCode: string; boxNo: string; qtyBox: number; remainder?: boolean }[];
  onPick: (fgCode: string) => void;
}) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {items.slice(0, MAX_CHIPS).map((item) => (
        <button key={item.key} type="button" onClick={() => onPick(item.fgCode)}
          title={item.boxNo}
          className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[11.5px] font-semibold text-slate-800 ring-1 ring-slate-200 hover:ring-teal-400 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700">
          {item.fgCode}
          <span className="font-normal text-slate-500">{item.boxNo}</span>
          ×{item.qtyBox}
          {item.remainder && <span className="rounded bg-amber-100 px-1 font-sans text-[10px] text-amber-900">เศษ</span>}
        </button>
      ))}
      {items.length > MAX_CHIPS && <span className="self-center text-[11px] text-slate-500">+{items.length - MAX_CHIPS}</span>}
    </div>
  );
}

const moveChips = (moves: RoundMove[]) =>
  moves.map((m, i) => ({ key: `${m.fgCode}|${m.boxNo}|${i}`, fgCode: m.fgCode, boxNo: m.boxNo, qtyBox: m.qtyBox }));

/**
 * Advice for each Bin Time round on the orders page: which boxes to move to the next round
 * when a truck is full, which to pull back when it has room, and which to cut (remainder
 * boxes first) when the last round still needs more than one truck.
 */
export function RoundAdvicePanel({ advice, is4w, lang, readOnly, onApply, onPick }: {
  advice: RoundAdvice[];
  is4w: boolean;
  lang: Lang;
  readOnly: boolean;
  onApply: (moves: RoundMove[]) => void;
  onPick: (round: RoundAdvice, fgCode: string) => void;
}) {
  const th = lang === 'th';
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === '1');
  if (advice.length === 0) return null;
  const full = advice.filter((a) => a.spill.length > 0 || a.overflow.length > 0).length;
  const room = advice.length - full;
  const allMoves = advice.flatMap((a) => [...a.spill, ...a.pull]);
  const label = (a: RoundAdvice) => `${a.date ? `${a.date} · ` : ''}${th ? 'รอบ' : 'Round'} ${a.binTime}`;

  return (
    <details open={open} className="panel-card no-print group"
      onToggle={(e) => { const next = e.currentTarget.open; setOpen(next); localStorage.setItem(OPEN_KEY, next ? '1' : '0'); }}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-900 dark:text-slate-100">
          <Lightbulb className="h-4 w-4 text-amber-500" />
          {th ? 'คำแนะนำการจัดรถ' : 'Loading advice'}
          {full > 0 && <span className="rounded-full bg-amber-100 px-2 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
            {th ? `รถเต็ม ${full} รอบ` : `${full} full`}
          </span>}
          {room > 0 && <span className="rounded-full bg-teal-100 px-2 text-[11px] font-semibold text-teal-900 dark:bg-teal-950/60 dark:text-teal-200">
            {th ? `รถยังว่าง ${room} รอบ` : `${room} with room`}
          </span>}
          <span className="text-[11px] font-normal text-teal-700 underline group-open:hidden dark:text-teal-300">{th ? 'ดูรายละเอียด' : 'Show details'}</span>
          <span className="hidden text-[11px] font-normal text-slate-500 underline group-open:inline">{th ? 'ซ่อน' : 'Hide'}</span>
        </span>
        {allMoves.length > 0 && !readOnly && (
          <button type="button" className="btn-primary"
            onClick={(e) => { e.preventDefault(); onApply(allMoves); }}>
            {th ? `ปรับออเดอร์ตามคำแนะนำทั้งหมด (${allMoves.length})` : `Apply all suggestions (${allMoves.length})`}
          </button>
        )}
      </summary>
      <ul className="max-h-[38vh] space-y-2 overflow-y-auto border-t border-slate-100 p-3 dark:border-slate-800">
        {advice.map((a) => {
          const moves = [...a.spill, ...a.pull];
          return (
            <li key={a.key} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="font-mono text-[13px] text-slate-900 dark:text-slate-100">{label(a)}</strong>
                  <span className="inline-flex items-center gap-1 text-slate-500"><Truck className="h-3.5 w-3.5" />{a.trucksUsed} {th ? 'คัน' : a.trucksUsed === 1 ? 'truck' : 'trucks'}</span>
                </div>
                {moves.length > 0 && !readOnly && (
                  <button type="button" className="btn-flat" onClick={() => onApply(moves)}>
                    {th ? 'ปรับตามนี้' : 'Apply'}
                  </button>
                )}
              </div>

              {a.spill.length > 0 && (
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                    <ArrowUpRight className="h-3 w-3" />{th ? 'รถเต็ม' : 'Truck full'}
                  </span>{' '}
                  {th ? `แนะนำย้ายไปรอบ ${a.spill[0].toBinTime}` : `Move to round ${a.spill[0].toBinTime}`}
                  <Chips items={moveChips(a.spill)} onPick={(fg) => onPick(a, fg)} />
                </div>
              )}

              {a.pull.length > 0 && (
                <div className="mt-2">
                  <span className="inline-flex items-center gap-1 rounded bg-teal-100 px-1.5 py-0.5 font-semibold text-teal-900 dark:bg-teal-950/60 dark:text-teal-200">
                    <ArrowDownLeft className="h-3 w-3" />{th ? 'รถยังว่าง' : 'Room left'}
                  </span>{' '}
                  {th ? `แนะนำดึงจากรอบ ${a.pull[0].fromBinTime} มาเติม` : `Fill up from round ${a.pull[0].fromBinTime}`}
                  <Chips items={moveChips(a.pull)} onPick={(fg) => onPick(a, fg)} />
                </div>
              )}

              {a.overflow.length > 0 && (
                <div className="mt-2">
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                    {th ? `ต้องใช้รถ ${a.trucksUsed} คัน` : `Needs ${a.trucksUsed} trucks`}
                  </span>{' '}
                  {th
                    ? `${a.nextBinTime ? `รอบ ${a.nextBinTime} รับเพิ่มไม่ได้` : 'ไม่มีรอบถัดไปให้ย้าย'} · แนะนำลดหรือย้ายกล่องเหล่านี้ออก (กล่องเศษก่อน) หรือใช้รถเพิ่ม ${a.trucksUsed - 1} คัน`
                    : `${a.nextBinTime ? `Round ${a.nextBinTime} has no room` : 'No later round'} · cut or move these boxes (remainders first), or add ${a.trucksUsed - 1} truck(s)`}
                  <Chips items={a.overflow.map((c) => ({ ...c, key: `${c.fgCode}|${c.boxNo}` }))} onPick={(fg) => onPick(a, fg)} />
                </div>
              )}

              {a.pull.length === 0 && a.overflow.length === 0 && a.spill.length === 0 && (
                <div className="mt-2">
                  <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-900 dark:bg-sky-950/60 dark:text-sky-200">
                    {is4w
                      ? (th ? `ใช้พื้นที่รถ ${a.utilizationPct.toFixed(0)}%` : `${a.utilizationPct.toFixed(0)}% of the truck used`)
                      : (th ? `รถยังว่าง ${a.freeSlots} ช่องพาเลต` : `${a.freeSlots} pallet slot(s) free`)}
                  </span>{' '}
                  {a.nextBinTime
                    ? (th ? `ไม่มีกล่องจากรอบ ${a.nextBinTime} ที่ใส่เพิ่มได้ · เพิ่มออเดอร์รอบนี้ได้อีก` : `Nothing from round ${a.nextBinTime} fits · room for more orders`)
                    : (th ? 'ไม่มีรอบถัดไปให้ดึงมาเติม · เพิ่มออเดอร์รอบนี้ได้อีก' : 'No later round to pull from · room for more orders')}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
