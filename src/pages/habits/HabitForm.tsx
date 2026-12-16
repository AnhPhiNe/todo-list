import { useRef, useState } from 'react';
import { TimeInput } from '../../components/DateTimeFields';
import { Icon } from '../../components/Icon';
import { goalOfHabit, MAX_NAME, restPerWeek } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, parseClockLoose } from '../../lib/time';
import type { HabitForm as Form, HabitResult } from '../../store/habits';
import type { Goal, Habit, Label } from '../../store/types';
import { Sheet } from '../../ui/Sheet';
import { Fld, Fold, LabelChips, PickRow, Seg } from './s3';

interface Props {
  /** null = thói quen mới */
  habit: Habit | null;
  labels: Label[];
  /** có thì cho chọn mục tiêu thói quen giúp đạt */
  goals?: Goal[];
  defaultLabelId: string;
  /** tên điền sẵn khi tạo mới (chạm gợi ý ở trang trống) */
  initialName?: string;
  /** trả về lỗi (hiện ngay trong form) hoặc thành công (form tự đóng) */
  onSubmit: (form: Form) => HabitResult;
  /** có thì hiện "Xóa thói quen" ở form Sửa (hỏi lại một lần) */
  onDelete?: () => void;
  onClose: () => void;
}

const PERS = [1, 2, 3, 4, 5, 6, 7].map((n) => [String(n), String(n)] as const);

/** Form Thói quen mới / Sửa: hộp giữa màn hình (máy tính) hoặc bảng trượt dưới (điện thoại). Enter lưu, Esc đóng. */
export function HabitFormModal({ habit, labels, goals, defaultLabelId, initialName, onSubmit, onDelete, onClose }: Props) {
  const [name, setName] = useState(habit?.name ?? initialName ?? '');
  const [labelId, setLabelId] = useState(habit?.labelId ?? defaultLabelId);
  const [perWeek, setPerWeek] = useState(habit?.perWeek ?? 5);
  const [at, setAt] = useState(habit ? (habit.at ?? '') : '07:00');
  const [atResetKey, setAtResetKey] = useState(0);
  const [goalId, setGoalId] = useState(() => (habit && goals ? (goalOfHabit(habit, goals)?.id ?? '') : ''));
  const [goalOpen, setGoalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const atRef = useRef<HTMLInputElement>(null);

  // chỉ hiện mục Mục tiêu khi có mục tiêu đang theo đuổi (hoặc thói quen đang gắn với một mục tiêu)
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);

  const save = () => {
    // đọc trực tiếp giá trị đang gõ ở ô giờ để không bỏ sót lỗi giờ sai khi bấm Lưu ngay chưa blur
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
  const goalName = goalChoices.find((g) => g.id === goalId)?.title;
  const title = habit ? 'Sửa thói quen' : 'Thói quen mới';

  return (
    <Sheet
      open
      tall
      title={title}
      className="s3-sheet"
      onClose={onClose}
      initialFocus={nameRef}
      footer={
        <div className="s3 s3f">
          <button type="button" className="btn" onClick={save}>
            {habit ? 'Lưu' : 'Thêm thói quen'}
          </button>
          <button type="button" className="tbtn" onClick={onClose}>
            Hủy
          </button>
        </div>
      }
    >
      <div className="s3" onKeyDown={onKey}>
        <Fld label="Tên thói quen">
          <input
            ref={nameRef}
            className="inp big"
            value={name}
            maxLength={MAX_NAME}
            placeholder="Tên thói quen, vd: Chạy bộ 3 km"
            aria-label="Tên thói quen"
            autoComplete="off"
            aria-invalid={error?.field === 'name'}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
          />
        </Fld>

        <Fld label="Số buổi mỗi tuần" hint={rest === 0 ? 'Mỗi ngày, không có ngày nghỉ.' : <>Được nghỉ <b>{rest} ngày</b> mỗi tuần mà không mất chuỗi.</>}>
          <Seg label="Số buổi mỗi tuần" items={PERS} value={String(perWeek)} onPick={(k) => setPerWeek(+k)} />
        </Fld>

        <Fld label="Giờ nhắc">
          <div className="inWrap">
            <TimeInput
              key={atResetKey}
              ref={atRef}
              id="hf-at"
              className="inp t"
              value={at}
              placeholder="Không nhắc"
              aria-label="Giờ nhắc"
              aria-invalid={error?.field === 'at'}
              onChange={(v) => {
                setAt(v);
                if (error) setError(null);
              }}
            />
            {at && (
              <button type="button" className="clr" aria-label="Xóa giờ nhắc" title="Xóa giờ nhắc" onClick={clearTime}>
                <Icon name="x" />
              </button>
            )}
          </div>
        </Fld>

        <Fld label="Nhãn">
          <LabelChips labels={labels} value={labelId} onChange={setLabelId} />
        </Fld>

        {goalChoices.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <Fold title="Giúp đạt mục tiêu" summary={goalName ?? 'Không gắn'} open={goalOpen} onToggle={() => setGoalOpen((v) => !v)}>
              <ul className="pickList" role="radiogroup" aria-label="Giúp đạt mục tiêu">
                <li>
                  <PickRow on={!goalId} onClick={() => setGoalId('')}>
                    Không gắn
                  </PickRow>
                </li>
                {goalChoices.map((g) => (
                  <li key={g.id}>
                    <PickRow on={goalId === g.id} onClick={() => setGoalId(g.id)}>
                      {g.title}
                    </PickRow>
                  </li>
                ))}
              </ul>
            </Fold>
          </div>
        )}

        {error && (
          <div className="perr" role="alert">
            {error.msg}
          </div>
        )}

        {habit && onDelete && !confirmDel && (
          <button type="button" className="tbtn delLink" onClick={() => setConfirmDel(true)}>
            <Icon name="trash" />
            Xóa thói quen
          </button>
        )}
        {habit && onDelete && confirmDel && (
          <div className="conf" role="alertdialog" aria-label="Xác nhận xóa thói quen" style={{ marginTop: 18 }}>
            Xóa thói quen <b>“{habit.name}”</b>? Chuỗi và lịch sử sẽ mất, bạn vẫn Hoàn tác được ngay sau đó.
            <div className="row">
              <button type="button" className="tbtn lte" onClick={onDelete}>
                Xóa thói quen
              </button>
              <button type="button" className="tbtn" onClick={() => setConfirmDel(false)}>
                Giữ lại
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export const HabitFormPop = HabitFormModal;
