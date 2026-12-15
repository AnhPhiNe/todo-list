import { useEffect, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { HI, type HIconName } from '../pages/hop-viec/icons';
import { doneTask, duplicateTask, laterTask, togglePin, toggleUrgent } from '../store/hopViec';
import { diffDays } from '../lib/time';
import { ACT_DELETE, ACT_FOCUS, ACT_LATER, ACT_PLAN } from '../lib/labels';
import { fmtDuration, fmtDurationShort } from '../lib/time';
import { useClock } from '../lib/useClock';
import { MOBILE_Q, useMedia } from '../lib/useMedia';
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
  const mobile = useMedia(MOBILE_Q);
  const [sub, setSub] = useState<null | 'label' | 'dur'>(null);
  useEffect(() => setSub(null), [task?.id]);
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

  if (mobile) {
    const lab = t ? labels.find((l) => l.id === t.labelId) : undefined;
    const meta = t ? [lab?.name, fmtDurationShort(t.duration), t.due ? `hạn ${t.due.slice(8)}/${t.due.slice(5, 7)}` : ''].filter(Boolean).join(' · ') : '';
    const row = (ic: HIconName, label: string, fn: () => void, o?: { bad?: boolean; val?: string; go?: boolean; pressed?: boolean }) => (
      <button key={label} type="button" className={'tm-row' + (o?.bad ? ' bad' : '')} aria-pressed={o?.pressed} onClick={fn}>
        <HI name={ic} size={22} />
        <span className="tm-l">{label}</span>
        {o?.val && <span className="tm-v">{o.val}</span>}
        {o?.go && <HI name="next" size={18} />}
      </button>
    );
    return (
      <Sheet open={!!t} onClose={() => { saveName(); onClose(); }} title={sub === 'label' ? 'Nhãn' : sub === 'dur' ? 'Thời lượng' : 'Việc'} className="tm-m">
        {t && sub === null && (
          <div className="tm">
            <button type="button" className="tm-name" onClick={act(() => onDetail(t))} aria-label={`Sửa chi tiết: ${t.title}`}>{t.title}</button>
            <p className="tm-meta">{meta}</p>
            <div className="tm-three">
              <button type="button" className="tm-main" onClick={act(() => onPlan(t))}><HI name="cal" size={18} /><span>{ACT_PLAN}</span></button>
              <button type="button" onClick={act(() => onFocus(t))}><HI name="play" size={18} /><span>{ACT_FOCUS}</span></button>
              <button type="button" onClick={act(() => doneTask(t))}><HI name="check" size={18} /><span>Xong</span></button>
            </div>
            {row('tag', 'Nhãn', () => setSub('label'), { val: lab?.name ?? 'Chưa có', go: true })}
            {row('clock', 'Thời lượng', () => setSub('dur'), { val: fmtDuration(t.duration), go: true })}
            {row('flag', t.urgent ? 'Bỏ gấp' : 'Đánh dấu gấp', act(() => toggleUrgent(t)))}
            {row('pin', t.pinned ? 'Bỏ ghim' : 'Ghim lên đầu', act(() => togglePin(t)))}
            {row('later', ACT_LATER, act(() => laterTask(t)))}
            {row('copy', 'Nhân bản', act(() => duplicateTask(t, today)))}
            {row('more', 'Sửa chi tiết', act(() => onDetail(t)), { go: true })}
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
