import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TimeInput } from '../../components/DateTimeFields';
import { Icon } from '../../components/Icon';
import { useDialogFocus } from '../../components/useDialogFocus';
import { goalOfHabit, MAX_NAME, restPerWeek } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, parseClockLoose } from '../../lib/time';
import type { HabitForm as Form, HabitResult } from '../../store/habits';
import type { Goal, Habit, Label } from '../../store/types';

interface Props {
  /** null = thói quen mới */
  habit: Habit | null;
  labels: Label[];
  /** có thì cho chọn mục tiêu thói quen giúp đạt */
  goals?: Goal[];
  defaultLabelId: string;
  /** trả về lỗi (hiện ngay trong hộp thoại) hoặc thành công (hộp thoại tự đóng) */
  onSubmit: (form: Form) => HabitResult;
  onClose: () => void;
}

const PERS = [1, 2, 3, 4, 5, 6, 7];

/** Hộp thoại kính căn giữa thêm hoặc sửa thói quen: tên, nhãn, số buổi mỗi tuần, giờ nhắc và mục tiêu. Enter lưu, Esc đóng. */
export function HabitFormModal({ habit, labels, goals, defaultLabelId, onSubmit, onClose }: Props) {
  const [name, setName] = useState(habit?.name ?? '');
  const [labelId, setLabelId] = useState(habit?.labelId ?? defaultLabelId);
  const [perWeek, setPerWeek] = useState(habit?.perWeek ?? 5);
  const [at, setAt] = useState(habit ? (habit.at ?? '') : '07:00');
  const [atResetKey, setAtResetKey] = useState(0);
  const [goalId, setGoalId] = useState(() => (habit && goals ? (goalOfHabit(habit, goals)?.id ?? '') : ''));
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const atRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogFocus(true, onClose, nameRef);

  // chỉ hiện ô Mục tiêu khi có mục tiêu đang theo đuổi (hoặc thói quen đang gắn với một mục tiêu)
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);
  const activeColor = labels.find((l) => l.id === labelId)?.color ?? '#7CE3B0';

  const save = () => {
    // đọc trực tiếp giá trị đang gõ ở ô giờ (nếu là text) để không bỏ sót lỗi giờ sai khi bấm Lưu ngay chưa blur
    let finalAt = at;
    if (atRef.current && atRef.current.type === 'text') {
      const raw = atRef.current.value.trim();
      if (!raw) finalAt = '';
      else {
        const parsed = parseClockLoose(raw);
        finalAt = parsed !== null ? fmtClock(parsed) : raw;
      }
    }
    const r = onSubmit({ name, labelId, perWeek, at: finalAt, ...(goalChoices.length ? { goalId: goalId || null } : {}) });
    if (r.ok) return;
    setError({ msg: r.error, field: r.field });
    if (r.field === 'at') atRef.current?.focus();
    else nameRef.current?.focus();
  };

  const clearTime = () => {
    setAt('');
    setAtResetKey((k) => k + 1);
    if (error?.field === 'at') setError(null);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (isRealEnter(e) && (e.target as HTMLElement).tagName === 'INPUT') {
      e.preventDefault();
      save();
    }
  };

  const rest = restPerWeek(perWeek);

  return createPortal(
    <div className="pg-habits" style={{ display: 'contents' }}>
      <div
        className="hscrim"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={dialogRef}
          className="hmod"
          role="dialog"
          aria-modal="true"
          aria-label={habit ? 'Sửa thói quen' : 'Thói quen mới'}
          tabIndex={-1}
          onKeyDown={onKey}
        >
          <div className="hmod-top">
            <div className="hmod-hd">
              <h4>
                <i className="hmod-dot" style={{ background: activeColor }} aria-hidden="true" />
                {habit ? 'Sửa thói quen' : 'Thói quen mới'}
              </h4>
              <button type="button" className="nx" aria-label="Đóng" onClick={onClose}>
                <Icon name="x" size={16} />
              </button>
            </div>
            <label className="sr-only" htmlFor="hf-name">
              Tên
            </label>
            <input
              ref={nameRef}
              id="hf-name"
              className="hmod-big"
              value={name}
              maxLength={MAX_NAME}
              placeholder="Tên thói quen, vd: Chạy bộ 3 km"
              autoComplete="off"
              aria-invalid={error?.field === 'name'}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
            />
          </div>

          <div className="hmod-body">
            <div>
              <span className="hmod-lbl">Nhãn</span>
              <div className="pj" role="group" aria-label="Nhãn">
                {labels.map((l) => (
                  <button key={l.id} type="button" className={l.id === labelId ? 'on' : ''} aria-pressed={l.id === labelId} onClick={() => setLabelId(l.id)}>
                    <i style={{ background: l.color }} aria-hidden="true" />
                    {l.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="hmod-lbl">Số lần mỗi tuần</span>
              <div className="per" role="group" aria-label="Số lần mỗi tuần">
                {PERS.map((n) => (
                  <button key={n} type="button" className={n === perWeek ? 'on' : ''} aria-pressed={n === perWeek} onClick={() => setPerWeek(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <div className="pnote">{rest === 0 ? 'Mỗi ngày, không có ngày nghỉ.' : `Được nghỉ ${rest} ngày mỗi tuần mà không mất chuỗi.`}</div>
            </div>

            <div className={goalChoices.length > 0 ? 'hmod-2col' : undefined}>
              <div>
                <label className="hmod-lbl" htmlFor="hf-at">
                  Giờ nhắc
                </label>
                <div className={'htime-wrap' + (error?.field === 'at' ? ' invalid' : '')}>
                  <TimeInput
                    key={atResetKey}
                    ref={atRef}
                    id="hf-at"
                    value={at}
                    placeholder="Không nhắc"
                    aria-invalid={error?.field === 'at'}
                    onChange={(v) => {
                      setAt(v);
                      if (error) setError(null);
                    }}
                  />
                  {at && (
                    <button type="button" className="htime-clr" aria-label="Xóa giờ nhắc" title="Xóa giờ nhắc" onClick={clearTime}>
                      <Icon name="x" size={13} />
                    </button>
                  )}
                </div>
              </div>

              {goalChoices.length > 0 && (
                <div>
                  <label className="hmod-lbl" htmlFor="hf-goal">
                    Giúp đạt mục tiêu
                  </label>
                  <span className={'hmod-sel-wrap' + (goalId ? ' has-val' : '')}>
                    <span className="hmod-sel-txt" aria-hidden="true">
                      {goalChoices.find((g) => g.id === goalId)?.title ?? 'Không gắn'}
                    </span>
                    <span className="hmod-sel-ic" aria-hidden="true">
                      <Icon name="chevD" size={14} />
                    </span>
                    <select id="hf-goal" className="hmod-sel" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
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
            </div>

            {error && (
              <div className="perr" role="alert">
                {error.msg}
              </div>
            )}
          </div>

          <div className="hmod-ft">
            <span className="hmod-kb">
              <kbd>Enter</kbd> để lưu · <kbd>Esc</kbd> để đóng
            </span>
            <div className="pa">
              <button className="b sm" type="button" onClick={onClose}>
                Hủy
              </button>
              <button className="b sm w" type="button" onClick={save}>
                Lưu
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export const HabitFormPop = HabitFormModal;
