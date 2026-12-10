import { dueIsSoon } from '../../lib/due';
import { diffDays, fmtDateShort, fmtDuration, fmtDurationShort, type IsoDate } from '../../lib/time';
import type { Label, Task } from '../../store/types';

interface Props {
  tasks: Task[];
  today: IsoDate;
  /** Ngày đích ưu tiên dựa theo màn hình đang mở (Ngày -> selDay; 7 ngày -> hôm nay hoặc đầu tuần đang xem). */
  preferredDate: IsoDate;
  labelOf: (id: string) => Label;
  pendingId: string | null;
  onSchedule: (t: Task, date: IsoDate) => void;
  onEdit: (id: string) => void;
}

/**
 * Khay "Chưa xếp giờ":
 * - Nghỉ: hiện thời lượng gọn (1g, 15p) ở mép phải để tên việc thoáng.
 * - Rê chuột / focus: hiện nút "Xếp giờ" mở thẳng hộp thoại chọn ngày giờ (hoặc kéo-thả trực tiếp sang lưới).
 */
export function Tray({ tasks, today, preferredDate, labelOf, pendingId, onSchedule, onEdit }: Props) {
  if (!tasks.length) return <p className="tray-empty">Mọi việc đã có giờ. Tuyệt!</p>;

  return (
    <div className="tris" data-tray>
      {tasks.map((t) => {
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
        const dueText = loose
          ? t.date === today
            ? 'Hôm nay'
            : fmtDateShort(t.date as string, today)
          : dueIsSoon(t.due, today)
            ? dueFull
            : null;
        const targetDate: IsoDate = loose && t.date && t.date >= today ? t.date : preferredDate >= today ? preferredDate : today;

        return (
          <div
            key={t.id}
            className={'tri' + (pendingId === t.id ? ' pend' : '')}
            data-tid={t.id}
            title={[t.title, labelOf(t.labelId).name, fmtDuration(t.duration), dueFull].filter(Boolean).join(' · ')}
            style={{ ['--c' as string]: labelOf(t.labelId).color }}
          >
            <div className="tri-row">
              <div className="nm">
                <button type="button" className="tt" aria-label={`Sửa “${t.title}”`} onClick={() => onEdit(t.id)}>
                  {t.title}
                </button>
                {dueText && (
                  <span className="due">
                    <span className={left !== null && left <= 0 ? 'hot' : undefined}>{dueText}</span>
                  </span>
                )}
              </div>
              {pendingId !== t.id && (
                <div className="tracts">
                  <span className="tri-dur" aria-hidden="true">
                    {fmtDurationShort(t.duration)}
                  </span>
                  <button
                    type="button"
                    className="qput"
                    aria-label={`Xếp giờ cho “${t.title}”`}
                    onClick={() => onSchedule(t, targetDate)}
                  >
                    Xếp giờ
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
