import { useMemo } from 'react';
import { mondayOf, streak, weekCount, weekStates, type DayState } from '../../lib/habits';
import type { Habit, Label } from '../../store/types';
import { Check, colorVar, dm, Flame, WL } from './parts';

const STATE_TEXT: Record<DayState, string> = {
  done: 'đã làm (bấm để bỏ)',
  rest: 'nghỉ hợp lệ (bấm để tick)',
  miss: 'chưa làm (bấm để tick)',
  future: 'chưa tới',
};
const CLS: Record<DayState, string> = { done: 'd', rest: 'r', miss: 'm', future: 'f' };

interface Props {
  habit: Habit;
  label: Label;
  today: string;
  selected: boolean;
  onSelect: (id: string) => void;
  /** bật hoặc tắt một ngày (hôm nay hoặc đã qua) */
  onToggle: (id: string, date: string) => void;
}

/** Một hàng thói quen: tick hôm nay, tên và tiến độ tuần, bảy ô tuần để tick bù, chuỗi ngày. */
export function HabitRow({ habit: h, label, today, selected, onSelect, onToggle }: Props) {
  const cells = useMemo(() => weekStates(h, mondayOf(today), today), [h, today]);
  const s = useMemo(() => streak(h, today), [h, today]);
  const on = !!h.log[today];
  const wn = weekCount(h, today);
  const ok = wn >= h.perWeek;
  return (
    <div className={'hr' + (on ? ' done' : '') + (selected ? ' sel' : '')} style={colorVar(label.color)} data-id={h.id} onClick={() => onSelect(h.id)}>
      <button
        type="button"
        className="ck"
        aria-pressed={on}
        aria-label={(on ? 'Bỏ đánh dấu ' : 'Đánh dấu đã làm ') + h.name}
        onClick={(e) => {
          e.stopPropagation();
          onToggle(h.id, today);
        }}
      >
        <Check />
      </button>
      <div style={{ minWidth: 0 }}>
        <div className="nm">
          <button type="button" className="nmb" data-nm={h.id} aria-current={selected ? 'true' : undefined} onClick={() => onSelect(h.id)}>
            {h.name}
          </button>
          <span className={'wkc' + (ok ? ' ok' : '')} title="Tiến độ tuần này">
            {wn}/{h.perWeek}
            {ok ? ' ✓' : ''}
          </span>
        </div>
        <div className="mt">
          {label.name}
          <em>·</em>
          {h.perWeek} lần/tuần
          {h.at && (
            <>
              <em>·</em>
              {h.at}
            </>
          )}
        </div>
      </div>
      <div className="wk7" role="group" aria-label={`Tuần này, ${h.name}`}>
        {cells.map((c, i) => {
          const title = `${WL[i]} ${dm(c.date)}: ${STATE_TEXT[c.state]}`;
          if (c.state === 'future') return <b key={c.date} className="f" title={title} />;
          return (
            <button
              key={c.date}
              type="button"
              className={CLS[c.state] + (c.isToday ? ' t' : '')}
              title={title}
              aria-label={`${h.name}, ${title}`}
              aria-pressed={c.state === 'done'}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(h.id, c.date);
              }}
            />
          );
        })}
      </div>
      <div className="sk" title="Chuỗi hiện tại">
        <Flame dim={s === 0} />
        {s} <small>ngày</small>
      </div>
    </div>
  );
}
