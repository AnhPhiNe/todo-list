import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { dueInfo } from '../lib/due';
import { diffDays, fmtDuration } from '../lib/time';
import { useAssistant } from '../store/assistant';
import type { Label, Task } from '../store/types';

export type CardAction = 'today' | 'later' | 'sched' | 'gone';

const DIR: Record<CardAction, [number, number]> = { today: [1, 0], later: [-1, 0], sched: [0, -1], gone: [0, 1] };
const STAMP: Record<CardAction, [string, string]> = {
  today: ['Hôm nay', '#9BF0C6'],
  later: ['Để sau', '#C9D6FF'],
  sched: ['Lên lịch', '#FFD27A'],
  gone: ['Xóa', '#FFB4A4'],
};

function pick(dx: number, dy: number): CardAction | null {
  if (Math.abs(dx) < 110 && Math.abs(dy) < 90) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'today' : 'later') : dy < 0 ? 'sched' : 'gone';
}

function Seed({ color, dry }: { color: string; dry: boolean }) {
  return dry ? (
    <svg viewBox="0 0 28 28">
      <path d="M14 25c-5 0-8-3.5-8-8s4-9 8-11c4 2 8 6.5 8 11s-3 8-8 8z" fill="#9C8466" />
      <path d="M12 9l2 4-1.5 3 2 4" stroke="#6E5A43" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 28 28">
      <path d="M14 25c-5 0-8-3.5-8-8s4-9 8-11c4 2 8 6.5 8 11s-3 8-8 8z" fill={color} />
      <path d="M11 13c1-2 2-3 3-3.5" stroke="rgba(255,255,255,.55)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M14 6c0-3 2-4.5 5-4.5 0 3-2 4.5-5 4.5z" fill="#9BE07A" />
    </svg>
  );
}

interface Props {
  tasks: Task[];
  today: string;
  labelOf: (id: string) => Label;
  hint: (t: Task) => string;
  onAct: (t: Task, a: CardAction) => void;
  onEdit: (id: string) => void;
  /** tổng số việc lúc bắt đầu phiên phân loại, để hiện tiến độ */
  total: number;
  summary: string;
}

