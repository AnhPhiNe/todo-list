import { useEffect, useMemo, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI } from '../pages/hop-viec/icons';
import { busyEventsOn, eventsOf } from '../lib/calendar';
import { useGoogleBusy } from '../lib/googleCalendar';
import { flyToToday } from '../lib/feedback';
import { DAY_END_MIN, dayWord, planTight, todayLoad, tonightSlots } from '../lib/hopViec';
import { isRealEnter } from '../lib/keys';
import { ACT_PLAN } from '../lib/labels';
import { clashesFor } from '../lib/taskEdit';
import { addDays, fmtClock, fmtDateShort, fmtDuration, fmtEndClock, parseClock } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { dmy, looseClock, parseDmy } from './task-form/text';
import './task-sheets.css';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Day = 'today' | 'tomorrow' | 'date';
const DAYS: ReadonlyArray<{ key: Day; label: string }> = [
  { key: 'today', label: 'Hôm nay' },
  { key: 'tomorrow', label: 'Ngày mai' },
  { key: 'date', label: 'Chọn ngày' },
];

/**
 * Bảng "Xếp lịch" dùng chung (Hộp việc, Lịch). GỢI Ý: tối đa 3 khung trống (giờ trống kế tiếp hôm nay, sáng mai, chiều mai…).
 * TỰ CHỌN: ngày (Hôm nay · Ngày mai · Chọn ngày) + giờ bắt đầu – kết thúc như form việc; sửa giờ kết thúc thì đổi thời lượng.
 * Nhịp vừa đủ: hôm nay đã dày thì không gợi ý hôm nay. Tính cả lịch bận Google.
 */
