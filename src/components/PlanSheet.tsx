import { useEffect, useMemo, useRef } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI } from '../pages/hop-viec/icons';
import { useGoogleBusy } from '../lib/googleCalendar';
import { flyToToday } from '../lib/feedback';
import { dayWord, planTight, todayLoad } from '../lib/hopViec';
import { ACT_PLAN } from '../lib/labels';
import { occupiedOn } from '../lib/taskEdit';
import { addDays, fmtClock, fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { ChonLuc, trongLuc, useLuc } from './task-form/ChonLuc';
import './task-sheets.css';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Hộp "Xếp lịch" của Hộp việc: năm ô ngày, ô giờ lớn, các giờ còn trống. Mở ra đã điền sẵn giờ trống gần nhất nên một chạm là xếp.
 * Nhịp vừa đủ: hôm nay đã dày thì mở ở ngày mai. Tính cả lịch bận Google.
 */
export function PlanSheet({ task, onClose }: { task: Task | null; onClose: () => void }) {
  // giữ nguyên key khi đóng để hiệu ứng đóng còn nội dung; đổi việc thì dựng lại, trạng thái "Tự chọn" về mặc định
  const last = useRef('');
  if (task) last.current = task.id;
  return <PlanBody key={last.current} task={task} onClose={onClose} />;
}

function PlanBody({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { today, now } = useClock();
  const tasks = useStore((s) => s.data.tasks);
  const taskSeries = useStore((s) => s.data.taskSeries);
  const patchTask = useStore((s) => s.patchTask);
  const busy = useGoogleBusy();
  const t = task ? (tasks.find((x) => x.id === task.id) ?? task) : null;
  const dur0 = t?.duration ?? 30;
  const banNgay = (d: string) => occupiedOn(t?.id ?? '', d, tasks, busy, taskSeries);
  const load = useMemo(() => todayLoad(tasks.filter((x) => x.id !== t?.id), today, now), [tasks, t?.id, today, now]);
  const tight = planTight(load, dur0);
  const mai = addDays(today, 1);
  const { luc, doi, duoc } = useLuc({ date: tight || !trongLuc(banNgay(today), today, today, now, dur0, 1).length ? mai : today, dur: dur0 }, banNgay, today, now);

  const finish = (patch: Partial<Task>, msg: string) => {
    if (!t) return;
    if (patch.date === today) flyToToday(document.querySelector(`[data-id="${t.id}"]`));
    onClose();
    patchTask(t.id, { status: 'scheduled', ...patch }, msg);
  };
  const xep = (start: number) => finish({ date: luc.date, start, ...(luc.dur !== t?.duration ? { duration: luc.dur } : {}) }, `Đã xếp vào ${cap(dayWord(luc.date, today))} ${fmtClock(start)}`);
  const submit = () => {
    if (duoc) xep(luc.start as number);
  };

  // phím 1 đến 4: xếp ngay vào một giờ trống đang hiện
  useEffect(() => {
    if (!t) return;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const m = trongLuc(banNgay(luc.date), luc.date, today, now, luc.dur)[['1', '2', '3', '4'].indexOf(e.key)];
      if (m !== undefined) {
        e.preventDefault();
        xep(m);
      }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  });

  return (
    <Sheet
      open={!!t}
      onClose={onClose}
      title={ACT_PLAN}
      mid={460}
      className="ts-m hop"
      footer={
        <>
          <button type="button" className="ts-go" disabled={!duoc} onClick={submit}>
            Xếp lúc {duoc ? fmtClock(luc.start as number) : '--:--'}
          </button>
          <button type="button" className="ts-cancel" onClick={() => finish({ date: luc.date, start: undefined }, `Đã đặt làm vào ${dayWord(luc.date, today)}`)}>
            Chưa cần giờ
          </button>
        </>
      }
    >
      {t && (
        <>
          <p className="hop-ten">{t.title}</p>
          <ChonLuc td={today} now={now} luc={luc} banNgay={banNgay} onChange={doi} onEnter={submit} />
          {tight && luc.date === today && (
            <p className="ts-warn" role="status">
              <HI name="leaf" />
              Hôm nay đã có {fmtDuration(load.total)} việc, thêm nữa dễ quá sức.
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
