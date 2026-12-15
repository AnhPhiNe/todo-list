import { useEffect, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI, type HIconName } from '../pages/hop-viec/icons';
import { doneTask, duplicateTask, laterTask, togglePin, toggleUrgent } from '../store/hopViec';
import { diffDays } from '../lib/time';
import { ACT_DELETE, ACT_FOCUS, ACT_LATER, ACT_PLAN } from '../lib/labels';
import { fmtDurationShort } from '../lib/time';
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
 * Menu một việc dùng chung (Hộp việc, Lịch): sửa tên, chip nhãn, chip thời lượng và lưới 8 thao tác.
 * "Sửa chi tiết" mở form việc (TaskForm) (ghi chú, bước nhỏ, nhắc, hạn, lặp).
 */
export function TaskMenuSheet({ task, onClose, onPlan, onFocus, onDetail }: Props) {
  const { today } = useClock();
  const labels = useStore((s) => s.data.labels);
  const live = useStore((s) => (task ? s.data.tasks.find((x) => x.id === task.id) : undefined));
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const t = live ?? null;
  const [name, setName] = useState('');
  useEffect(() => setName(t?.title ?? ''), [t?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // việc biến mất (đồng bộ, xóa) thì đóng bảng
  useEffect(() => {
    if (task && !live) onClose();
  }, [task, live, onClose]);

  const saveName = () => {
    const v = name.trim().replace(/\s+/g, ' ');
    if (t && v && v !== t.title) patchTask(t.id, { title: v }, 'Đã đổi tên');
  };
  const act = (fn: () => void) => () => {
    saveName();
    onClose();
    fn();
  };
  const age = t ? Math.max(0, diffDays(today, t.createdAt)) : 0;
  const grid: Array<[HIconName, string, () => void, boolean?]> = t
    ? [
        ['cal', ACT_PLAN, () => onPlan(t)],
        ['play', ACT_FOCUS, () => onFocus(t)],
        ['pin', t.pinned ? 'Bỏ ghim' : 'Ghim lên đầu', () => togglePin(t)],
        ['flag', t.urgent ? 'Bỏ gấp' : 'Đánh dấu gấp', () => toggleUrgent(t)],
        ['copy', 'Nhân bản', () => duplicateTask(t, today)],
        ['later', ACT_LATER, () => laterTask(t)],
        ['check', 'Hoàn thành', () => doneTask(t)],
        ['trash', ACT_DELETE, () => removeTask(t.id), true],
      ]
    : [];

  return (
    <Sheet open={!!t} onClose={() => { saveName(); onClose(); }} title="Việc">
      {t && (
        <div className="ts">
          <label className="ts-name">
            Tên việc
            <textarea value={name} rows={2} maxLength={200} onChange={(e) => setName(e.target.value)} onBlur={saveName} />
          </label>
          <div className="ts-sec">
            <span>Nhãn</span>
            <div className="ts-chips">
              {labels.map((l) => (
                <button key={l.id} type="button" className="ts-chip" title={l.name} aria-pressed={t.labelId === l.id} onClick={() => t.labelId !== l.id && patchTask(t.id, { labelId: l.id }, `Đã đổi nhãn thành “${l.name}”`)}>
                  <i className="ts-dot" style={{ background: l.color }} />
                  <span>{l.name}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="ts-sec">
            <span>Thời lượng</span>
            <div className="ts-chips">
              {DURATIONS.map((m) => (
                <button key={m} type="button" className="ts-chip" aria-pressed={t.duration === m} onClick={() => t.duration !== m && patchTask(t.id, { duration: m }, `Đã đổi thời lượng ${fmtDurationShort(m)}`)}>
                  {fmtDurationShort(m)}
                </button>
              ))}
            </div>
          </div>
          <div className="ts-acts">
            {grid.map(([ic, label, fn, bad]) => (
              <button key={label} type="button" className={bad ? 'bad' : undefined} onClick={act(fn)}>
                <HI name={ic} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <p className="ts-q">Tạo {age ? `${age} ngày trước` : 'hôm nay'}</p>
          <button type="button" className="ts-line" onClick={act(() => onDetail(t))}>
            <HI name="more" />
            <span>Sửa chi tiết</span>
            <HI name="next" />
          </button>
        </div>
      )}
    </Sheet>
  );
}
