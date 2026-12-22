import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { addMonthsKeepDay, MAX_HOURS_PER_WEEK, maxDue, validateGoalForm } from '../../lib/goals';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, goalExtrasSummary, hasGoalExtras, type GoalExample } from '../../lib/goalForm';
import { isRealEnter } from '../../lib/keys';
import { type IsoDate } from '../../lib/time';
import { addMilestone, createGoal, deleteGoal, deleteMilestone, moveMilestone, updateGoal, updateMilestone } from '../../store/goals';
import { useStore } from '../../store/store';
import type { Goal, Label } from '../../store/types';
import { Sheet } from '../../ui/Sheet';
import { Fld, Fold, LabelChips, Seg } from '../habits/s3';

type DueKey = '1' | '3' | '6' | 'pick';
const DUE_ITEMS: ReadonlyArray<readonly [DueKey, string]> = [['1', '1 tháng'], ['3', '3 tháng'], ['6', '6 tháng'], ['pick', 'Tự chọn']];
const HOUR_ITEMS: ReadonlyArray<readonly [string, string]> = [['2', '2'], ['4', '4'], ['6', '6'], ['10', '10'], ['x', 'Khác']];
const PRESET_HOURS = [2, 4, 6, 10];

interface Props {
  editing: Goal | null;
  labels: Label[];
  td: IsoDate;
  /** tên điền sẵn (chạm gợi ý ở trang trống) */
  example?: GoalExample | null;
  onClose: () => void;
  onSaved: (id: string | null) => void;
}

