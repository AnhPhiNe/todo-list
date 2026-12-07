import { useRef, useState } from 'react';
import { goalOfHabit, habitsOfGoal, weekCount } from '../lib/habits';
import type { IsoDate } from '../lib/time';
import { addHabit, linkHabitToGoal, unlinkHabit } from '../store/habits';
import { useStore } from '../store/store';
import type { Goal } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import './goals-habits-m.css';

const PERS = [1, 2, 3, 4, 5, 6, 7];
const NEW_PER_WEEK = 3;

/** Thói quen giúp đạt một mục tiêu (điện thoại): tiến độ tuần này, gắn thói quen có sẵn, tạo mới, bỏ gắn. */
export function MobileGoalHabits({ goal, today }: { goal: Goal; today: IsoDate }) {
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const [pickOpen, setPickOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [perWeek, setPerWeek] = useState(NEW_PER_WEEK);
  const [err, setErr] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const linked = habitsOfGoal(habits, goal.id);
  const others = habits.filter((h) => h.goalId !== goal.id);
  const candidates = [...others.filter((h) => !goalOfHabit(h, goals)), ...others.filter((h) => goalOfHabit(h, goals))];

  const closeNew = () => {
    setNewOpen(false);
    setErr(null);
  };
  const create = () => {
    const r = addHabit({ name, perWeek, at: '', labelId: goal.labelId, goalId: goal.id });
    if (!r.ok) {
      setErr(r.error);
      return;
    }
    setName('');
    setPerWeek(NEW_PER_WEEK);
    closeNew();
  };

  return (
    <div className="m-card m-ghab">
      <div className="m-ghab-h">Thói quen giúp đạt mục tiêu</div>
      {linked.length ? (
        linked.map((h) => {
          const wn = weekCount(h, today);
          const ok = wn >= h.perWeek;
          return (
            <div key={h.id} className="m-ghab-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="m-trunc m-ghab-nm">{h.name}</div>
                <div className={`m-num m-ghab-wk${ok ? ' ok' : ''}`}>
                  {wn}/{h.perWeek} buổi tuần này{ok ? ' ✓' : ''}
                </div>
              </div>
              <button type="button" className="m-icon-btn" aria-label={`Bỏ gắn ${h.name}`} onClick={() => unlinkHabit(h.id)}>
                <MIcon name="x" size={15} />
              </button>
            </div>
          );
        })
      ) : (
        <div className="m-ghab-empty">Chưa có thói quen nào đi kèm.</div>
      )}
      <div className="m-ghab-acts">
        {candidates.length > 0 && (
          <button type="button" className="m-btn" onClick={() => setPickOpen(true)}>
            Gắn thói quen có sẵn
          </button>
        )}
        <button type="button" className="m-btn" onClick={() => setNewOpen(true)}>
          <MIcon name="plus" size={13} /> Tạo thói quen mới
        </button>
      </div>

      <BottomSheet open={pickOpen} onClose={() => setPickOpen(false)} label="Gắn thói quen có sẵn">
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <div>
              <div className="m-sheet-kicker">{goal.title}</div>
              <h3>Gắn thói quen có sẵn</h3>
            </div>
            <button type="button" className="m-icon-btn" onClick={() => setPickOpen(false)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          {candidates.map((h) => {
            const on = goalOfHabit(h, goals);
            return (
              <button
                key={h.id}
                type="button"
                className="m-btn m-ghab-pick"
                onClick={() => {
                  linkHabitToGoal(h.id, goal.id);
                  setPickOpen(false);
                }}
              >
                <span className="m-trunc">{h.name}</span>
                {on && <small>đang ở “{on.title}”, chạm để chuyển sang đây</small>}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet open={newOpen} onClose={closeNew} label="Tạo thói quen mới" initialFocus={nameRef}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <div>
              <div className="m-sheet-kicker">{goal.title}</div>
              <h3>Tạo thói quen mới</h3>
            </div>
            <button type="button" className="m-icon-btn" onClick={closeNew} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <input
            ref={nameRef}
            className="m-input"
            value={name}
            maxLength={60}
            onChange={(e) => {
              setName(e.target.value);
              if (err) setErr(null);
            }}
            placeholder="vd: Luyện nghe 20 phút"
            aria-label="Tên thói quen mới"
          />
          <div className="m-edit-label">Số buổi mỗi tuần</div>
          <div className="m-ghab-per" role="group" aria-label="Số buổi mỗi tuần">
            {PERS.map((n) => (
              <button key={n} type="button" aria-pressed={n === perWeek} className={`m-btn m-num${n === perWeek ? ' m-btn--primary' : ''}`} onClick={() => setPerWeek(n)}>
                {n}
              </button>
            ))}
          </div>
          {err && (
            <div className="m-edit-hint" role="alert">
              {err}
            </div>
          )}
          <div className="m-edit-actions">
            <button type="button" className="m-btn" onClick={closeNew}>
              Hủy
            </button>
            <button type="button" className="m-btn m-btn--primary" onClick={create}>
              Thêm
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