export function PlanSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { today, now } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const taskSeries = useStore((s) => s.data.taskSeries);
  const patchTask = useStore((s) => s.patchTask);
  const busy = useGoogleBusy();
  const t = task ? (tasks.find((x) => x.id === task.id) ?? task) : null;
  const dur = t?.duration ?? 30;
  const dayBusy = (date: string) => [...eventsOf(tasks.filter((x) => x.id !== t?.id), date), ...busyEventsOn(busy, date)];
  const load = useMemo(() => todayLoad(tasks.filter((x) => x.id !== t?.id), today, now), [tasks, t?.id, today, now]);
  const tight = planTight(load, dur);
  const tomorrow = addDays(today, 1);

  const sugg = useMemo(() => {
    const out: Array<{ date: string; start: number }> = [];
    const first = (date: string, from: number) => tonightSlots(dayBusy(date), from, dur, DAY_END_MIN, 1)[0];
    const add = (date: string, from: number) => {
      const s = first(date, from);
      if (s !== undefined) out.push({ date, start: s });
      return s;
    };
    if (!tight) add(today, now + 10);
    const morning = add(tomorrow, 8 * 60);
    add(tomorrow, Math.max(14 * 60, morning !== undefined ? morning + 60 : 0));
    add(addDays(today, 2), 9 * 60);
    return out.slice(0, 3);
  }, [tasks, busy, today, tomorrow, now, dur, tight, t?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = (patch: Partial<Task>, msg: string, date: string | undefined, from?: Element | null) => {
    if (!t) return;
    if (date === today) flyToToday(from ?? document.querySelector(`[data-id="${t.id}"]`));
    onClose();
    patchTask(t.id, { status: 'scheduled', ...patch }, msg);
  };
  const pick = (date: string, start: number, from?: Element | null) => finish({ date, start }, `Đã xếp vào ${cap(dayWord(date, today))} ${fmtClock(start)}`, date, from);
  const dateOnly = () => finish({ date: tomorrow, start: undefined }, 'Đã đặt làm vào mai', undefined);
  const wordOf = (date: string, start: number) => (date === today ? (start >= 17 * 60 ? 'Tối nay' : 'Hôm nay') : date === tomorrow ? 'Mai' : fmtDateShort(date, today));

  // phím 1 đến 3 chọn nhanh một gợi ý
  useEffect(() => {
    if (!t) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const i = ['1', '2', '3'].indexOf(e.key);
      if (i >= 0 && sugg[i]) {
        e.preventDefault();
        pick(sugg[i].date, sugg[i].start);
      }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  });

  return (
    <Sheet open={!!t} onClose={onClose} title={ACT_PLAN}>
      {t && (
        <div className="ts">
          <p className="ts-for">
            <b>{t.title}</b>
            <span>{fmtDuration(t.duration)}</span>
          </p>
          <h4 className="ts-h">Gợi ý</h4>
          {sugg.length ? (
            <div className="ts-sug">
              {sugg.map((s, i) => (
                <button key={`${s.date}-${s.start}`} type="button" className={'ts-slot' + (tight && s.date === tomorrow && i === 0 ? ' hint' : '')} aria-label={`${wordOf(s.date, s.start)} ${fmtClock(s.start)}–${fmtEndClock(s.start + dur)}`} aria-keyshortcuts={String(i + 1)} onClick={(e) => pick(s.date, s.start, e.currentTarget)}>
                  <small>{wordOf(s.date, s.start)}</small>
                  <span>{fmtClock(s.start)}–{fmtEndClock(s.start + dur)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="ts-q">Không còn khoảng trống đủ {fmtDuration(dur)} trong mấy ngày tới. Tự chọn giờ bên dưới nhé.</p>
          )}
          {tight && (
            <p className="ts-warn" role="status">
              <HI name="leaf" />
              Hôm nay đã có {fmtDuration(load.total)} việc. Thêm việc này dễ quá sức, thử ngày mai nhé?
            </p>
          )}
          <PlanCustom key={t.id} t={t} now={now} today={today} tomorrow={tomorrow} busy={busy} tasks={tasks} taskSeries={taskSeries} onPlace={(date, start, duration) => finish({ date, start, ...(duration !== t.duration ? { duration } : {}) }, `Đã xếp vào ${cap(dayWord(date, today))} ${fmtClock(start)}`, date)} />
          <button type="button" className="ts-line" onClick={dateOnly}>
            <HI name="cal" />
            <span>Chỉ đặt ngày mai, chưa chọn giờ</span>
            <HI name="next" />
          </button>
        </div>
      )}
    </Sheet>
  );
}

function PlanCustom({ t, now, today, tomorrow, busy, tasks, taskSeries, onPlace }: {
  t: Task;
  now: number;
  today: string;
  tomorrow: string;
  busy: ReturnType<typeof useGoogleBusy>;
  tasks: Task[];
  taskSeries: Parameters<typeof clashesFor>[4];
  onPlace: (date: string, start: number, duration: number) => void;
}) {
  const [day, setDay] = useState<Day>('today');
  const [dateText, setDateText] = useState('');
  const defStart = (d: Day) => (d === 'today' ? Math.min(Math.ceil((now + 10) / 15) * 15, 1440) : 8 * 60);
  const [startText, setStartText] = useState(fmtClock(Math.min(defStart('today'), 1439)));
  const [touched, setTouched] = useState(false);
  const [dur, setDur] = useState(t.duration);
  const [endEdit, setEndEdit] = useState<string | null>(null);

  const date = day === 'today' ? today : day === 'tomorrow' ? tomorrow : parseDmy(dateText);
  const dateOk = Boolean(date && date >= today);
  const start = parseClock(looseClock(startText));
  const endOk = start !== null && start + dur <= 1440;
  const valid = dateOk && start !== null && endOk;
  const endValue = endEdit ?? (endOk ? fmtEndClock(start + dur) : '');
  const clashes = useMemo(
    () => (valid && date ? clashesFor(t.id, { date, start: start as number, duration: dur }, tasks, busy, taskSeries) : []),
    [valid, date, start, dur, t.id, tasks, busy, taskSeries],
  );

  const pickDay = (d: Day) => {
    setDay(d);
    if (d === 'date') setDateText((x) => x || dmy(tomorrow));
    if (!touched) setStartText(fmtClock(Math.min(defStart(d), 1439)));
  };
  const onEnd = (v: string) => {
    setEndEdit(v);
    const m = parseClock(looseClock(v));
    if (start !== null && m !== null && m > start) setDur(m - start);
  };
  const submit = () => {
    if (valid && date) onPlace(date, start as number, dur);
  };
  const enter = (e: React.KeyboardEvent) => {
    if (isRealEnter(e)) {
      e.preventDefault();
      submit();
    }
  };
  const err = day === 'date' && dateText.trim() && !dateOk ? (date ? 'Ngày này đã qua.' : 'Ngày chưa đúng, ví dụ 16/12/2026.') : start === null && startText.trim() ? 'Giờ chưa đúng, ví dụ 20:00.' : start !== null && !endOk ? 'Việc này quá nửa đêm, chọn giờ sớm hơn.' : '';

  return (
    <>
      <h4 className="ts-h">Tự chọn</h4>
      <div className="ts-days" role="group" aria-label="Ngày làm">
        {DAYS.map((d) => (
          <button key={d.key} type="button" className="ts-slot" aria-pressed={day === d.key} onClick={() => pickDay(d.key)}>{d.label}</button>
        ))}
      </div>
      <div className="ts-when">
        {day === 'date' && (
          <input className="u-input ts-date" inputMode="numeric" aria-label="Ngày làm (ngày/tháng/năm)" placeholder="16/12/2026" autoComplete="off" value={dateText} onChange={(e) => setDateText(e.currentTarget.value)} onKeyDown={enter} />
        )}
        <div className="ts-time">
          <input className="u-input" inputMode="numeric" aria-label="Giờ bắt đầu" placeholder="20:00" autoComplete="off" value={startText}
            onChange={(e) => { setStartText(e.currentTarget.value); setTouched(true); }}
            onBlur={() => { if (start !== null) setStartText(fmtClock(start)); }}
            onKeyDown={enter} />
          <span aria-hidden="true">–</span>
          <input className="u-input" inputMode="numeric" aria-label="Giờ kết thúc" placeholder="20:30" autoComplete="off" value={endValue} disabled={start === null}
            onChange={(e) => onEnd(e.currentTarget.value)} onBlur={() => setEndEdit(null)} onKeyDown={enter} />
          <em>{fmtDuration(dur)}</em>
        </div>
      </div>
      {err && <p className="ts-err" role="alert">{err}</p>}
      {clashes.length > 0 && (
        <p className="ts-warnline" role="status">
          Đè lên {clashes.slice(0, 2).map((c) => `“${c.title}”`).join(', ')}
          {clashes.length > 2 ? ` và ${clashes.length - 2} việc khác` : ''}. Vẫn xếp được.
        </p>
      )}
      <button type="button" className="ts-go" disabled={!valid} onClick={submit}>Xếp vào giờ này</button>
    </>
  );
}
