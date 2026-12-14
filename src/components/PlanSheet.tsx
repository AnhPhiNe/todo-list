import { useEffect, useMemo } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI } from '../pages/hop-viec/icons';
import { busyEventsOn, eventsOf } from '../lib/calendar';
import { useGoogleBusy } from '../lib/googleCalendar';
import { flyToToday } from '../lib/feedback';
import { OTHER_DAY_SLOTS, dayWord, planTight, todayLoad, tonightSlots } from '../lib/hopViec';
import { ACT_PLAN } from '../lib/labels';
import { addDays, fmtClock, fmtDateShort, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import './task-sheets.css';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Bảng "Xếp lịch" dùng chung (Hộp việc, Lịch). Tối nay: tối đa 4 khung trống vừa việc; Ngày khác: mai 8:00, 14:00, 20:00, ngày kia 9:00.
 * Nhịp vừa đủ: hôm nay đã dày thì làm mờ giờ hôm nay và gợi ý ngày mai. Tính cả lịch bận Google.
 */
export function PlanSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { today, now } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const patchTask = useStore((s) => s.patchTask);
  const busy = useGoogleBusy();
  const t = task ? (tasks.find((x) => x.id === task.id) ?? task) : null;
  const dur = t?.duration ?? 30;
  const dayBusy = (date: string) => [...eventsOf(tasks.filter((x) => x.id !== t?.id), date), ...busyEventsOn(busy, date)];
  const load = useMemo(() => todayLoad(tasks.filter((x) => x.id !== t?.id), today, now), [tasks, t?.id, today, now]);
  const tight = planTight(load, dur);
  const free = useMemo(() => tonightSlots(dayBusy(today), now + 10, dur), [tasks, busy, today, now, dur, t?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const tomorrow = addDays(today, 1);

  const pick = (date: string, start: number, from?: Element | null) => {
    if (!t) return;
    if (date === today) flyToToday(from ?? document.querySelector(`[data-id="${t.id}"]`));
    onClose();
    patchTask(t.id, { status: 'scheduled', date, start }, `Đã xếp vào ${cap(dayWord(date, today))} ${fmtClock(start)}`);
  };
  const dateOnly = () => {
    if (!t) return;
    onClose();
    patchTask(t.id, { status: 'scheduled', date: tomorrow, start: undefined }, 'Đã đặt làm vào mai');
  };

  // phím 1 đến 4 chọn nhanh khung trống tối nay
  useEffect(() => {
    if (!t) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const i = ['1', '2', '3', '4'].indexOf(e.key);
      if (i >= 0 && free[i] !== undefined) {
        e.preventDefault();
        pick(today, free[i]);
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
          <h4 className="ts-h">Tối nay</h4>
          {free.length ? (
            <div className="ts-row">
              {free.map((s, i) => (
                <button key={s} type="button" className={'ts-slot' + (tight ? ' muted' : '')} onClick={(e) => pick(today, s, e.currentTarget)} aria-keyshortcuts={String(i + 1)}>
                  {fmtClock(s)}–{fmtClock(s + t.duration)}
                </button>
              ))}
            </div>
          ) : (
            <p className="ts-q">Không còn khoảng trống đủ {fmtDuration(t.duration)} trước 22:00.</p>
          )}
          {tight && (
            <p className="ts-warn" role="status">
              <HI name="leaf" />
              Hôm nay đã có {fmtDuration(load.total)} việc. Thêm việc này dễ quá sức, thử ngày mai nhé?
            </p>
          )}
          <h4 className="ts-h">Ngày khác</h4>
          <div className="ts-row">
            {OTHER_DAY_SLOTS.map(([n, s]) => {
              const date = addDays(today, n);
              const clash = dayBusy(date).some((b) => s < b.start + b.duration && s + t.duration > b.start);
              return (
                <button key={`${n}-${s}`} type="button" className={'ts-slot' + (tight && n === 1 && !clash ? ' hint' : '') + (clash ? ' muted' : '')} disabled={clash} title={clash ? 'Giờ này đã có việc' : undefined} onClick={(e) => pick(date, s, e.currentTarget)}>
                  {n === 1 ? 'Mai' : fmtDateShort(date, today)} {fmtClock(s)}
                </button>
              );
            })}
          </div>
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
