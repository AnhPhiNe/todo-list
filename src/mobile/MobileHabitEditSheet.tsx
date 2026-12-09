import { useRef, useState } from 'react';
import { TimeInput } from '../components/DateTimeFields';
import { goalOfHabit, restPerWeek } from '../lib/habits';
import { fmtClock, parseClockLoose } from '../lib/time';
import { updateHabit } from '../store/habits';
import type { Goal, Habit, Label } from '../store/types';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import './goals-habits-m.css';

const HABIT_PERS = [1, 2, 3, 4, 5, 6, 7];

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
  const atRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(habit.name);
  const [perWeek, setPerWeek] = useState(habit.perWeek);
  const [at, setAt] = useState(habit.at ?? '');
  const [atKey, setAtKey] = useState(0);
  const [labelId, setLabelId] = useState(habit.labelId);
  const [goalId, setGoalId] = useState(() => (goals ? (goalOfHabit(habit, goals)?.id ?? '') : ''));
  const [err, setErr] = useState<string | null>(null);
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);
  const rest = restPerWeek(perWeek);

  const save = () => {
    let finalAt = at;
    if (atRef.current && atRef.current.type === 'text') {
      const raw = atRef.current.value.trim();
      if (!raw) finalAt = '';
      else {
        const parsed = parseClockLoose(raw);
        finalAt = parsed !== null ? fmtClock(parsed) : raw;
      }
    }
    const res = updateHabit(habit.id, { name, perWeek, at: finalAt, labelId, ...(goalChoices.length ? { goalId: goalId || null } : {}) });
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
          <button type="button" className="m-icon-btn" onClick={onClose} aria-label="Đóng">
            <MIcon name="x" size={17} />
          </button>
        </div>

        <label className="m-edit-label">
          Tên thói quen
          <input
            ref={nameRef}
            className="m-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (err) setErr(null);
            }}
            placeholder="vd: Uống đủ 2 lít nước"
            aria-label="Tên thói quen"
          />
        </label>

        <div>
          <div className="m-edit-label" style={{ marginBottom: 6 }}>
            Số buổi mỗi tuần
          </div>
          <div className="m-ghab-per" role="group" aria-label="Số buổi mỗi tuần">
            {HABIT_PERS.map((n) => (
              <button key={n} type="button" aria-pressed={n === perWeek} className={`m-btn m-num${n === perWeek ? ' m-btn--primary' : ''}`} onClick={() => setPerWeek(n)}>
                {n}
              </button>
            ))}
          </div>
          <div className="m-hnote">{rest === 0 ? 'Mỗi ngày, không có ngày nghỉ.' : `Được nghỉ ${rest} ngày mỗi tuần mà không mất chuỗi.`}</div>
        </div>

        <div className="m-edit-label">
          <label htmlFor="m-edit-at">Giờ nhắc (tùy chọn)</label>
          <div className="m-htime-wrap">
            <TimeInput
              key={atKey}
              ref={atRef}
              id="m-edit-at"
              className="m-input m-num"
              value={at}
              placeholder="Không nhắc"
              onChange={(v) => {
                setAt(v);
                if (err) setErr(null);
              }}
              aria-label="Giờ nhắc"
            />
            {at && (
              <button
                type="button"
                className="m-htime-clr"
                aria-label="Xóa giờ nhắc"
                onClick={() => {
                  setAt('');
                  setAtKey((k) => k + 1);
                }}
              >
                <MIcon name="x" size={14} />
              </button>
            )}
          </div>
        </div>

        <div>
          <div className="m-edit-label" style={{ marginBottom: 6 }}>
            Nhãn
          </div>
          <div className="m-edit-labels" role="group" aria-label="Nhãn">
            {labels.map((l) => (
              <button key={l.id} type="button" aria-pressed={labelId === l.id} className={`m-btn${labelId === l.id ? ' m-btn--primary' : ''}`} onClick={() => setLabelId(l.id)}>
                <i style={{ background: l.color }} aria-hidden="true" /> {l.name}
              </button>
            ))}
          </div>
        </div>

        {goalChoices.length > 0 && (
          <div className="m-edit-label">
            <label htmlFor="m-edit-goal">Giúp đạt mục tiêu</label>
            <span className={'m-hselect-wrap' + (goalId ? ' has-val' : '')}>
              <span className="m-hselect-txt" aria-hidden="true">
                {goalChoices.find((g) => g.id === goalId)?.title ?? 'Không gắn'}
              </span>
              <span className="m-hselect-ic" aria-hidden="true">
                <MIcon name="chevD" size={15} />
              </span>
              <select id="m-edit-goal" className="m-hselect-native" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">Không gắn</option>
                {goalChoices.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </span>
          </div>
        )}

        {err && (
          <div className="m-edit-hint" role="alert">
            {err}
          </div>
        )}

        <div className="m-edit-actions">
          <button type="button" className="m-btn" onClick={onClose}>
            Hủy
          </button>
          <button type="button" className="m-btn m-btn--primary" onClick={save}>
            Lưu
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
