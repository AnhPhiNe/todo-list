import { hexA } from '../../lib/color';
import type { Laid } from '../../lib/calendar';
import { fmtClock, fmtDuration } from '../../lib/time';
import type { Label } from '../../store/types';

export interface EventBlockProps {
  e: Laid;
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
}

const GRID_START = 360;

/** Một khối việc trên lịch. */
export function EventBlock({ e, hh, big, label, past, missed, live, clash, dragging, preview, selected, fresh, settle, onFocus, onToggleDone, onOpen }: EventBlockProps) {
  const sh = big ? e.duration < 60 : e.duration <= 30;
  const ov = e.lanes > 1;
  const c = label.color;
  const top = ((e.start - GRID_START) / 60) * hh;
  const h = Math.max(30, (e.duration / 60) * hh - 2);
  const gap = ov ? 3 : 0;
  const tight = !sh && (e.duration / 60) * hh - 2 < 52;
  const t1 = fmtClock(e.start);
  const t2 = fmtClock(e.start + e.duration);

  const cls = ['ev', past && 'done', missed && 'miss', live && 'live', sh && 'sh', ov && 'ov', clash && 'cf', tight && 'tight', dragging && 'drag', preview && 'prev', selected && 'sel', fresh && 'fresh', settle && 'settle']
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
  if (sh && big) {
    body = (
      <>
        <div className="et">
          <b className="ts">
            {t1} – {t2}
          </b>
          <span className="tnm">{e.title}</span>
          {clashBadge}
          <span className="cat">
            <i />
            {label.name}
          </span>
          {liveBadge}
        </div>
        <div className="dacts">
          {quick}
          <span className="dur">{fmtDuration(e.duration)}</span>
        </div>
      </>
    );
  } else if (sh) {
    body = (
      <div className="et">
        <b className="ts">{t1}</b>
        <span className="et-tx">{e.title}</span>
      </div>
    );
  } else if (big) {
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
            <>
              <span className="t2">
                <i>–</i>
                {t2}
              </span>
              <span className="du">{fmtDuration(e.duration)}</span>
              <span className="pj">
                <i className="pd" style={{ background: c }} />
                {label.name}
              </span>
            </>
          )}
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
        {/* khối từ 1 giờ trở xuống: giờ đã nằm trên trục giờ, tooltip và tên đọc vẫn có đủ */}
        {e.duration > 60 && (
          <div className="tm">
            <b>{t1}</b>
            {!ov && (
              <span className="t2">
                <i>–</i>
                {t2}
              </span>
            )}
          </div>
        )}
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
      title={`${e.title} · ${t1} – ${t2} · ${fmtDuration(e.duration)}${clash ? ' · Trùng giờ' : ''}`}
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
