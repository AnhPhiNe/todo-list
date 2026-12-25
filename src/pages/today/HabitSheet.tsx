import { Button, List, Row, Sheet } from '../../ui';
import { Icon } from '../../components/Icon';
import { mondayOf, streak, weekStates } from '../../lib/habits';
import { haptic } from '../../lib/useDragMove';
import { toggleHabitDay } from '../../store/habits';
import { useStore } from '../../store/store';

/**
 * Bảng "Thói quen" ngay trên Hôm nay (mockup ven-ho.js habitList): danh sách thói quen để tưới, chạm là tưới, chạm lại là bỏ
 * (cùng `toggleHabitDay` với phím 1 đến 4, nên có toast Hoàn tác). Thêm hoặc sửa đầy đủ thì mở trang Thói quen (S3 làm form).
 */
export function HabitSheet({ open, onClose, today, onNew, onOpenPage }: { open: boolean; onClose: () => void; today: string; onNew: () => void; onOpenPage: () => void }) {
  const habits = useStore((s) => s.data.habits);
  const labels = useStore((s) => s.data.labels);
  const n = habits.length;
  const count = habits.filter((h) => h.log[today]).length;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Thói quen"
      className="hn-habit-sheet"
      footer={
        <div className="hn-sh-act">
          <Button icon="plus" onClick={onNew}>
            Thói quen mới
          </Button>
          {n > 0 && (
            <Button variant="text" onClick={onOpenPage}>
              Mở trang Thói quen
            </Button>
          )}
        </div>
      }
    >
      <p className="hn-sh-p" aria-live="polite">
        {n ? `${count} / ${n} đã xong hôm nay.` : 'Thêm điều bạn muốn làm đều đặn.'}
      </p>
      {n > 0 && (
        <List>
          {habits.map((h) => {
            const on = Boolean(h.log[today]);
            const chuoi = streak(h, today);
            return (
              <Row
                key={h.id}
                className={'hn-hrow' + (on ? ' on' : '')}
                style={{ ['--c' as string]: labels.find((l) => l.id === h.labelId)?.color ?? 'var(--acc)' }}
                aria-pressed={on}
                aria-label={`${on ? 'Bỏ đánh dấu' : 'Đánh dấu đã làm'}: ${h.name}`}
                onClick={() => {
                  toggleHabitDay(h.id, today, today);
                  if (!on) haptic(12);
                }}
              >
                {/* cùng vòng tích với dải thói quen ở Hôm nay: thấy là hiểu, không cần chữ "Đã xong" */}
                <i className="hn-hck" aria-hidden="true">{on && <Icon name="check" />}</i>
                <span className="hn-hrow-n">{h.name}</span>
                <span className="hn-htuan" aria-hidden="true">
                  <span>
                    {weekStates(h, mondayOf(today), today).map((c) => (
                      <i key={c.date} className={(c.state === 'done' ? 'on' : c.state === 'future' ? 'toi' : '') + (c.isToday ? ' nay' : '')} />
                    ))}
                  </span>
                  <small>{chuoi ? `${chuoi} ngày liền` : 'chưa có chuỗi'}</small>
                </span>
              </Row>
            );
          })}
        </List>
      )}
    </Sheet>
  );
}
