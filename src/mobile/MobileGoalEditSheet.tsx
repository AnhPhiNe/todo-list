import { useRef, useState } from 'react';
import { addDays, type IsoDate } from '../lib/time';
import { MAX_HOURS_PER_WEEK, validateGoalForm } from '../lib/goals';
import { GoalDuePicker } from '../components/GoalDuePicker';
import { deleteGoal, updateGoal } from '../store/goals';
import type { Goal, Label } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import './goals-habits-m.css';

interface Props {
  goal: Goal;
  labels: Label[];
  today: IsoDate;
  onClose: () => void;
}

/** Sửa hoặc xóa một mục tiêu trên mobile. Dùng updateGoal/deleteGoal của kho như bản máy tính nên Hoàn tác được. */
export function MobileGoalEditSheet({ goal, labels, today, onClose }: Props) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(goal.title);
  const [doneWhen, setDoneWhen] = useState(goal.doneWhen ?? '');
  const [why, setWhy] = useState(goal.why ?? '');
  const [due, setDue] = useState<IsoDate>(goal.due ?? addDays(today, 90));
  const [hours, setHours] = useState(goal.hours ?? 3);
  const [labelId, setLabelId] = useState(goal.labelId);
  const [confirming, setConfirming] = useState(false);

  const hints = validateGoalForm({ title, doneWhen, due, hours }, today);

  const save = () => {
    if (!hints.valid) return;
    updateGoal(goal.id, { title, doneWhen, hours, labelId, why, due });
    onClose();
  };

  return (
    <BottomSheet open onClose={onClose} label="Sửa mục tiêu" initialFocus={nameRef} tall>
      <div className="m-sheet-body">
        <div className="m-sheet-head">
          <h3>Sửa mục tiêu</h3>
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng"><MIcon name="x" size={17} /></button>
        </div>
        <input ref={nameRef} className="m-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên mục tiêu (vd: Đạt TOEIC 900+)" aria-label="Tên mục tiêu" />
        <label className="m-edit-label">
          Đích cụ thể (không bắt buộc)
          <input className="m-input" value={doneWhen} onChange={(e) => setDoneWhen(e.target.value)} placeholder="vd: 750 điểm, hoàn thành 10 đề ETS…" aria-label="Đích cụ thể" />
        </label>
        {hints.doneWhen && <div className="m-edit-hint">{hints.doneWhen}</div>}
        <input className="m-input" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Lý do (không bắt buộc)" aria-label="Lý do" />
        <label className="m-edit-label">
          Giờ / tuần
          <input type="number" inputMode="numeric" min={1} max={MAX_HOURS_PER_WEEK} className="m-input m-num" value={hours || ''} onChange={(e) => setHours(Math.round(Number(e.target.value)))} />
        </label>
        <div className="m-edit-label">
          Hạn chót
          <GoalDuePicker value={due} today={today} onChange={setDue} size="lg" />
        </div>
        <div className="m-edit-label">
          Nhãn
          <div className="m-edit-labels" role="group" aria-label="Nhãn" style={{ marginTop: 6 }}>
            {labels.map((l) => (
              <button key={l.id} type="button" aria-pressed={labelId === l.id} className={`m-btn${labelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setLabelId(l.id)}>
                <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
              </button>
            ))}
          </div>
        </div>
        <div className={`m-edit-hint${hints.time.tone === 'ok' ? ' ok' : ''}`}>{hints.time.text}</div>

        {confirming ? (
          <div className="m-confirm" role="alertdialog" aria-label="Xác nhận xóa mục tiêu">
            <p>
              Xóa mục tiêu “{goal.title}”? Các chặng và bước nhỏ của mục tiêu sẽ mất. Việc đã có trên Lịch hoặc Hộp việc vẫn giữ. Bạn có thể Hoàn tác ngay sau đó.
            </p>
            <div className="m-edit-actions">
              <button type="button" className="m-btn" onClick={() => setConfirming(false)}>Giữ lại</button>
              <button
                type="button"
                className="m-btn m-btn--coral"
                onClick={() => {
                  deleteGoal(goal.id);
                  onClose();
                }}
              >
                Xóa mục tiêu
              </button>
            </div>
          </div>
        ) : (
          <div className="m-edit-actions">
            <button type="button" className="m-btn m-btn--coral" style={{ flex: 'none' }} onClick={() => setConfirming(true)}>Xóa</button>
            <button type="button" className="m-btn" onClick={onClose}>Hủy</button>
            <button type="button" className="m-btn m-btn--primary" disabled={!hints.valid} onClick={save}>Lưu</button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
