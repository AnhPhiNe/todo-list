import { useEffect, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { ExpandRow } from './ExpandRow';
import { NewLabelSheet } from './NewLabelSheet';
import { HI, type HIconName } from '../pages/hop-viec/icons';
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
  const [adding, setAdding] = useState(false);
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
  const row = (ic: HIconName, label: string, fn: () => void) => (
    <button key={label} type="button" className="tm-row" onClick={fn}>
      <HI name={ic} size={20} />
      <span className="tm-l">{label}</span>
      <span className="tm-chev" aria-hidden="true"><HI name="next" size={16} /></span>
    </button>
  );
  const tool = (ic: HIconName, label: string, fn: () => void, bad?: boolean) => (
    <button key={label} type="button" className={'tm-tool' + (bad ? ' bad' : '')} onClick={fn}>
      <HI name={ic} size={21} />
      <span>{label}</span>
    </button>
  );
  const pickDur = (m: number) => {
    if (t && t.duration !== m) patchTask(t.id, { duration: m }, `Đã đổi thời lượng ${fmtDurationShort(m)}`);
    setSub(null);
  };
  return (
    <>
      <Sheet open={!!t} onClose={onClose} title={t?.title ?? 'Việc'} className="tm-m">
        {t && (
          <div className="tm">
            <p className="tm-meta">{meta}</p>
            <div className="tm-main">
              <button type="button" className="tm-cta" onClick={act(() => onPlan(t))}><HI name="cal" size={18} /><span>{ACT_PLAN}</span></button>
              <button type="button" className="tm-act" onClick={act(() => onFocus(t))}><HI name="play" size={18} /><span>{ACT_FOCUS}</span></button>
              <button type="button" className="tm-act" onClick={act(() => doneTask(t))}><HI name="check" size={18} /><span>Xong</span></button>
            </div>
            {row('edit', 'Sửa chi tiết', act(() => onDetail(t)))}
            <ExpandRow icon="tag" label="Nhãn" value={lab ? <><i className="ts-dot" style={{ background: lab.color }} />{lab.name}</> : 'Chưa có'} open={sub === 'label'} onToggle={() => setSub(sub === 'label' ? null : 'label')} kind="labels">
              {labels.map((l) => (
                <button key={l.id} type="button" className="tm-lab" title={l.name} aria-pressed={t.labelId === l.id} style={{ ['--lc' as string]: l.color }} onClick={() => { if (t.labelId !== l.id) patchTask(t.id, { labelId: l.id }, `Đã đổi nhãn thành “${l.name}”`); setSub(null); }}>
                  <i className="ts-dot" />
                  <span>{l.name}</span>
                  {t.labelId === l.id && <svg className="tm-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
                </button>
              ))}
              <button type="button" className="tm-newlab" aria-haspopup="dialog" aria-label="Nhãn mới" onClick={() => setAdding(true)}>
                <b className="tm-plus" aria-hidden="true">+</b>
                <span>Nhãn mới</span>
              </button>
            </ExpandRow>
            <ExpandRow icon="clock" label="Thời lượng" value={fmtDuration(t.duration)} open={sub === 'dur'} onToggle={() => setSub(sub === 'dur' ? null : 'dur')}>
              {DURATIONS.map((m) => (
                <button key={m} type="button" aria-pressed={t.duration === m} onClick={() => pickDur(m)}>
                  {fmtDuration(m)}
                </button>
              ))}
            </ExpandRow>
            <div className="tm-tools">
              {tool('flag', t.urgent ? 'Bỏ gấp' : 'Gấp', act(() => toggleUrgent(t)))}
              {tool('pin', t.pinned ? 'Bỏ ghim' : 'Ghim', act(() => togglePin(t)))}
              {tool('box', ACT_LATER, act(() => laterTask(t)))}
              {tool('copy', 'Nhân bản', act(() => duplicateTask(t, today)))}
              {tool('trash', ACT_DELETE, act(() => removeTask(t.id)), true)}
            </div>
          </div>
        )}
      </Sheet>
      {adding && t && (
        <NewLabelSheet
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            patchTask(t.id, { labelId: id }, 'Đã đổi nhãn');
            setSub(null);
          }}
        />
      )}
    </>
  );
}
