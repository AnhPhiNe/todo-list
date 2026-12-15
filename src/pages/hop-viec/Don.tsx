import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/Button';
import { busyEventsOn, eventsOf, nextFreeStart } from '../../lib/calendar';
import { useGoogleBusy } from '../../lib/googleCalendar';
import { ageDays, dayWord, donOrder, isOverdue, STALE_DAYS, tonightSlots } from '../../lib/hopViec';
import { useDragMove } from '../../lib/useDragMove';
import { addDays, fmtClock, fmtDuration } from '../../lib/time';
import { doneTask, laterTask, restoreTasks } from '../../store/hopViec';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { HI, type HIconName } from './icons';
import type { Hop } from './useHop';

type Act = 'lam' | 'xep' | 'mai' | 'sau' | 'xong' | 'xoa' | 'bo';
const DRAG_AT = 60;
const EXIT_STYLE: Record<string, string> = {
  sau: 'translate(-130%,20px) rotate(-14deg)',
  xong: 'translate(130%,20px) rotate(14deg)',
  lam: 'translate(0,-120%)',
  bo: 'translate(60%,0) rotate(6deg)',
};

/** Dọn Hộp việc: mỗi lần một việc, một quyết định. Kéo thẻ (trái Để sau, phải Xong, lên Làm ngay) hoặc phím 1 đến 6 và →. */
export function Don({ h, onFocusTask }: { h: Hop; onFocusTask: (t: Task) => void }) {
  const { today, now } = h;
  const tasksAll = useStore((s) => s.data.tasks);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const busy = useGoogleBusy();
  const init = useMemo(() => {
    const q = donOrder(h.pending, today);
    return { q: q.map((t) => t.id), before: q.map((t) => ({ ...t })) };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  const [log, setLog] = useState({ lam: 0, xep: 0, mai: 0, sau: 0, xong: 0, xoa: 0, bo: 0 });
  const [leave, setLeave] = useState<string | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const card = useRef<HTMLElement>(null);
  const [dir, setDir] = useState<'sau' | 'xong' | 'lam' | ''>('');

  // bỏ qua việc không còn trong Hộp việc (đồng bộ, đã xử lý ở nơi khác)
  const idx = (() => {
    let k = i;
    while (k < init.q.length) {
      const t = tasksAll.find((x) => x.id === init.q[k]);
      if (t && (t.status === 'inbox' || (t.status === 'scheduled' && t.start === undefined))) break;
      k++;
    }
    return k;
  })();
  const t = idx < init.q.length ? tasksAll.find((x) => x.id === init.q[idx]) : undefined;
  const dayEvs = (date: string, ignore?: string) => [...eventsOf(tasksAll.filter((x) => x.id !== ignore), date), ...busyEventsOn(busy, date)];
  const slot = t ? tonightSlots(dayEvs(today, t.id), now + 10, t.duration, undefined, 1)[0] : undefined;
  const maiStart = t ? (nextFreeStart(dayEvs(addDays(today, 1), t.id), 540, t.duration) ?? 540) : 540;

  const drag = useDragMove<string>({
    onStart: () => setDir(''),
    onMove: (_, p) => {
      const dx = p.x - start.current.x;
      const dy = Math.min(0, p.y - start.current.y);
      setDir(dx < -DRAG_AT ? 'sau' : dx > DRAG_AT ? 'xong' : dy < -DRAG_AT ? 'lam' : '');
    },
    onDrop: (_, p) => {
      const dx = p.x - start.current.x;
      const dy = Math.min(0, p.y - start.current.y);
      const k = dx < -DRAG_AT ? 'sau' : dx > DRAG_AT ? 'xong' : dy < -DRAG_AT ? 'lam' : '';
      setDir('');
      if (k) go(k);
    },
    onCancel: () => setDir(''),
  });

  const advance = (k: Act) => {
    setLog((l) => ({ ...l, [k]: l[k] + 1 }));
    setI(idx + 1);
    setLeave(null);
  };
  function go(k: Act) {
    if (!t) return;
    const run = () => {
      if (k === 'lam') {
        advance(k);
        onFocusTask(t);
        return;
      }
      if (k === 'xep' && slot !== undefined) patchTask(t.id, { status: 'scheduled', date: today, start: slot }, `Đã xếp vào Hôm nay ${fmtClock(slot)}`);
      if (k === 'mai') patchTask(t.id, { status: 'scheduled', date: addDays(today, 1), start: maiStart }, `Đã xếp vào Mai ${fmtClock(maiStart)}`);
      if (k === 'sau') laterTask(t);
      if (k === 'xong') doneTask(t);
      if (k === 'xoa') removeTask(t.id);
      advance(k);
    };
    if (k === 'xep' && slot === undefined) return;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce && card.current) {
      setLeave(k);
      setTimeout(run, 260);
    } else run();
  }

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || (el && /INPUT|TEXTAREA/.test(el.tagName)) || document.querySelector('[aria-modal="true"]')) return;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        h.setView('list');
        return;
      }
      const map: Record<string, Act> = { 1: 'lam', 2: 'xep', 3: 'mai', 4: 'sau', 5: 'xong', 6: 'xoa', ArrowRight: 'bo' };
      const k = map[e.key];
      if (!k || leave) return;
      e.preventDefault();
      go(k);
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  });

  const total = init.q.length;
  if (!t) {
    const L = log;
    const parts: Array<[HIconName, number, string]> = ([['cal', L.xep + L.mai, 'vào Lịch'], ['check', L.xong, 'xong'], ['play', L.lam, 'làm ngay'], ['later', L.sau, 'để sau'], ['trash', L.xoa, 'đã xóa'], ['next', L.bo, 'để lại']] as Array<[HIconName, number, string]>).filter(([, n]) => n);
    const left = h.pending.length;
    return (
      <div className="hv-dend">
        <p className="hv-kick">Lượt dọn xong · {total} việc</p>
        <h3>Mặt hồ gọn hơn rồi.</h3>
        <p className="hv-tally">
          {parts.map(([ic, n, s]) => (
            <span key={s}>
              <HI name={ic} size={16} />
              <b>{n}</b> {s}
            </span>
          ))}
        </p>
        <p className="hv-q">{left ? `Còn ${left} việc đang chờ trong Hộp việc.` : 'Hộp việc không còn việc nào đang chờ.'}</p>
        <div className="hv-dend-acts">
          <Button variant="primary" onClick={() => h.setView('list')}>Về danh sách</Button>
          <Button variant="quiet" icon="back" onClick={() => { restoreTasks(init.before, init.q, 'Đã hoàn tác cả lượt dọn'); h.setView('list'); }}>Hoàn tác cả lượt</Button>
        </div>
      </div>
    );
  }
  const age = ageDays(t, today);
  const label = h.data.labels.find((l) => l.id === t.labelId);
  const over = isOverdue(t, today, now);
  const acts: Array<[HIconName, Act, string, string, boolean?]> = [
    ['play', 'lam', 'Làm ngay', '1'],
    ['cal', 'xep', slot !== undefined ? `Tối nay ${fmtClock(slot)}` : 'Hết chỗ tối nay', '2'],
    ['sun', 'mai', `Mai ${fmtClock(maiStart)}`, '3'],
    ['later', 'sau', 'Để sau', '4'],
    ['check', 'xong', 'Xong rồi', '5'],
    ['trash', 'xoa', 'Xóa', '6', true],
  ];
  const dragging = drag.drag;
  const tf = leave ? EXIT_STYLE[leave] ?? 'translate(0,40px) scale(.92)' : dragging ? `translate(${dragging.point.x - start.current.x}px,${Math.min(0, dragging.point.y - start.current.y)}px) rotate(${(dragging.point.x - start.current.x) / 18}deg)` : undefined;
  return (
    <div className="hv-don">
      <div className="hv-don-top">
        <span className="hv-don-k">Dọn Hộp việc</span>
        <span className="hv-dots" aria-hidden="true">
          {init.q.slice(0, 24).map((_, k) => (
            <i key={k} className={k < idx ? 'p' : k === idx ? 'c' : ''} />
          ))}
        </span>
        <span aria-label={`Việc thứ ${idx + 1} trên ${total}`}>{idx + 1}/{total}</span>
        <button type="button" className="hv-link" onClick={() => h.setView('list')}>Dừng</button>
      </div>
      <article
        ref={card}
        className={'hv-dcard' + (dragging ? ' dragging' : '') + (leave ? ' leaving' : '')}
        data-dir={dir}
        tabIndex={0}
        aria-describedby="hv-dhint"
        style={{ ['--c' as string]: label?.color, transform: tf, opacity: leave ? 0 : undefined }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button') || leave) return;
          start.current = { x: e.clientX, y: e.clientY };
          drag.begin(e, t.id);
        }}
      >
        <span className="hv-hint L" aria-hidden="true"><HI name="later" />Để sau</span>
        <span className="hv-hint R" aria-hidden="true"><HI name="check" />Xong rồi</span>
        <span className="hv-hint U" aria-hidden="true"><HI name="play" />Làm ngay</span>
        <div className="hv-meta">
          <span className="hv-lab"><i style={{ background: label?.color }} />{label?.name ?? 'Chưa có nhãn'}</span>
          <span className="hv-dm">{fmtDuration(t.duration)}</span>
          {t.due && <span className={'hv-due' + (over ? ' bad' : '')}>{over ? 'Quá hạn' : 'Hạn'} {dayWord(t.due, today)}</span>}
          {t.urgent && <span className="hv-hot">Gấp</span>}
          {age > STALE_DAYS && <span className="hv-stale">đã {age} ngày</span>}
        </div>
        <h3>{t.title}</h3>
        {t.note && <p className="hv-q">{t.note}</p>}
        <p className="hv-ask">{age > STALE_DAYS ? `Nằm đây ${age} ngày rồi. Mình làm gì với nó?` : 'Mình làm gì với việc này?'}</p>
      </article>
      <p className="hv-q" id="hv-dhint">{h.mobile ? 'Vuốt: trái để sau · phải xong' : 'Kéo thẻ: trái để sau · phải xong rồi · lên làm ngay'}</p>
      <div className="hv-dacts">
        {acts.map(([ic, k, name, key, bad]) => (
          <button key={k} type="button" className={(k === 'lam' ? 'main ' : '') + (bad ? 'bad' : '')} disabled={k === 'xep' && slot === undefined} onClick={() => go(k)} aria-keyshortcuts={key}>
            <span className="orb"><HI name={ic} size={22} /></span>
            <span>{name}</span>
            <kbd>{key}</kbd>
          </button>
        ))}
      </div>
      <button type="button" className="hv-link skip" onClick={() => go('bo')} aria-keyshortcuts="ArrowRight">
        Bỏ qua, tính sau <HI name="next" size={16} />
      </button>
    </div>
  );
}
