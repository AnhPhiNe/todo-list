import { hexA } from '../../lib/color';
import { GRID_START, type Laid } from '../../lib/calendar';
import { fmtClock, fmtEndClock } from '../../lib/time';
import type { Label, Task } from '../../store/types';

export interface EventBlockProps {
  e: Laid;
  task?: Task;
  hh: number;
  big: boolean;
  label: Label;
  past: boolean;
  /** đã qua giờ nhưng chưa đánh dấu xong */
  missed: boolean;
  live: boolean;
  clash: boolean;
  dragging: boolean;
  preview: boolean;
  selected: boolean;
  /** vừa thêm vào lịch: mọc lên rồi highlight vàng nhạt mờ dần */
  fresh?: boolean;
  /** vừa đánh dấu xong: thu lại 180ms */
  settle?: boolean;
  onFocus: (e: Laid) => void;
  onToggleDone: (e: Laid) => void;
  onOpen: (e: Laid) => void;
  onHover?: (e: Laid | null, el?: HTMLElement, clash?: boolean) => void;
}

/** Một khối việc trên lịch. */
export function EventBlock({
  e,
  task,
  hh,
  big,
  label,
  past,
  missed,
  live,
  clash,
  dragging,
  preview,
  selected,
  fresh,
  settle,
  onFocus,
  onToggleDone,
  onOpen,
  onHover,
}: EventBlockProps) {
  const ov = e.lanes > 1;
  const c = label.color;
  const top = ((e.start - GRID_START) / 60) * hh;
  const h = Math.max(big ? 38 : 34, (e.duration / 60) * hh - 2);
  const sh = h < 46;
  const gap = ov ? 3 : 0;
  const tight = !sh && h < 64;
  const t1 = fmtClock(e.start);
  const t2 = fmtEndClock(e.start + e.duration);

  const subs = task?.subtasks ?? [];
  const subDone = subs.filter((s) => s.done).length;
  const hasLinks = Boolean(task?.links?.length);
  const hasNote = Boolean(task?.note?.trim());
  const isRepeat = Boolean(task?.repeatSeriesId);

  const metaIcons =
    subs.length > 0 || hasLinks || isRepeat || hasNote ? (
      <span className="ev-ics" aria-hidden="true">
        {subs.length > 0 && (
          <span className="ev-ic-sub">
            ☑ {subDone}/{subs.length}
          </span>
        )}
        {hasLinks && <span className="ev-ic" title="Có đường dẫn đính kèm">🔗</span>}
        {!hasLinks && hasNote && <span className="ev-ic" title="Có ghi chú">✎</span>}
        {isRepeat && <span className="ev-ic" title="Việc lặp lại">↻</span>}
      </span>
    ) : null;

  const cls = [
    'ev',
    past && 'done',
    missed && 'miss',
    live && 'live',
    sh && 'sh',
    ov && 'ov',
    clash && 'cf',
    tight && 'tight',
    dragging && 'drag',
    preview && 'prev',
    selected && 'sel',
    fresh && 'fresh',
    settle && 'settle',
  ]
    .filter(Boolean)
    .join(' ');

  const style = {
    top,
    ['--h' as string]: `${h}px`,
    height: 'var(--h)',
    left: `calc(${e.lane} * 100% / ${e.lanes} + 3px)`,
    width: `calc(100% / ${e.lanes} - ${6 + gap}px)`,
    ['--c' as string]: c,
    ['--cb' as string]: hexA(c, big ? 0.38 : 0.34),
    ['--cb2' as string]: hexA(c, big ? 0.22 : 0.2),
  } as React.CSSProperties;

  const quick = big && !ov && (
    <>
      <button
        type="button"
        className="dqa"
        title="Mở phiên tập trung"
        onClick={(ev) => {
          ev.stopPropagation();
          onFocus(e);
        }}
      >
        <svg viewBox="0 0 10 10">
          <path d="M2 1l7 4-7 4z" />
        </svg>
        Tập trung
      </button>
      <button
        type="button"
        className="dqa ic chk"
        title={e.done ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}
        aria-label={e.done ? 'Đánh dấu chưa xong' : 'Đánh dấu đã xong'}
        onClick={(ev) => {
          ev.stopPropagation();
          onToggleDone(e);
        }}
      >
        <svg viewBox="0 0 24 24">
          <path d="M5 12l5 5 9-10" />
        </svg>
      </button>
    </>
  );
  const liveBadge = live ? <span className="liveb">Đang diễn ra</span> : null;
  const clashBadge =
    big && clash ? (
      <span className="cfb" aria-hidden="true">
        ! Trùng giờ
      </span>
    ) : null;

  let body: React.ReactNode;
  if (big) {
    body = (
      <>
        <div className="et">
          <span className="tnm">{e.title}</span>
          {clashBadge}
          {liveBadge}
        </div>
        <div className="tm">
          <b>{t1}</b>
          {!ov && (
            <span className="t2">
              <i>–</i>
              {t2}
            </span>
          )}
          {metaIcons}
        </div>
        <div className="dacts">{quick}</div>
      </>
    );
  } else {
    body = (
      <>
        <div className="et">
          <span className="et-tx">{e.title}</span>
        </div>
        <div className="tm">
          <b>{t1}</b>
          {!ov && (
            <span className="t2">
              <i>–</i>
              {t2}
            </span>
          )}
          {!ov && h >= 58 && metaIcons}
        </div>
      </>
    );
  }

  return (
    <div
      className={cls}
      data-id={e.id}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`${e.title}, ${t1} đến ${t2}${clash ? ', đang trùng giờ' : ''}${e.done ? ', đã xong' : missed ? ', chưa xong' : ''}. Nhấn Enter để xem chi tiết, E để sửa`}
      onMouseEnter={
        onHover
          ? (ev) => {
              onHover(e, ev.currentTarget, clash);
            }
          : undefined
      }
      onMouseLeave={onHover ? () => onHover(null) : undefined}
      onKeyDown={(ev) => {
        if (ev.target === ev.currentTarget && (ev.key === 'Enter' || ev.key === ' ')) {
          ev.preventDefault();
          onOpen(e);
        }
      }}
    >
      {body}
      <i className="rz" aria-hidden="true" title="Kéo để đổi thời lượng" />
    </div>
  );
}