/** Chế độ "Từng việc": mỗi lần một thẻ, vuốt hoặc dùng phím mũi tên để phân loại. */
export function InboxCards({ tasks, today, labelOf, hint, onAct, onEdit, total, summary }: Props) {
  const top = tasks[0];
  const ref = useRef<HTMLDivElement>(null);
  const stampRef = useRef<HTMLSpanElement>(null);
  const [hot, setHot] = useState<CardAction | null>(null);
  const busy = useRef(false);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);

  const fly = (a: CardAction) => {
    const c = ref.current;
    if (!c || !top || busy.current) return;
    busy.current = true;
    const v = DIR[a];
    c.style.transition = 'transform .5s cubic-bezier(.3,.6,.3,1),opacity .45s';
    c.style.transform = `translate(${v[0] * 620}px,${v[1] * 420}px) rotate(${v[0] * 18}deg)`;
    c.style.opacity = '0';
    setHot(a);
    setTimeout(() => setHot(null), 400);
    setTimeout(() => {
      busy.current = false;
      onAct(top, a);
    }, 360);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !el ||
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.isContentEditable ||
        Boolean(document.querySelector('[aria-modal="true"]')) ||
        useAssistant.getState().panelOpen
      )
        return;
      const map: Record<string, CardAction> = { ArrowRight: 'today', ArrowLeft: 'later', ArrowUp: 'sched', ArrowDown: 'gone' };
      if (map[e.key]) {
        e.preventDefault();
        fly(map[e.key]);
      } else if (e.key.toLowerCase() === 'e' && top && !busy.current) {
        e.preventDefault();
        onEdit(top.id);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const done = Math.max(0, total - tasks.length);
  const deck = tasks.slice(0, 3);

  return (
    <section className={'mode mb' + (!tasks.length ? ' done' : '')} aria-label="Phân loại từng việc">
      <div className="prog">
        <span>
          {done}/{total || tasks.length}
        </span>
        <div className="bar">
          <i style={{ width: `${total ? (done / total) * 100 : 100}%` }} />
        </div>
      </div>
      <div className="arena">
        <div className="deck">
          {[...deck].reverse().map((t, i, a) => {
            const k = a.length - 1 - i;
            const lb = labelOf(t.labelId);
            const dry = diffDays(today, t.createdAt) >= 7;
            const di = dueInfo(t.due, t.dueTime, today);
            const isTop = k === 0;
            return (
              <div
                key={t.id}
                ref={isTop ? ref : undefined}
                className={'tc ' + (isTop ? 'top' : 'n' + k)}
                style={{ zIndex: 3 - k, ['--c' as string]: lb.color }}
                onPointerDown={
                  isTop
                    ? (e) => {
                        drag.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
                        e.currentTarget.setPointerCapture(e.pointerId);
                        e.currentTarget.classList.add('drag');
                      }
                    : undefined
                }
                onPointerMove={
                  isTop
                    ? (e) => {
                        const d = drag.current;
                        if (!d) return;
                        d.dx = e.clientX - d.x;
                        d.dy = e.clientY - d.y;
                        e.currentTarget.style.transform = `translate(${d.dx}px,${d.dy}px) rotate(${d.dx / 22}deg)`;
                        const a2 = pick(d.dx, d.dy);
                        setHot(a2);
                        const st = stampRef.current;
                        if (st) {
                          st.textContent = a2 ? STAMP[a2][0] : '';
                          st.style.color = a2 ? STAMP[a2][1] : '';
                          st.style.opacity = a2 ? '1' : '0';
                        }
                      }
                    : undefined
                }
                onPointerCancel={
                  isTop
                    ? (e) => {
                        drag.current = null;
                        e.currentTarget.classList.remove('drag');
                        e.currentTarget.style.transform = '';
                        setHot(null);
                        if (stampRef.current) stampRef.current.style.opacity = '0';
                      }
                    : undefined
                }
                onPointerUp={
                  isTop
                    ? (e) => {
                        const d = drag.current;
                        drag.current = null;
                        if (!d) return;
                        e.currentTarget.classList.remove('drag');
                        const a2 = pick(d.dx, d.dy);
                        setHot(null);
                        if (a2) fly(a2);
                        else {
                          e.currentTarget.style.transform = '';
                          if (stampRef.current) stampRef.current.style.opacity = '0';
                        }
                      }
                    : undefined
                }
              >
                <span className="stamp" ref={isTop ? stampRef : undefined} />
                <div className="tp">
                  <span className="seed" style={{ width: 24, height: 24 }}>
                    <Seed color={lb.color} dry={dry} />
                  </span>
                  {lb.name}
                  {dry && <span className="age">{diffDays(today, t.createdAt)} ngày</span>}
                </div>
                <h2>
                  {t.title}
                  {t.urgent && <span className="gap" style={{ fontSize: '.5em' }}> Gấp</span>}
                </h2>
                <div className="mt">
                  {fmtDuration(t.duration)}
                  {di && (
                    <>
                      <em className="sp">·</em>
                      <span className={di.level}>{di.text}</span>
                    </>
                  )}
                </div>
                <div className="hint">
                  <Icon name="spark" size={16} />
                  <span>{hint(t)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="empty">
          <EmptyState
            art="inbox"
            as="h2"
            title="Hộp việc trống trơn"
            description={summary || 'Mọi hạt giống đã có chỗ. Đầu óc nhẹ hẳn rồi.'}
            action={
              <Link className="b w" to="/hom-nay">
                Về Hôm nay
              </Link>
            }
          />
        </div>
      </div>
      <div className="bb">
        {(
          [
            ['later', 'Để sau', '←'],
            ['sched', 'Lên lịch', '↑'],
            ['gone', 'Xóa', '↓'],
          ] as const
        ).map(([a, label, key]) => (
          <button key={a} type="button" className={hot === a ? 'hot' : ''} onClick={() => fly(a)}>
            <kbd>{key}</kbd>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => top && onEdit(top.id)} disabled={!top}>
          <kbd>E</kbd>
          Sửa
        </button>
        <button type="button" className={'main' + (hot === 'today' ? ' hot' : '')} onClick={() => fly('today')}>
          Làm hôm nay<kbd>→</kbd>
        </button>
      </div>
    </section>
  );
}
