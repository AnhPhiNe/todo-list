import { useRef, useState } from 'react';
import { goalOfHabit } from '../lib/habits';
import { updateHabit } from '../store/habits';
import type { Goal, Habit, Label } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import './goals-habits-m.css';

interface Props {
  habit: Habit;
  labels: Label[];
  /** có thì cho chọn mục tiêu thói quen giúp đạt */
  goals?: Goal[];
  onClose: () => void;
}

/** Sửa tên, nhãn, số buổi mỗi tuần, giờ nhắc (và mục tiêu) của một thói quen. updateHabit giữ nguyên lịch sử tick và chuỗi ngày. */
export function MobileHabitEditSheet({ habit, labels, goals, onClose }: Props) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(habit.name);
  const [perWeek, setPerWeek] = useState(habit.perWeek);
  const [at, setAt] = useState(habit.at ?? '');
  const [labelId, setLabelId] = useState(habit.labelId);
  const [goalId, setGoalId] = useState(() => (goals ? (goalOfHabit(habit, goals)?.id ?? '') : ''));
  const [err, setErr] = useState<string | null>(null);
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);

  const save = () => {
    const res = updateHabit(habit.id, { name, perWeek, at, labelId, ...(goalChoices.length ? { goalId: goalId || null } : {}) });
    if (!res.ok) {
      setErr(res.error);
      return;
    }
    onClose();
  };

  return (
    <BottomSheet open onClose={onClose} label="Sửa thói quen" initialFocus={nameRef}>
      <div className="m-sheet-body">
        <div className="m-sheet-head">
          <h3>Sửa thói quen</h3>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng"><MIcon name="x" size={17} /></button>
        </div>
        <input ref={nameRef} className="m-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="vd: Uống đủ 2 lít nước" aria-label="Tên thói quen" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <label className="m-edit-label">
            Số buổi / tuần
            <input type="number" min={1} max={7} className="m-input m-num" value={perWeek} onChange={(e) => setPerWeek(Number(e.target.value))} />
          </label>
          <label className="m-edit-label">
            Giờ nhắc (tùy chọn)
            <input className="m-input m-num" value={at} onChange={(e) => setAt(e.target.value)} placeholder="08:00" />
          </label>
        </div>
        <div className="m-edit-labels" role="group" aria-label="Nhãn">
          {labels.map((l) => (
            <button key={l.id} type="button" aria-pressed={labelId === l.id} className={`m-btn${labelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setLabelId(l.id)}>
              <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
            </button>
          ))}
        </div>
        {goalChoices.length > 0 && (
          <label className="m-edit-label">
            Giúp đạt mục tiêu
            <select className="m-input" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">Không gắn</option>
              {goalChoices.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {err && <div className="m-edit-hint" role="alert">{err}</div>}
        <div className="m-edit-actions">
          <button type="button" className="m-btn" onClick={onClose}>Hủy</button>
          <button type="button" className="m-btn m-btn--primary" onClick={save}>Lưu</button>
        </div>
      </div>
    </BottomSheet>
  );
}