/** Form Mục tiêu mới / Sửa: tên, hạn (nhóm phân đoạn), nhãn, "Chia chặng" và "Thêm chi tiết" gập; chân bảng cố định nút chính + Hủy. */
export function GoalForm({ editing, labels, td, example, onClose, onSaved }: Props) {
  const defLabel = defaultGoalLabel(labels);
  const ex0 = !editing ? example : null;
  const [title, setTitle] = useState(editing?.title ?? ex0?.title ?? '');
  const [doneWhen, setDoneWhen] = useState(editing?.doneWhen ?? ex0?.doneWhen ?? '');
  const [why, setWhy] = useState(editing?.why ?? '');
  const [due, setDue] = useState<IsoDate>(editing?.due ?? addMonthsKeepDay(td, ex0?.months ?? 3));
  const [dueKey, setDueKey] = useState<DueKey>(editing ? 'pick' : ex0 && [1, 3, 6].includes(ex0.months) ? (String(ex0.months) as DueKey) : ex0 ? 'pick' : '3');
  const [hours, setHours] = useState(editing?.hours ?? ex0?.hours ?? DEFAULT_GOAL_HOURS);
  const [hOther, setHOther] = useState(() => !PRESET_HOURS.includes(editing?.hours ?? ex0?.hours ?? DEFAULT_GOAL_HOURS));
  const [hDraft, setHDraft] = useState(String(editing?.hours ?? ex0?.hours ?? DEFAULT_GOAL_HOURS));
  const [labelId, setLabelId] = useState(editing?.labelId ?? (ex0 ? exampleLabelId(ex0, labels, defLabel) : defLabel));
  const [more, setMore] = useState(() => !!editing && hasGoalExtras({ hours: editing.hours ?? DEFAULT_GOAL_HOURS, labelId: editing.labelId, why: editing.why ?? '' }, defLabel));
  const [stagesOpen, setStagesOpen] = useState(false);
  const [draftStages, setDraftStages] = useState<string[]>(['', '']);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const caretToEnd = useRef(!!ex0);

  const hints = validateGoalForm({ title, doneWhen, due, hours }, td);
  const showExamples = !editing && !title.trim() && !doneWhen.trim();
  const filledStages = draftStages.map((s) => s.trim()).filter(Boolean);

  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = nameRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const applyExample = (e: GoalExample) => {
    setTitle(e.title);
    setDoneWhen(e.doneWhen);
    setDue(addMonthsKeepDay(td, e.months));
    setDueKey([1, 3, 6].includes(e.months) ? (String(e.months) as DueKey) : 'pick');
    setHours(e.hours);
    setHDraft(String(e.hours));
    setHOther(!PRESET_HOURS.includes(e.hours));
    setLabelId((cur) => exampleLabelId(e, labels, cur));
    caretToEnd.current = true;
  };

  const pickDue = (k: DueKey) => {
    setDueKey(k);
    if (k !== 'pick') setDue(addMonthsKeepDay(td, +k));
  };
  const pickHours = (k: string) => {
    if (k === 'x') {
      setHOther(true);
      return;
    }
    setHOther(false);
    setHours(+k);
    setHDraft(k);
  };

  const submit = () => {
    if (!hints.valid) return;
    const input = {
      title,
      doneWhen,
      hours,
      labelId,
      why,
      due,
      ...(!editing && filledStages.length ? { stages: filledStages.map((s) => ({ title: s })) } : {}),
    };
    if (editing) {
      updateGoal(editing.id, input);
      onSaved(null);
    } else {
      onSaved(createGoal(input));
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (isRealEnter(e) && (e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'date') {
      e.preventDefault();
      submit();
    }
  };

  return (
    <Sheet
      open
      tall
      title={editing ? 'Sửa mục tiêu' : 'Mục tiêu mới'}
      className="s3-sheet"
      onClose={onClose}
      initialFocus={nameRef}
      footer={
        <div className="s3 s3f">
          <button type="button" className="btn" disabled={!hints.valid} onClick={submit}>
            {editing ? 'Lưu' : 'Tạo mục tiêu'}
          </button>
          <button type="button" className="tbtn" onClick={onClose}>
            Hủy
          </button>
        </div>
      }
    >
      <div className="s3" onKeyDown={onKey}>
        <Fld label="Tên mục tiêu">
          <input ref={nameRef} className="inp big" placeholder="Tên mục tiêu, vd: Đạt TOEIC 900+" aria-label="Tên mục tiêu" value={title} autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
          {showExamples && (
            <div className="tryRow" role="group" aria-label="Ví dụ mục tiêu">
              <span>Thử ví dụ</span>
              {GOAL_EXAMPLES.map((x) => (
                <button key={x.title} type="button" className="tbtn" title={`Đích cụ thể: ${x.doneWhen}`} onClick={() => applyExample(x)}>
                  {x.title}
                </button>
              ))}
            </div>
          )}
        </Fld>

        <Fld
          label="Hạn chót"
          warn={hints.time.tone === 'warn'}
          hint={hints.time.text}
        >
          <Seg label="Hạn chót" items={DUE_ITEMS} value={dueKey} onPick={pickDue} />
          {dueKey === 'pick' && (
            <div className="inpRow" style={{ marginTop: 10 }}>
              <input type="date" lang="vi" className="inp t" style={{ width: '11em' }} value={due} min={td} max={maxDue(td)} aria-label="Hạn chót (ngày)" onChange={(e) => e.target.value && setDue(e.target.value)} />
            </div>
          )}
        </Fld>

        <Fld label="Nhãn">
          <LabelChips labels={labels} value={labelId} onChange={setLabelId} />
        </Fld>

        <div style={{ marginTop: 14 }}>
          {!editing && (
            <Fold title="Chia chặng" summary={filledStages.length ? `${filledStages.length} chặng sẽ tạo sẵn` : 'Không bắt buộc'} open={stagesOpen} onToggle={() => setStagesOpen((v) => !v)}>
              {draftStages.map((val, idx) => (
                <div key={idx} className="stRow">
                  <span className="n">{idx + 1}</span>
                  <input className="inp" value={val} placeholder={`Tên chặng ${idx + 1}…`} aria-label={`Chặng ${idx + 1}`} onChange={(e) => setDraftStages((list) => list.map((x, j) => (j === idx ? e.target.value : x)))} />
                  <button
                    type="button"
                    className="rm"
                    aria-label={`Bỏ chặng ${idx + 1}`}
                    onClick={() => {
                      if (draftStages.length > 1) setDraftStages((list) => list.filter((_, j) => j !== idx));
                      else setDraftStages(['']);
                    }}
                  >
                    <Icon name="x" />
                  </button>
                </div>
              ))}
              {draftStages.length < 6 && (
                <button type="button" className="tbtn acc" style={{ margin: '8px 0 0 -12px' }} onClick={() => setDraftStages((list) => [...list, ''])}>
                  <Icon name="plus" />
                  Thêm chặng
                </button>
              )}
            </Fold>
          )}
          {editing && <StagesEditor goal={editing} />}

          <Fold title="Thêm chi tiết" summary={goalExtrasSummary({ hours, labelId, why }, labels)} open={more} onToggle={() => setMore((v) => !v)}>
            <div className="fld" style={{ marginTop: 6 }}>
              <span className="eyebrow">
                Đích cụ thể<span className="opt">Không bắt buộc</span>
              </span>
              <input className="inp" placeholder="Vd: 750 điểm, hoàn thành 10 đề ETS…" aria-label="Đích cụ thể" value={doneWhen} onChange={(e) => setDoneWhen(e.target.value)} />
              {hints.doneWhen && <div className="hint w">{hints.doneWhen}</div>}
            </div>
            <div className="fld">
              <span className="eyebrow">Giờ mỗi tuần</span>
              <Seg label="Giờ mỗi tuần" items={HOUR_ITEMS} value={hOther ? 'x' : String(hours)} onPick={pickHours} />
              {hOther && (
                <div className="inpRow" style={{ marginTop: 10 }}>
                  <input
                    className="inp n"
                    type="number"
                    min={1}
                    max={MAX_HOURS_PER_WEEK}
                    step={1}
                    aria-label="Số giờ mỗi tuần"
                    value={hDraft}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setHDraft(e.target.value);
                      const v = Math.round(+e.target.value);
                      if (e.target.value !== '' && v >= 1 && v <= MAX_HOURS_PER_WEEK) setHours(v);
                    }}
                    onBlur={() => setHDraft(String(hours))}
                  />
                  <span>giờ mỗi tuần</span>
                </div>
              )}
            </div>
            <div className="fld">
              <span className="eyebrow">
                Lý do<span className="opt">Không bắt buộc</span>
              </span>
              <input className="inp" placeholder="Giúp bạn nhớ vì sao bắt đầu" aria-label="Lý do" value={why} onChange={(e) => setWhy(e.target.value)} />
            </div>
          </Fold>
        </div>

        {editing && !confirmDelete && (
          <button type="button" className="tbtn delLink" onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" />
            Xóa mục tiêu
          </button>
        )}
        {editing && confirmDelete && (
          <div className="conf" role="alertdialog" aria-label="Xác nhận xóa mục tiêu" style={{ marginTop: 18 }}>
            Xóa mục tiêu <b>“{editing.title}”</b>? Các chặng sẽ bị xóa; việc đã đưa lên Lịch hoặc Hộp việc vẫn được giữ nguyên. Bạn vẫn có thể Hoàn tác ngay sau đó.
            <div className="row">
              <button
                type="button"
                className="tbtn lte"
                onClick={() => {
                  deleteGoal(editing.id);
                  onSaved(null);
                }}
              >
                Xóa mục tiêu
              </button>
              <button type="button" className="tbtn" onClick={() => setConfirmDelete(false)}>
                Giữ lại
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Mục gập "Các chặng" của form Sửa: đổi tên, hạn riêng, đẩy lên/xuống, xóa, thêm chặng. Mỗi thao tác lưu ngay (Hoàn tác được). */
function StagesEditor({ goal: g0 }: { goal: Goal }) {
  const goal = useStore((s) => s.data.goals.find((x) => x.id === g0.id)) ?? g0;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const last = goal.milestones.length - 1;
  const add = () => {
    if (addMilestone(goal.id, name)) setName('');
  };
  return (
    <Fold title="Các chặng" summary={goal.milestones.length ? `${goal.milestones.length} chặng` : 'Chưa có'} open={open} onToggle={() => setOpen((v) => !v)}>
      {goal.milestones.map((m, i) => (
        <div key={m.id} className="stEd">
          <div className="stRow">
            <span className="n">{i + 1}</span>
            <input
              className="inp"
              defaultValue={m.title}
              aria-label={`Tên chặng ${i + 1}`}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (!v) e.target.value = m.title;
                else if (v !== m.title) updateMilestone(goal.id, m.id, { title: v });
              }}
              onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), e.stopPropagation(), e.currentTarget.blur())}
            />
            <button type="button" className="rm" disabled={i === 0} aria-label={`Đẩy chặng ${m.title} lên trên`} onClick={() => moveMilestone(goal.id, m.id, -1)}>
              <Icon name="chevU" />
            </button>
            <button type="button" className="rm" disabled={i === last} aria-label={`Đẩy chặng ${m.title} xuống dưới`} onClick={() => moveMilestone(goal.id, m.id, 1)}>
              <Icon name="chevD" />
            </button>
            <button type="button" className="rm" aria-label={`Xóa chặng ${m.title}`} onClick={() => deleteMilestone(goal.id, m.id)}>
              <Icon name="trash" />
            </button>
          </div>
          <div className="stDue">
            <span>Hạn chặng</span>
            <input type="date" lang="vi" className="inp" value={m.due ?? ''} max={goal.due} aria-label={`Hạn chặng ${m.title}`} onChange={(e) => updateMilestone(goal.id, m.id, { due: e.target.value })} />
            {m.due && (
              <button type="button" className="rm" aria-label={`Xóa hạn chặng ${m.title}`} onClick={() => updateMilestone(goal.id, m.id, { due: '' })}>
                <Icon name="x" />
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="stRow" style={{ marginTop: 10 }}>
        <span className="n" />
        <input className="inp" value={name} placeholder="Tên chặng mới…" aria-label="Tên chặng mới" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), e.stopPropagation(), add())} />
        <button type="button" className="tbtn acc" disabled={!name.trim()} onClick={add}>
          Thêm
        </button>
      </div>
    </Fold>
  );
}
