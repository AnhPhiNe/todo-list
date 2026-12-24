import { useEffect, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { ExpandRow } from './ExpandRow';
import { LabelRow, MenuRow, MenuTool } from './TaskMenuParts';
import { HI } from '../pages/hop-viec/icons';
import { doneTask, duplicateTask, laterTask, togglePin, toggleUrgent } from '../store/hopViec';
import { ACT_DELETE, ACT_FOCUS, ACT_LATER, ACT_PLAN } from '../lib/labels';
import { diffDays, fmtDuration, fmtDurationShort } from '../lib/time';
import { useClock } from '../lib/useClock';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import './task-sheets.css';

const DURATIONS = [15, 30, 45, 60, 90, 120];

interface Props {
  task: Task | null;
  onClose: () => void;
  onPlan: (t: Task) => void;
  onFocus: (t: Task) => void;
  onDetail: (t: Task) => void;
}

/**
 * Menu một việc dùng chung (Hộp việc, Lịch), một bố cục cho cả máy tính (thẻ giữa màn hình) và điện thoại (bảng đáy):
 * tiêu đề là tên việc; nút Xếp lịch (đào) cạnh Tập trung · Xong (chữ), các hàng Sửa chi tiết · Nhãn · Thời lượng (bung ngay dưới hàng, một hàng mở một lúc),
 * rồi MỘT hàng 5 thao tác: Gấp · Ghim · Để sau · Nhân bản · Xóa. "Sửa chi tiết" mở form việc (TaskForm): đổi tên, ghi chú, bước nhỏ, nhắc, hạn, lặp.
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
  // nhãn và thời lượng đã có dòng riêng bên dưới: meta chỉ còn hạn và tuổi việc
  const meta = t ? [t.due ? `Hạn ${t.due.slice(8)}/${t.due.slice(5, 7)}` : '', age ? `tạo ${age} ngày trước` : 'tạo hôm nay'].filter(Boolean).join(' · ') : '';
  const pickDur = (m: number) => {
    if (t && t.duration !== m) patchTask(t.id, { duration: m }, `Đã đổi thời lượng ${fmtDurationShort(m)}`);
    setSub(null);
  };
  return (
    <>
      <Sheet open={!!t} onClose={onClose} title={t?.title ?? 'Việc'} className="tm-m" onDoiTen={t ? (ten) => patchTask(t.id, { title: ten }, `Đã đổi tên thành “${ten}”`) : undefined}>
        {t && (
          <div className="tm">
            <p className="tm-meta">{meta}</p>
            <div className="tm-main">
              <button type="button" className="tm-cta" onClick={act(() => onPlan(t))}><HI name="cal" size={18} /><span>{ACT_PLAN}</span></button>
              <button type="button" className="tm-act" onClick={act(() => onFocus(t))}><HI name="play" size={18} /><span>{ACT_FOCUS}</span></button>
              <button type="button" className="tm-act" onClick={act(() => doneTask(t))}><HI name="check" size={18} /><span>Xong</span></button>
            </div>
            <MenuRow icon="edit" label="Sửa chi tiết" onClick={act(() => onDetail(t))} />
            <LabelRow
              labels={labels}
              value={t.labelId}
              open={sub === 'label'}
              onToggle={() => setSub(sub === 'label' ? null : 'label')}
              onPick={(id, name) => {
                if (t.labelId !== id) patchTask(t.id, { labelId: id }, name ? `Đã đổi nhãn thành “${name}”` : 'Đã đổi nhãn');
                setSub(null);
              }}
            />
            <ExpandRow icon="clock" label="Thời lượng" value={fmtDuration(t.duration)} open={sub === 'dur'} onToggle={() => setSub(sub === 'dur' ? null : 'dur')}>
              {DURATIONS.map((m) => (
                <button key={m} type="button" aria-pressed={t.duration === m} onClick={() => pickDur(m)}>
                  {fmtDuration(m)}
                </button>
              ))}
            </ExpandRow>
            <div className="tm-tools">
              <MenuTool icon="flag" label={t.urgent ? 'Bỏ gấp' : 'Gấp'} onClick={act(() => toggleUrgent(t))} />
              <MenuTool icon="pin" label={t.pinned ? 'Bỏ ghim' : 'Ghim'} onClick={act(() => togglePin(t))} />
              <MenuTool icon="box" label={ACT_LATER} onClick={act(() => laterTask(t))} />
              <MenuTool icon="copy" label="Nhân bản" onClick={act(() => duplicateTask(t, today))} />
              <MenuTool icon="trash" label={ACT_DELETE} onClick={act(() => removeTask(t.id))} bad />
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}
