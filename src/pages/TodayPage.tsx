import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDays, clockOverride, fromIso, nowMinutes, toIso, today } from '../lib/time';
import { toggleHabitDay } from '../store/habits';
import { streak } from '../lib/habits';
import { bushLabel, bushStage } from '../lib/insights';
import { greetingName } from '../lib/greetingName';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import type { AppData } from '../store/types';
import { mountToday } from './today/engine';
import { TODAY_MARKUP } from './today/markup';
import { ReplanDialog } from '../components/ReplanDialog';
import { useClock } from '../lib/useClock';
import { useWeekCard } from '../lib/useWeekCard';
import { WeekCard } from './today/WeekCard';
import './today/today.css';

/** Cảnh Hôm nay đếm ngày theo số nguyên quanh mốc này (mã cảnh cũ làm việc với "số thứ tự ngày"). */
const BASE = 1000;

/** Chữ ký của phần dữ liệu mà cảnh hiển thị, để biết khi nào dữ liệu đổi từ bên ngoài. */
function signature(d: AppData, td: string): string {
  const tasks = d.tasks
    .filter((t) => t.date === td && (t.status === 'scheduled' || t.status === 'done'))
    .map((t) => `${t.id}:${t.status}:${t.start}:${t.duration}:${t.title}:${t.labelId}`)
    .join('|');
  const habits = d.habits.map((h) => `${h.id}:${h.log[td] ? 1 : 0}:${h.name}:${h.labelId}`).join('|');
  const labels = d.labels.map((l) => `${l.id}:${l.color}`).join('|');
  return `${tasks}#${habits}#${labels}`;
}

/**
 * Trang Hôm nay: bầu trời, mặt trời kéo được, mỗi việc là một đám mây và một bông hoa, mỗi thói quen là một bụi cây.
 * Dữ liệu đọc từ kho chung qua lớp chuyển đổi bên dưới; xong việc và tưới cây ghi ngược vào kho.
 */
export function TodayPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const [version, setVersion] = useState(0);
  const [replanning, setReplanning] = useState(false);
  const name = greetingName(useStore((s) => s.data.settings), useAuth((s) => s.profile));
  const { today: td } = useClock();
  const week = useWeekCard(td);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const store = useStore;
    let lastSig = signature(store.getState().data, td);
    /** đang tự ghi dữ liệu: thay đổi do chính cảnh gây ra thì không dựng lại cảnh */
    let writing = false;

    const labelsMap = () => {
      const out: Record<string, { n: string; c: string }> = Object.create(null);
      out.canhan = { n: 'Cá nhân', c: '#FF9AC6' };
      const style = document.createElement('span').style;
      store.getState().data.labels.forEach((l) => {
        style.color = '';
        style.color = l.color;
        out[l.id] = { n: l.name, c: style.color || '#7CE3B0' };
      });
      return out;
    };
    const dateOf = (dn: number) => fromIso(addDays(td, dn - BASE));

    const host = {
      root,
      nowMinutes,
      pinnedMinute: clockOverride().minute,
      name,
      onAdd: () => nav('/hop-viec?n=1'),
      nhip: {
        P: labelsMap(),
        TODAY: BASE,
        todayFix: [] as unknown[],
        esc: (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string),
        dateOf,
        dm: (dn: number) => {
          const d = dateOf(dn);
          return `${d.getDate()}/${d.getMonth() + 1}`;
        },
        iso: (dn: number) => toIso(dateOf(dn)),
        /** Việc của hôm nay, theo hình dạng mà mã cảnh mong đợi. */
        loadTasks: () =>
          store
            .getState()
            .data.tasks.filter((t) => t.date === td && (t.status === 'scheduled' || t.status === 'done'))
            .map((t) => ({ id: t.id, t: t.title, p: t.labelId, d: t.duration, b: 'today', dn: BASE, s: t.start, ...(t.status === 'done' ? { fin: 1 } : {}) })),
        saveTasks: (arr: Array<{ id?: string; fin?: number }>) => {
          if (today() !== td) return;
          const s = store.getState();
          writing = true;
          try {
            arr.forEach((it) => {
              if (!it.id) return;
              const cur = s.data.tasks.find((t) => t.id === it.id);
              if (cur && (cur.status === 'done') !== !!it.fin) {
                s.patchTask(it.id, { status: it.fin ? 'done' : 'scheduled' }, it.fin ? 'Một bông hoa vừa nở!' : 'Đã mở lại việc');
              }
            });
          } finally {
            writing = false;
          }
          lastSig = signature(store.getState().data, td);
        },
        loadHabits: () => store.getState().data.habits.map((h) => ({ id: h.id, n: h.name, p: h.labelId, sk: streak(h, td), log: Object.fromEntries(Object.keys(h.log).map((k) => [k, 1])) })),
        /** chuỗi ngày hiện tại của một thói quen, đọc lại từ kho sau mỗi lần tưới */
        streakOf: (id: string) => {
          const h = store.getState().data.habits.find((x) => x.id === id);
          return h ? streak(h, td) : 0;
        },
        stageOf: bushStage,
        bushLabel,
        saveHabits: (all: Array<{ id: string; log: Record<string, number> }>) => {
          if (today() !== td) return;
          const s = store.getState();
          writing = true;
          try {
            all.forEach((h) => {
              const cur = s.data.habits.find((x) => x.id === h.id);
              if (cur && !!cur.log[td] !== !!h.log[td]) toggleHabitDay(h.id, td, td); // qua change: có Hoàn tác
            });
          } finally {
            writing = false;
          }
          lastSig = signature(store.getState().data, td);
        },
      },
    };

    root.innerHTML = TODAY_MARKUP;
    const dispose = mountToday(host);

    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.focus .btn.w')) {
        const name = root.querySelector('#fn')?.textContent ?? '';
        const kind = root.querySelector('#fk')?.textContent ?? '';
        if (kind === 'Gieo hạt đầu tiên') nav('/hop-viec?n=today');
        else if (kind === 'Tuyệt vời') nav('/nhat-ky');
        else nav(!name ? '/tap-trung' : `/tap-trung?task=${encodeURIComponent(name)}`);
      } else if (t.closest('.addb')) nav('/hop-viec?n=1');
      else if (t.closest('.day-replan-trigger')) setReplanning(true);
    };
    root.addEventListener('click', onClick);

    // dữ liệu đổi từ bên ngoài (ví dụ Ctrl+Z): dựng lại cảnh; thay đổi do chính cảnh ghi thì bỏ qua
    const unsub = store.subscribe((s) => {
      if (writing) return;
      const sig = signature(s.data, td);
      if (sig === lastSig) return;
      lastSig = sig;
      setVersion((v) => v + 1);
    });

    return () => {
      unsub();
      root.removeEventListener('click', onClick);
      dispose();
      root.innerHTML = '';
    };
  }, [version, nav, name, td]);

  return <><div className="pg-today" ref={rootRef} />{week.visible && <WeekCard summary={week.summary} onDismiss={week.dismiss} />}{replanning && <ReplanDialog date={td} onClose={() => setReplanning(false)} />}</>;
}
