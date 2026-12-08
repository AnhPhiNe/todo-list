import { useState } from 'react';
import { dueIsSoon } from '../../lib/due';
import { diffDays, fmtDateShort, fmtDuration, type IsoDate } from '../../lib/time';
import type { Label, Task } from '../../store/types';

interface Props {
  tasks: Task[];
  today: IsoDate;
  labelOf: (id: string) => Label;
  pendingId: string | null;
  onQuickPlace: (t: Task) => void;
  onEdit: (id: string) => void;
}

/** Khay "Chưa xếp giờ": các việc trong Hộp việc, kéo vào lịch hoặc bấm "+ Xếp"; bấm tên việc để sửa. */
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
                : `Hạn ${fmtDateShort(t.due, today)}`;
        // hạn chót chỉ hiện trên dòng khi ≤ 3 ngày hoặc đã trễ; xa hơn nằm trong tooltip
        // khay đã tên "Chưa xếp giờ" nên chỉ ghi ngày đã gắn, không lặp lại chữ đó
        const dueText = loose
          ? t.date === today
            ? 'Hôm nay'
            : fmtDateShort(t.date as string, today)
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
              {/* bấm tên việc để mở Sửa (thay cho nút Sửa riêng); kéo cả dòng vẫn xếp vào lịch */}
              <button type="button" className="tt" aria-label={`Sửa “${t.title}”`} onClick={() => onEdit(t.id)}>
                {t.title}
              </button>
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
                <button type="button" className="qput" title="Đặt vào giờ trống gần nhất" aria-label={`Xếp “${t.title}” vào giờ trống gần nhất`} onClick={() => onQuickPlace(t)}>
                  + Xếp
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
