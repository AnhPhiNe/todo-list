import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { goalOfHabit, habitsOfGoal, weekCount } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import type { IsoDate } from '../../lib/time';
import { addHabit, linkHabitToGoal, unlinkHabit } from '../../store/habits';
import { useStore } from '../../store/store';
import type { Goal } from '../../store/types';
import { Fold, Seg } from '../habits/s3';

const PERS = [1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), String(n)] as const);
const NEW_PER_WEEK = 3;

/** "Thói quen đi cùng" (mục gập): thói quen đã gắn kèm tiến độ tuần, gắn thói quen có sẵn, tạo thói quen mới, bỏ gắn. */
export function GoalHabits({ goal, td, readOnly }: { goal: Goal; td: IsoDate; readOnly?: boolean }) {
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'pick' | 'new' | null>(null);
  const [name, setName] = useState('');
  const [perWeek, setPerWeek] = useState(NEW_PER_WEEK);
  const [error, setError] = useState<string | null>(null);

  const linked = habitsOfGoal(habits, goal.id);
  // thói quen chưa gắn đứng trước; thói quen đang thuộc mục tiêu khác thì ghi rõ (gắn vào đây là chuyển sang)
  const others = habits.filter((h) => h.goalId !== goal.id);
  const candidates = [...others.filter((h) => !goalOfHabit(h, goals)), ...others.filter((h) => goalOfHabit(h, goals))];

  const startAdd = () => {
    setMode(candidates.length > 0 ? 'pick' : 'new');
    setError(null);
  };
  const create = () => {
    const r = addHabit({ name, perWeek, at: '', labelId: goal.labelId, goalId: goal.id });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setName('');
    setPerWeek(NEW_PER_WEEK);
    setError(null);
    setMode(null);
  };

  return (
    <Fold title="Thói quen đi cùng" summary={linked.length ? `${linked.length} thói quen` : 'Chưa có'} open={open} onToggle={() => setOpen((v) => !v)}>
      {linked.length > 0 && (
        <ul className="rows">
          {linked.map((h) => {
            const wn = weekCount(h, td);
            return (
              <li key={h.id}>
                <div className="kv hb">
                  <span className="nm" title={h.name}>
                    {h.name}
                  </span>
                  <span className={'wk' + (wn >= h.perWeek ? ' ok' : '')}>
                    {wn}/{h.perWeek} tuần này
                  </span>
                  {!readOnly && (
                    <button type="button" className="rmx" aria-label={`Bỏ gắn ${h.name}`} title="Bỏ gắn khỏi mục tiêu" onClick={() => unlinkHabit(h.id)}>
                      <Icon name="x" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!readOnly && mode === null && (
        <button type="button" className="tbtn acc" style={{ marginLeft: -12 }} onClick={startAdd}>
          <Icon name="plus" />
          Thêm thói quen
        </button>
      )}
      {mode !== null && (
        <div className="ghAdd">
          {candidates.length > 0 && <Seg label="Cách thêm thói quen" items={[['pick', 'Gắn có sẵn'], ['new', 'Tạo mới']] as const} value={mode} onPick={(k) => { setMode(k); setError(null); }} />}
          {mode === 'pick' && candidates.length > 0 && (
            <ul className="pickList" role="group" aria-label="Chọn thói quen để gắn">
              {candidates.map((h) => {
                const on = goalOfHabit(h, goals);
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      className="trow"
                      style={{ minHeight: 52 }}
                      onClick={() => {
                        linkHabitToGoal(h.id, goal.id);
                        setMode(null);
                      }}
                    >
                      <span className="tx">
                        {h.name}
                        {on && <small>đang ở “{on.title}”, chạm để chuyển sang đây</small>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {mode === 'new' && (
            <div
              className="ghNew"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                  e.stopPropagation();
                  setMode(null);
                }
              }}
            >
              <input
                autoFocus
                className="inp"
                value={name}
                maxLength={60}
                placeholder="Ví dụ: Luyện nghe 20 phút"
                aria-label="Tên thói quen mới"
                autoComplete="off"
                aria-invalid={!!error}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  if (isRealEnter(e)) {
                    e.preventDefault();
                    create();
                  }
                }}
              />
              <div className="perLn">
                <Seg label="Số buổi mỗi tuần" items={PERS} value={String(perWeek)} onPick={(k) => setPerWeek(+k)} />
                <span>buổi/tuần</span>
              </div>
              {error && (
                <div className="perr" role="alert">
                  {error}
                </div>
              )}
            </div>
          )}
          <div className="ghAct">
            {mode === 'new' && (
              <button type="button" className="tbtn acc" onClick={create}>
                Thêm
              </button>
            )}
            <button type="button" className="tbtn" onClick={() => setMode(null)}>
              Hủy
            </button>
          </div>
        </div>
      )}
    </Fold>
  );
}
