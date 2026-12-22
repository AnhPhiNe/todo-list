import { memo, useMemo } from 'react';
import { streak, weekCount } from '../../lib/habits';
import type { Habit, Label } from '../../store/types';
import { TickBtn } from './s3';

interface Props {
  habit: Habit;
  label: Label;
  today: string;
  selected: boolean;
  onSelect: (id: string) => void;
  /** bật hoặc tắt hôm nay */
  onToggle: (id: string, date: string) => void;
}

/** Một dòng thói quen: vòng tích to + tên (tối đa 2 dòng) + "6/7 tuần này · 07:00"; máy tính thêm "21 ngày" ở bên phải. */
export const HabitRow = memo(function HabitRow({ habit: h, label, today, selected, onSelect, onToggle }: Props) {
  const s = useMemo(() => streak(h, today), [h, today]);
  const on = !!h.log[today];
  const wn = weekCount(h, today);
  return (
    <li>
      <div className={'hrow' + (on ? ' done' : '')} style={{ ['--lc' as string]: label.color }} data-id={h.id} aria-current={selected ? 'true' : undefined}>
        <TickBtn on={on} color={label.color} label={(on ? 'Bỏ đánh dấu ' : 'Đánh dấu đã làm ') + h.name} onClick={() => onToggle(h.id, today)} />
        <button type="button" className="pick1" data-nm={h.id} aria-label={`${h.name}, ${label.name}, ${wn} trên ${h.perWeek} buổi tuần này${h.at ? `, nhắc ${h.at}` : ''}`} onClick={() => onSelect(h.id)}>
          <span className="tx">
            <b>{h.name}</b>
            <small>
              {wn}/{h.perWeek}<span className="d-only"> tuần này</span>{h.at ? ` · ${h.at}` : ''}
            </small>
          </span>
          <span className="streak" title="Chuỗi ngày hiện tại">
            {s} ngày
          </span>
        </button>
      </div>
    </li>
  );
});
