import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/Icon';
import { TimeInput } from '../../components/DateTimeFields';
import { goalOfHabit, MAX_NAME, restPerWeek } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import type { HabitForm as Form, HabitResult } from '../../store/habits';
import type { Goal, Habit, Label } from '../../store/types';

interface Props {
  /** null = thói quen mới */
  habit: Habit | null;
  labels: Label[];
  /** có thì cho chọn mục tiêu thói quen giúp đạt */
  goals?: Goal[];
  defaultLabelId: string;
  x: number;
  y: number;
  /** trả về lỗi (hiện ngay trong cửa sổ) hoặc thành công (cửa sổ tự đóng) */
  onSubmit: (form: Form) => HabitResult;
  onClose: () => void;
}

const PERS = [1, 2, 3, 4, 5, 6, 7];

/** Cửa sổ nổi thêm hoặc sửa thói quen: tên, nhãn, số buổi mỗi tuần, giờ nhắc. Enter lưu, Esc đóng. */
export function HabitFormPop({ habit, labels, goals, defaultLabelId, x, y, onSubmit, onClose }: Props) {
  const [name, setName] = useState(habit?.name ?? '');
  const [labelId, setLabelId] = useState(habit?.labelId ?? defaultLabelId);
  const [perWeek, setPerWeek] = useState(habit?.perWeek ?? 5);
  const [at, setAt] = useState(habit ? (habit.at ?? '') : '07:00');
  const [goalId, setGoalId] = useState(() => (habit && goals ? (goalOfHabit(habit, goals)?.id ?? '') : ''));
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const atRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  // chỉ hiện ô Mục tiêu khi có mục tiêu đang theo đuổi (hoặc thói quen đang gắn với một mục tiêu)
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // bấm ra ngoài thì đóng (không lưu)
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (popRef.current && !popRef.current.contains(t) && !t.closest('[data-hpop-opener]')) onClose();
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [onClose]);

  const save = () => {
    const r = onSubmit({ name, labelId, perWeek, at, ...(goalChoices.length ? { goalId: goalId || null } : {}) });
    if (r.ok) return;
    setError({ msg: r.error, field: r.field });
    if (r.field === 'at') atRef.current?.focus();
    else nameRef.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (e.nativeEvent.isComposing) return;
      e.stopPropagation();
      onClose();
    } else if (isRealEnter(e) && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      save();
    }
  };

  const rest = restPerWeek(perWeek);
  return createPortal(
    <div className="pg-habits" style={{ display: 'contents' }}>
      <div ref={popRef} className="pop show" style={{ left: x, top: y }} role="dialog" aria-label={habit ? 'Sửa thói quen' : 'Thói quen mới'} onKeyDown={onKey}>
        <div className="pop-hd">
          <h4>{habit ? 'Sửa thói quen' : 'Thói quen mới'}</h4>
          <button type="button" className="nx" aria-label="Đóng" onClick={onClose}>
            <Icon name="x" size={15} />
          </button>
        </div>
        <label htmlFor="hf-name">Tên</label>
        <input
          ref={nameRef}
          id="hf-name"
          value={name}
          maxLength={MAX_NAME}
          placeholder="Ví dụ: Chạy bộ 3 km"
          autoComplete="off"
          aria-invalid={error?.field === 'name'}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
        />
        <label>Nhãn</label>
        <div className="pj" role="group" aria-label="Nhãn">
          {labels.map((l) => (
            <button key={l.id} type="button" className={l.id === labelId ? 'on' : ''} aria-pressed={l.id === labelId} onClick={() => setLabelId(l.id)}>
              <i style={{ background: l.color }} />
              {l.name}
            </button>
          ))}
        </div>
        <label>Số lần mỗi tuần</label>
        <div className="per" role="group" aria-label="Số lần mỗi tuần">
          {PERS.map((n) => (
            <button key={n} type="button" className={n === perWeek ? 'on' : ''} aria-pressed={n === perWeek} onClick={() => setPerWeek(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="pnote">{rest === 0 ? 'Mỗi ngày, không có ngày nghỉ.' : `Được nghỉ ${rest} ngày mỗi tuần mà không mất chuỗi.`}</div>
        <label htmlFor="hf-at">Giờ nhắc</label>
        <TimeInput
          ref={atRef}
          id="hf-at"
          value={at}
          aria-invalid={error?.field === 'at'}
          onChange={(v) => {
            setAt(v);
            if (error) setError(null);
          }}
        />
        <div className="pnote">Để trống nếu không cần nhắc.</div>
        {goalChoices.length > 0 && (
          <>
            <label htmlFor="hf-goal">Giúp đạt mục tiêu</label>
            <select id="hf-goal" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">Không gắn</option>
              {goalChoices.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </>
        )}
        {error && (
          <div className="perr" role="alert">
            {error.msg}
          </div>
        )}
        <div className="pa">
          <button className="b sm w" type="button" onClick={save}>
            Lưu
          </button>
          <button className="b sm" type="button" onClick={onClose}>
            Hủy
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
