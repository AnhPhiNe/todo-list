import { useEffect, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI, type HIconName } from '../pages/hop-viec/icons';
import { doneTask, duplicateTask, laterTask, togglePin, toggleUrgent } from '../store/hopViec';
import { ACT_DELETE, ACT_FOCUS, ACT_LATER, ACT_PLAN } from '../lib/labels';
import { diffDays, fmtDuration, fmtDurationShort } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import './task-sheets.css';

const DURATIONS = [10, 15, 30, 45, 60, 90];

interface Props {
  task: Task | null;
  onClose: () => void;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onDetail: (t: Task) => void;
}

/**
 * Menu một việc dùng chung (Hộp việc, Lịch), một bố cục cho cả máy tính (thẻ giữa màn hình) và điện thoại (bảng đáy):
 * ba nút Xếp lịch · Tập trung · Xong, hàng Nhãn và Thời lượng (mở danh sách chọn), rồi các thao tác còn lại.
 * Chạm tên việc hoặc "Sửa chi tiết" mở form việc (TaskForm): đổi tên, ghi chú, bước nhỏ, nhắc, hạn, lặp.
 */
export function TaskMenuSheet({ task, onClose, onPlan, onFocus, onDetail }: Props) {
  const { today } = useClock();
  const labels = useStore((s) => s.data.labels);
  const live = useStore((s) => (task ? s.data.tasks.find((x) => x.id === task.id) : undefined));
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const t = live ?? null;
  const [sub, setSub] = useState<null | 'label' | 'dur'>(null);
  useEffect(() => setSub(null), [task?.id]);
  // việc biến mất (đồng bộ, xóa) thì đóng bảng
  useEffect(() => {
    if (task && !live) onClose();
  }, [task, live, onClose]);

  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const age = t ? Math.max(0, diffDays(today, t.createdAt)) : 0;
  const lab = t ? labels.find((l) => l.id === t.labelId) : undefined;
  // nhãn và thời lượng đã có dòng riêng bên dưới: meta chỉ còn hạn và tuổi việc
  const meta = t ? [t.due ? `Hạn ${t.due.slice(8)}/${t.due.slice(5, 7)}` : '', age ? `tạo ${age} ngày trước` : 'tạo hôm nay'].filter(Boolean).join(' · ') : '';
  const row = (ic: HIconName, label: string, fn: () => void, o?: { bad?: boolean; val?: string; go?: boolean; pressed?: boolean }) => (
    <button key={label} type="button" className={'tm-row' + (o?.bad ? ' bad' : '')} aria-pressed={o?.pressed} onClick={fn}>
      <HI name={ic} size={22} />
      <span className="tm-l">{label}</span>
      {o?.val && <span className="tm-v">{o.val}</span>}
      {o?.go && <HI name="next" size={18} />}
    </button>
  );
  return (
    <Sheet open={!!t} onClose={onClose} title={sub === 'label' ? 'Nhãn' : sub === 'dur' ? 'Thời lượng' : 'Việc'} className="tm-m">
      {t && sub === null && (
        <div className="tm">
          <button type="button" className="tm-name" onClick={act(() => onDetail(t))}>{t.title}</button>
          <p className="tm-meta">{meta}</p>
          <div className="tm-three">
            <button type="button" className="tm-main" onClick={act(() => onPlan(t))}><HI name="cal" size={18} /><span>{ACT_PLAN}</span></button>
            <button type="button" onClick={act(() => onFocus(t))}><HI name="play" size={18} /><span>{ACT_FOCUS}</span></button>
            <button type="button" onClick={act(() => doneTask(t))}><HI name="check" size={18} /><span>Xong</span></button>
          </div>
          {row('edit', 'Sửa chi tiết', act(() => onDetail(t)), { go: true })}
          {row('tag', 'Nhãn', () => setSub('label'), { val: lab?.name ?? 'Chưa có', go: true })}
          {row('clock', 'Thời lượng', () => setSub('dur'), { val: fmtDuration(t.duration), go: true })}
          <div className="tm-grid">
            {row('flag', t.urgent ? 'Bỏ gấp' : 'Gấp', act(() => toggleUrgent(t)))}
            {row('pin', t.pinned ? 'Bỏ ghim' : 'Ghim', act(() => togglePin(t)))}
            {row('later', ACT_LATER, act(() => laterTask(t)))}
            {row('copy', 'Nhân bản', act(() => duplicateTask(t, today)))}
          </div>
          {row('trash', ACT_DELETE, act(() => removeTask(t.id)), { bad: true })}
        </div>
      )}
      {t && sub !== null && (
        <div className="tm">
          {row('next', 'Quay lại', () => setSub(null))}
          {sub === 'label'
            ? labels.map((l) => (
                <button key={l.id} type="button" className="tm-row" aria-pressed={t.labelId === l.id} onClick={() => { if (t.labelId !== l.id) patchTask(t.id, { labelId: l.id }, `Đã đổi nhãn thành “${l.name}”`); setSub(null); }}>
                  <i className="ts-dot" style={{ background: l.color }} />
                  <span className="tm-l">{l.name}</span>
                  {t.labelId === l.id && <HI name="check" size={18} />}
                </button>
              ))
            : DURATIONS.map((m) => (
                <button key={m} type="button" className="tm-row" aria-pressed={t.duration === m} onClick={() => { if (t.duration !== m) patchTask(t.id, { duration: m }, `Đã đổi thời lượng ${fmtDurationShort(m)}`); setSub(null); }}>
                  <span className="tm-l">{fmtDuration(m)}</span>
                  {t.duration === m && <HI name="check" size={18} />}
                </button>
              ))}
        </div>
      )}
    </Sheet>
  );
}
