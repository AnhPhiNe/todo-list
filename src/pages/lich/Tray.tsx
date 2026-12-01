import { useState } from 'react';
import { dueIsSoon } from '../../lib/due';
import { diffDays, fmtDayMonth, fmtDuration, weekday, WEEKDAY_SHORT, type IsoDate } from '../../lib/time';
import type { Label, Task } from '../../store/types';

interface Props {
  tasks: Task[];
  today: IsoDate;
  labelOf: (id: string) => Label;
  pendingId: string | null;
  onQuickPlace: (t: Task) => void;
  onEdit: (id: string) => void;
}

/** Khay "Chưa xếp lịch": các việc trong Hộp việc, kéo vào lịch hoặc bấm "+ Xếp". */
export function Tray({ tasks, today, labelOf, pendingId, onQuickPlace, onEdit }: Props) {
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, 3);
  if (!tasks.length) return <p style={{ fontSize: 13, color: 'var(--tx2)' }}>Mọi việc đã có giờ. Tuyệt!</p>;
  return (
    <div className="tris" data-tray>
      {shown.map((t) => {
        const left = t.due ? diffDays(t.due, today) : null;
        const loose = t.status === 'scheduled' && t.date !== undefined;
        const dueFull =
          t.due === undefined || left === null
            ? null
            : left === 0
              ? 'Hạn hôm nay'
              : left < 0
                ? `Quá hạn ${-left} ngày`
                : `Hạn ${WEEKDAY_SHORT[weekday(t.due)]} ${fmtDayMonth(t.due)}`;
        // hạn chót chỉ hiện trên dòng khi ≤ 3 ngày hoặc đã trễ; xa hơn nằm trong tooltip
        const dueText = loose
          ? `${t.date === today ? 'Hôm nay' : `${WEEKDAY_SHORT[weekday(t.date as string)]} ${fmtDayMonth(t.date as string)}`} · chưa có giờ`
          : dueIsSoon(t.due, today)
            ? dueFull
            : null;
        return (
          <div
            key={t.id}
            className={'tri' + (pendingId === t.id ? ' pend' : '')}
            data-tid={t.id}
            title={[t.title, labelOf(t.labelId).name, fmtDuration(t.duration), dueFull].filter(Boolean).join(' · ')}
            style={{ ['--c' as string]: labelOf(t.labelId).color }}
          >
            <div className="nm">
              <span className="tt">{t.title}</span>
              <span className="due">
                <span className="d">{fmtDuration(t.duration)}</span>
                {dueText && (
                  <>
                    {' · '}
                    <span className={left !== null && left <= 0 ? 'hot' : undefined}>{dueText}</span>
                  </>
                )}
              </span>
            </div>
            {pendingId !== t.id && (
              <div className="tracts">
                <button type="button" className="qput" title="Đặt vào giờ trống gần nhất trong ngày" onClick={() => onQuickPlace(t)}>
                  + Xếp
                </button>
                <button type="button" className="qedit" title="Sửa việc" aria-label={`Sửa “${t.title}”`} onClick={() => onEdit(t.id)}>
                  Sửa
                </button>
              </div>
            )}
          </div>
        );
      })}
      {tasks.length > 3 && (
        <button type="button" className="trmore" onClick={() => setAll((v) => !v)}>
          {all ? 'Thu gọn' : `Xem tất cả ${tasks.length} việc`}
        </button>
      )}
    </div>
  );
}
