import { useRef } from 'react';
import { haptic } from '../../lib/useDragMove';
import { ageDays, dayWord, isOverdue, STALE_DAYS } from '../../lib/hopViec';
import { ACT_FOCUS, ACT_PLAN } from '../../lib/labels';
import { fmtClock, fmtDurationShort, fmtDuration } from '../../lib/time';
import type { Label, Task } from '../../store/types';
import { HI } from './icons';

export interface RowHandlers {
  onDone: (t: Task, from: Element | null) => void;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onMenu: (t: Task) => void;
  onToggleSel: (t: Task) => void;
  onSwipePlan: (t: Task) => void;
}

interface Props extends RowHandlers {
  t: Task;
  label: Label | undefined;
  today: string;
  now: number;
  selecting: boolean;
  selected: boolean;
  cur: boolean;
  fresh: boolean;
  leaving: boolean;
  mobile: boolean;
  onLongPress: (t: Task) => void;
}

const LONG_MS = 450;
const SWIPE_AT = 70;

/** Hàng việc: tick, tên (bấm mở menu), meta, Xếp lịch, Tập trung, ⋯. Mobile: vuốt phải xong, vuốt trái Xếp lịch, giữ 450ms để chọn nhiều. */
export function TaskRow(p: Props) {
  const { t, label, today, now } = p;
  const li = useRef<HTMLLIElement>(null);
  const st = useRef<{ x: number; y: number; swiping: boolean; timer?: ReturnType<typeof setTimeout>; dx: number } | null>(null);
  const suppress = useRef(false);
  const over = isOverdue(t, today, now);
  const age = ageDays(t, today);
  const dueText = t.due ? dayWord(t.due, today) : '';
  const dueClock = t.dueTime !== undefined ? ` ${fmtClock(t.dueTime)}` : '';
  const mini = over ? 'Quá hạn' : t.urgent ? 'Gấp' : t.due ? `Hạn ${dueText}` : t.date ? `Làm ${dayWord(t.date, today)}` : '';

  const down = (e: React.PointerEvent) => {
    if (!p.mobile || e.pointerType === 'mouse' || p.selecting) return;
    if ((e.target as HTMLElement).closest('.hv-acts,.hv-tick,.hv-pick')) return;
    const s = { x: e.clientX, y: e.clientY, swiping: false, dx: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined };
    s.timer = setTimeout(() => {
      if (!s.swiping && st.current === s) {
        suppress.current = true;
        haptic(12);
        p.onLongPress(t);
      }
    }, LONG_MS);
    st.current = s;
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(s.timer);
    if (!s.swiping && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) s.swiping = true;
    if (!s.swiping) return;
    s.dx = dx;
    const el = li.current;
    if (el) {
      el.style.transform = `translateX(${Math.max(-110, Math.min(110, dx))}px)`;
      el.dataset.swipe = dx > SWIPE_AT ? 'done' : dx < -SWIPE_AT ? 'plan' : '';
    }
  };
  const up = () => {
    const s = st.current;
    st.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    const el = li.current;
    if (el) {
      el.style.transform = '';
      el.dataset.swipe = '';
    }
    if (s.swiping) {
      suppress.current = true;
      if (s.dx > SWIPE_AT) {
        haptic(10);
        p.onDone(t, el?.querySelector('.hv-tick') ?? null);
      } else if (s.dx < -SWIPE_AT) {
        haptic(10);
        p.onSwipePlan(t);
      }
    }
  };
  /** Hệ điều hành giành lại cử chỉ (cuộn, hệ thống): trả hàng về chỗ cũ, không làm gì. */
  const cancel = () => {
    const s = st.current;
    st.current = null;
    if (s) clearTimeout(s.timer);
    suppress.current = false;
    const el = li.current;
    if (el) {
      el.style.transform = '';
      el.dataset.swipe = '';
    }
  };
  const click = () => {
    if (suppress.current) {
      suppress.current = false;
      return;
    }
    if (p.selecting) p.onToggleSel(t);
    else p.onMenu(t);
  };

  return (
    <li
      ref={li}
      className={'hv-row' + (p.selected ? ' on' : '') + (p.cur ? ' cur' : '') + (t.pinned ? ' pinned' : '') + (p.fresh ? ' fresh' : '') + (p.leaving ? ' leaving' : '') + (p.selecting ? ' selecting' : '')}
      data-id={t.id}
      style={{ ['--c' as string]: label?.color ?? '#b9b3c6' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onClick={(e) => {
        // điện thoại: chạm chỗ trống của hàng (không phải nút, vòng tick, ô chọn) cũng mở menu việc, như chạm tên
        if (p.mobile && !(e.target as HTMLElement).closest('button,label,input,a')) click();
      }}
    >
      {p.selecting && (
        <label className="hv-pick" title="Chọn">
          <input type="checkbox" checked={p.selected} onChange={() => p.onToggleSel(t)} aria-label={`Chọn ${t.title}`} />
        </label>
      )}
      <button type="button" className="hv-tick" aria-label={`Hoàn thành ${t.title}`} title="Hoàn thành" onClick={(e) => p.onDone(t, e.currentTarget)} />
      <div className="hv-body">
        <button type="button" className="hv-name" onClick={click} onClickCapture={(e) => { if (e.shiftKey) { e.stopPropagation(); e.preventDefault(); p.onToggleSel(t); } }}>
          {t.title}
        </button>
        <div className="hv-meta">
          <span className="hv-lab"><i style={{ background: label?.color }} />{label?.name ?? 'Chưa có nhãn'}</span>
          <span className="hv-dm">{fmtDuration(t.duration)}</span>
          {over && t.due ? <span className="hv-due bad">Quá hạn {dueText}</span> : t.due ? <span className="hv-due">Hạn {dueText}{dueClock}</span> : null}
          {t.urgent && <span className="hv-hot">Gấp</span>}
          {t.date && !t.due && <span>Làm {dayWord(t.date, today)}</span>}
          {t.date && t.due && <span>Làm {dayWord(t.date, today)}</span>}
          {age > STALE_DAYS && <span className="hv-stale">đã {age} ngày</span>}
        </div>
        {(mini || age > STALE_DAYS) && (
          <div className="hv-mini">
            {mini && <span className={over ? 'hv-due bad' : t.urgent ? 'hv-hot' : ''}>{mini}</span>}
            {age > STALE_DAYS && <span className="hv-stale">đã {age} ngày</span>}
          </div>
        )}
      </div>
      <span className="hv-dur" aria-hidden="true">{fmtDurationShort(t.duration)}</span>
      <div className="hv-acts">
        <button type="button" className="hv-act" onClick={() => p.onPlan(t)} title={ACT_PLAN} aria-label={`${ACT_PLAN}: ${t.title}`}>
          <HI name="cal" />
          <span>{ACT_PLAN}</span>
        </button>
        <button type="button" className="hv-act ic" onClick={() => p.onFocus(t)} title={ACT_FOCUS} aria-label={`${ACT_FOCUS} với ${t.title}`}>
          <HI name="play" />
        </button>
        <button type="button" className="hv-act ic" onClick={() => p.onMenu(t)} title="Thêm thao tác" aria-label={`Thêm thao tác cho ${t.title}`}>
          <HI name="more" />
        </button>
      </div>
    </li>
  );
}
