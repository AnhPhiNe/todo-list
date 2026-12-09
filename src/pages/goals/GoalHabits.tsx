import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { goalOfHabit, habitsOfGoal, weekCount } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import type { IsoDate } from '../../lib/time';
import { addHabit, linkHabitToGoal, unlinkHabit } from '../../store/habits';
import { useStore } from '../../store/store';
import type { Goal } from '../../store/types';

const PERS = [1, 2, 3, 4, 5, 6, 7];
const NEW_PER_WEEK = 3;

/** Thói quen giúp đạt một mục tiêu: tiến độ tuần này, gắn thói quen có sẵn, tạo thói quen mới, bỏ gắn. */
export function GoalHabits({ goal, td }: { goal: Goal; td: IsoDate }) {
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const [mode, setMode] = useState<'pick' | 'new' | null>(null);
  const [name, setName] = useState('');
  const [perWeek, setPerWeek] = useState(NEW_PER_WEEK);
  const [error, setError] = useState<string | null>(null);

  const linked = habitsOfGoal(habits, goal.id);
  // thói quen chưa gắn đứng trước; thói quen đang thuộc mục tiêu khác thì ghi rõ (gắn vào đây là chuyển sang)
  const others = habits.filter((h) => h.goalId !== goal.id);
  const candidates = [...others.filter((h) => !goalOfHabit(h, goals)), ...others.filter((h) => goalOfHabit(h, goals))];

  const toggleOpen = () => {
    setMode((cur) => (cur ? null : candidates.length > 0 ? 'pick' : 'new'));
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
    <div className="p ghab">
      <div className="ghab-hd">
        <small className="pfact-lbl">
          <Icon name="leaf" size={14} />
          Thói quen đi kèm
        </small>
        <button
          type="button"
          className="ghab-add"
          aria-expanded={mode !== null}
          onClick={toggleOpen}
        >
          <Icon name={mode !== null ? 'x' : 'plus'} size={13} />
          {mode !== null ? 'Đóng' : 'Thêm'}
        </button>
      </div>
      {linked.length > 0 && (
        <ul className="ghab-list">
          {linked.map((h) => {
            const wn = weekCount(h, td);
            const ok = wn >= h.perWeek;
            return (
              <li key={h.id}>
                <div style={{ minWidth: 0 }}>
                  <span className="ghab-nm" title={h.name}>
                    {h.name}
                  </span>
                  <span className={'ghab-wk' + (ok ? ' ok' : '')}>
                    {wn}/{h.perWeek} buổi tuần này
                    {ok && <Icon name="check" size={12} />}
                  </span>
                </div>
                <button type="button" className="ghab-x" aria-label={`Bỏ gắn ${h.name}`} title="Bỏ gắn khỏi mục tiêu" onClick={() => unlinkHabit(h.id)}>
                  <Icon name="x" size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {mode !== null && candidates.length > 0 && (
        <div className="ghab-tabs" role="tablist" aria-label="Cách thêm thói quen">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pick'}
            className={mode === 'pick' ? 'on' : ''}
            onClick={() => {
              setMode('pick');
              setError(null);
            }}
          >
            Gắn có sẵn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'new'}
            className={mode === 'new' ? 'on' : ''}
            onClick={() => {
              setMode('new');
              setError(null);
            }}
          >
            Tạo mới
          </button>
        </div>
      )}
      {mode === 'pick' && candidates.length > 0 && (
        <div className="ghab-pick" role="group" aria-label="Chọn thói quen để gắn">
          {candidates.map((h) => {
            const on = goalOfHabit(h, goals);
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  linkHabitToGoal(h.id, goal.id);
                  setMode(null);
                }}
              >
                {h.name}
                {on && <span>đang ở “{on.title}”, bấm để chuyển sang đây</span>}
              </button>
            );
          })}
        </div>
      )}
      {mode === 'new' && (
        <div
          className="ghab-new"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.stopPropagation();
              setMode(null);
            }
          }}
        >
          <input
            autoFocus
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
          <div className="ghab-per" role="group" aria-label="Số buổi mỗi tuần">
            {PERS.map((n) => (
              <button key={n} type="button" className={n === perWeek ? 'on' : ''} aria-pressed={n === perWeek} onClick={() => setPerWeek(n)}>
                {n}
              </button>
            ))}
            <span>buổi/tuần</span>
          </div>
          {error && (
            <div className="ghab-err" role="alert">
              {error}
            </div>
          )}
          <div className="row">
            <button className="b sm w" type="button" onClick={create}>
              Thêm
            </button>
            <button className="b sm" type="button" onClick={() => setMode(null)}>
              Hủy
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
