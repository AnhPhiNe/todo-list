import { memo, useRef } from 'react';
import { bietMeo } from '../../ui/MeoNho';
import { haptic } from '../../lib/useDragMove';
import { ageDays, dayWord, isOverdue, STALE_DAYS } from '../../lib/hopViec';
import { ACT_DELETE, ACT_FOCUS, ACT_PLAN } from '../../lib/labels';
import { fmtClock, fmtDuration } from '../../lib/time';
import type { Label, Task } from '../../store/types';
import { HI } from './icons';

export interface RowHandlers {
  onDone: (t: Task, from: Element | null) => void;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onMenu: (t: Task) => void;
  onSua: (t: Task) => void;
  onXoa: (t: Task) => void;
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
  /** máy tính: bắt đầu kéo việc sang Giờ trống hôm nay */
  onKeo?: (e: React.PointerEvent, t: Task) => void;
  nhac?: boolean;
  /** vừa thả xong: lần click ngay sau đó không mở menu */
  vuaKeo?: () => boolean;
}

const LONG_MS = 450;
const SWIPE_AT = 70;

/** Hàng việc: tick, tên (bấm mở menu), hạn, thời lượng; rê chuột hay tới bằng phím mới hiện Xếp, Tập trung, Sửa, Xóa. Máy tính: kéo sang Giờ trống hôm nay. Mobile: vuốt phải xong, vuốt trái Xếp lịch, giữ 450ms để chọn nhiều.
 * Chỉ dựng lại khi chính việc đó đổi: danh sách dài mà dựng lại hết thì máy yếu khựng sau mỗi lần tích. */
export const TaskRow = memo(function TaskRow(p: Props) {
  const { t, label, today, now } = p;
  const li = useRef<HTMLLIElement>(null);
  const st = useRef<{ x: number; y: number; swiping: boolean; timer?: ReturnType<typeof setTimeout>; dx: number } | null>(null);
  const suppress = useRef(false);
  const over = isOverdue(t, today, now);
  const age = ageDays(t, today);
  const dueText = t.due ? dayWord(t.due, today) : '';
  const dueClock = t.dueTime !== undefined ? ` ${fmtClock(t.dueTime)}` : '';
  const mini = over ? `Quá hạn${t.due ? ` ${dueText}` : ''}` : t.urgent && t.pinned ? 'Gấp' : t.due ? `Hạn ${dueText}${dueClock}` : t.date ? `Làm ${dayWord(t.date, today)}` : '';

  const down = (e: React.PointerEvent) => {
    if (!p.mobile && !p.selecting && !(e.target as HTMLElement).closest('.hv-acts,.hv-tick')) p.onKeo?.(e, t);
    suppress.current = false; // vuốt xong điện thoại không gửi click, cờ cũ còn lại sẽ nuốt mất cú chạm này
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
      if (Math.abs(s.dx) > SWIPE_AT) bietMeo('hop-viec-vuot');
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
    if (p.vuaKeo?.()) return;
    if (p.selecting) p.onToggleSel(t);
    else p.onMenu(t);
  };

  return (
    <li
      ref={li}
      className={'hv-row' + (p.selected ? ' on' : '') + (p.cur ? ' cur' : '') + (t.pinned ? ' pinned' : '') + (p.fresh ? ' fresh' : '') + (p.leaving ? ' leaving' : '') + (p.selecting ? ' selecting' : '') + (p.nhac ? ' nhac' : '')}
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
        <span className="sr-only">{label?.name ?? 'Chưa có nhãn'}</span>
        {(mini || age > STALE_DAYS) && (
          <div className="hv-mini">
            {mini && <span className={over ? 'hv-due bad' : mini === 'Gấp' ? 'hv-hot' : ''}>{mini}</span>}
            {!mini && <span className="hv-stale">Chờ {age} ngày</span>}
          </div>
        )}
      </div>
      <span className="hv-dur" aria-hidden="true">{fmtDuration(t.duration)}</span>
      <div className="hv-acts">
        <button type="button" className="hv-act" onClick={() => p.onPlan(t)} title={ACT_PLAN} aria-label={`${ACT_PLAN}: ${t.title}`}>
          <HI name="cal" />
          <span>Xếp</span>
        </button>
        <button type="button" className="hv-act ic" onClick={() => p.onFocus(t)} title={ACT_FOCUS} aria-label={`${ACT_FOCUS} với ${t.title}`}>
          <HI name="play" />
        </button>
        <button type="button" className="hv-act ic" onClick={() => p.onSua(t)} title="Sửa" aria-label={`Sửa ${t.title}`}>
          <HI name="edit" />
        </button>
        <button type="button" className="hv-act ic" onClick={() => p.onXoa(t)} title={ACT_DELETE} aria-label={`${ACT_DELETE} ${t.title}`}>
          <HI name="trash" />
        </button>
      </div>
    </li>
  );
});
