import { useEffect, useRef, useState } from 'react';
import { chiO } from '../../ui/chiO';
import { useNhap } from '../../lib/giuNhap';
import { DateInput } from '../../components/DateTimeFields';
import { Icon } from '../../components/Icon';
import { CauViec, OBuoc, rungVat, thaXuongHo, useCaoEm, useKhiDoi, VatForm } from '../../components/task-form/moi';
import { DuongChang, HanMuc, type HanKey } from '../../components/task-form/muc-tieu';
import { LabelSwatches } from '../../components/task-form/parts';
import { docMucTieu } from '../../lib/docCau';
import { addMonthsKeepDay, MAX_HOURS_PER_WEEK, validateGoalForm } from '../../lib/goals';
import { DEFAULT_GOAL_HOURS, defaultGoalLabel, exampleLabelId, GOAL_EXAMPLES, type GoalExample } from '../../lib/goalForm';
import { isRealEnter } from '../../lib/keys';
import { diffDays, fmtDayMonth, type IsoDate } from '../../lib/time';
import { addMilestone, createGoal, deleteGoal, deleteMilestone, moveMilestone, updateGoal, updateMilestone } from '../../store/goals';
import { useStore } from '../../store/store';
import type { Goal, Label } from '../../store/types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { cuonToi } from '../habits/s3';
import { Gap, Nhom } from '../habits/HabitForm';
import { GoalHabits } from './GoalHabits';
import '../../components/task-form/task-form.css';
import '../../components/task-form/form-moi.css';

const mocCua = (thang: number | undefined): HanKey => (thang === 1 || thang === 3 || thang === 6 ? (String(thang) as HanKey) : 'x');
const cauMau = (e: GoalExample) => `${e.title} trong ${e.months} tháng`;

interface Props {
  editing: Goal | null;
  labels: Label[];
  td: IsoDate;
  /** tên điền sẵn (chạm gợi ý ở trang trống) */
  example?: GoalExample | null;
  onClose: () => void;
  onSaved: (id: string | null) => void;
  /** đánh dấu cả mục tiêu đã đạt (chỉ khi sửa) */
  onDone?: () => void;
}

/** Form Mục tiêu mới / Sửa. Tạo mới thì gõ một câu là đủ ("Đạt TOEIC 900 trong 6 tháng"); Enter lưu, Esc đóng. */
export function GoalForm({ editing, labels, td, example, onClose, onSaved, onDone }: Props) {
  const defLabel = defaultGoalLabel(labels);
  const ex0 = !editing ? example : null;
  const nhap = useNhap(`muc-tieu:${editing?.id ?? 'moi'}:${ex0?.title ?? ''}`, () => ({
    raw: editing?.title ?? (ex0 ? cauMau(ex0) : ''),
    doneWhen: editing?.doneWhen ?? ex0?.doneWhen ?? '',
    why: editing?.why ?? '',
    nen: { due: editing?.due ?? addMonthsKeepDay(td, 3), moc: (editing?.due ? 'x' : '3') as HanKey },
    tay: false,
    hours: editing?.hours ?? ex0?.hours ?? DEFAULT_GOAL_HOURS,
    labelId: editing?.labelId ?? (ex0 ? exampleLabelId(ex0, labels, defLabel) : defLabel),
    chang: [] as string[],
  }));
  const { dau } = nhap;
  const [raw, setRaw] = useState(dau.raw);
  const [doneWhen, setDoneWhen] = useState(dau.doneWhen);
  const [why, setWhy] = useState(dau.why);
  // hạn chạm tay chọn; câu gõ nhắc tới thì câu thắng, cho tới khi chạm lại
  const [nen, setNen] = useState(dau.nen);
  const [tay, setTay] = useState(dau.tay);
  const [hours, setHours] = useState(dau.hours);
  const [gioGo, setGioGo] = useState<string | null>(null);
  const [labelId, setLabelId] = useState(dau.labelId);
  const [chang, setChang] = useState(dau.chang);
  const [more, setMore] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const nameRef = useRef<HTMLTextAreaElement>(null);
  const vatRef = useRef<HTMLDivElement>(null);
  const trong = useRef<HTMLDivElement>(null);
  const caretToEnd = useRef(!!ex0);

  // sửa thì cả câu là tên, không đọc lại
  const cau = editing ? { ten: raw.trim(), doan: [] } : docMucTieu(raw, td);
  const doc = !tay && 'due' in cau && cau.due ? { due: cau.due, moc: mocCua(cau.thang) } : null;
  const { due, moc } = doc ?? nen;
  const title = cau.ten;
  const hints = validateGoalForm({ title, doneWhen, due, hours }, td);
  const stages = chang.map((s) => s.trim()).filter(Boolean);
  const tuan = Math.round(diffDays(due, td) / 7);

  useCaoEm(trong);
  useKhiDoi(cau.doan.length, (moi, cu) => moi > cu && rungVat(vatRef.current));
  useKhiDoi(chang.length, (moi, cu) => moi > cu && rungVat(vatRef.current, 0.7));

  useEffect(() => {
    if (!caretToEnd.current) return;
    caretToEnd.current = false;
    const el = nameRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });

  const go = (v: string) => {
    if (tay && docMucTieu(v, td).due !== docMucTieu(raw, td).due) setTay(false);
    setRaw(v.replace(/\s*[\r\n]+\s*/g, ' '));
  };
  const applyExample = (e: GoalExample) => {
    go(cauMau(e));
    setDoneWhen(e.doneWhen);
    setHours(e.hours);
    setLabelId((cur) => exampleLabelId(e, labels, cur));
    caretToEnd.current = true;
  };
  const datGio = (n: number) => setHours(Math.min(MAX_HOURS_PER_WEEK, Math.max(1, Math.round(n))));

  const submit = () => {
    if (!title) return chiO(nameRef.current);
    if (!hints.valid) return;
    const input = { title, doneWhen, hours, labelId, why, due, ...(!editing && stages.length ? { stages: stages.map((s) => ({ title: s })) } : {}) };
    nhap.bo();
    if (editing) {
      updateGoal(editing.id, input);
      onSaved(null);
    } else {
      onSaved(createGoal(input));
      thaXuongHo(vatRef.current);
    }
  };
  const enterLuu = (e: React.KeyboardEvent) => {
    if (isRealEnter(e)) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <Sheet
      open
      tall
      title={editing ? 'Sửa mục tiêu' : 'Mục tiêu mới'}
      className="tf-sheet tf-new"
      onClose={() => {
        nhap.giu({ raw, doneWhen, why, nen, tay, hours, labelId, chang });
        onClose();
      }}
      onCloseButton={() => {
        nhap.bo();
        onClose();
      }}
      initialFocus={nameRef}
      tren={<VatForm qua={title ? 0.6 + (cau.doan.length + chang.length) * 0.2 : 0} vatRef={vatRef} />}
      footer={
        <div className="tf-foot">
          <Button disabled={!!title && !hints.valid} aria-disabled={!title || undefined} onClick={submit}>
            {!title ? 'Đặt tên trước' : !hints.valid ? 'Chọn lại hạn chót' : editing ? 'Lưu' : 'Tạo mục tiêu'}
          </Button>
          {editing && !confirmDelete && (
            <button type="button" className="tf-tx danger tf-del" onClick={() => setConfirmDelete(true)}>
              Xóa mục tiêu
            </button>
          )}
        </div>
      }
    >
      <div ref={trong} className="fm">
        <CauViec value={raw} doan={cau.doan} label="Tên mục tiêu" taRef={nameRef} maxLength={160} placeholder="Bạn muốn đạt điều gì?" onChange={go} onKeyDown={enterLuu} />
        {!raw && !editing && (
          <div className="fm-thu" role="group" aria-label="Ví dụ">
            {GOAL_EXAMPLES.map((x) => (
              <button key={x.title} type="button" title={`Đạt được khi: ${x.doneWhen}`} onClick={() => applyExample(x)}>
                {cauMau(x)}
              </button>
            ))}
          </div>
        )}

        <Nhom ten="Hạn chót" phu={tuan > 0 ? `còn ${tuan} tuần` : undefined}>
          <HanMuc
            td={td}
            han={due}
            moc={moc}
            onPick={(d, k) => {
              setNen({ due: d, moc: k });
              setTay(true);
            }}
          />
          {hints.time.tone === 'warn' && <p className="fm-w">{hints.time.text}</p>}
        </Nhom>

        {!editing && (
          <Nhom ten="Các chặng">
            <DuongChang chang={chang} onChange={setChang} ten={title} han={due} />
          </Nhom>
        )}

        <Nhom ten="Nhãn" phu={labels.find((l) => l.id === labelId)?.name}>
          <LabelSwatches labels={labels} value={labelId} onChange={setLabelId} />
        </Nhom>

        {editing && <StagesEditor goal={editing} />}
        <Gap ten="Thêm chi tiết" tom={`${hours} giờ mỗi tuần`} mo={more} onToggle={() => setMore((v) => !v)}>
          <Nhom ten="Giờ mỗi tuần" phu={tuan > 0 ? `tổng khoảng ${hours * tuan} giờ` : undefined}>
            <div className="tf-gio">
              <div className="gi">
                <OBuoc
                  label="Giờ mỗi tuần"
                  bot="Bớt 1 giờ"
                  them="Thêm 1 giờ"
                  value={gioGo ?? String(hours)}
                  onText={(v) => {
                    setGioGo(v);
                    if (+v >= 1) datGio(+v);
                  }}
                  onXong={() => setGioGo(null)}
                  onBuoc={(n) => {
                    setGioGo(null);
                    datGio(hours + n);
                  }}
                  onEnter={submit}
                />
                <span>giờ</span>
              </div>
            </div>
          </Nhom>
          <Nhom ten="Đạt được khi">
            <input className="fm-in" placeholder="Vd: 750 điểm" aria-label="Đạt được khi" value={doneWhen} onChange={(e) => setDoneWhen(e.target.value)} onKeyDown={enterLuu} />
          </Nhom>
          <Nhom ten="Lý do">
            <input className="fm-in" placeholder="Vì sao bạn bắt đầu" aria-label="Lý do" value={why} onChange={(e) => setWhy(e.target.value)} onKeyDown={enterLuu} />
          </Nhom>
        </Gap>

        {editing && (
          <div className="s3 fm-kem">
            <GoalHabits goal={editing} td={td} readOnly={editing.done} />
            {!editing.done && onDone && (
              <button type="button" className="fm-dat" onClick={onDone}>
                <Icon name="check" />
                Hoàn thành mục tiêu
              </button>
            )}
          </div>
        )}

        {editing && confirmDelete && (
          <div className="s3">
            <div ref={cuonToi} className="conf" role="alertdialog" aria-label="Xác nhận xóa mục tiêu" style={{ marginTop: 18 }}>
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
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Mục gập "Các chặng" của form Sửa: mỗi chặng một hàng (tên, hạn riêng, nút ba chấm để đổi chỗ hoặc xóa). Mỗi thao tác lưu ngay, Hoàn tác được. */
function StagesEditor({ goal: g0 }: { goal: Goal }) {
  const goal = useStore((s) => s.data.goals.find((x) => x.id === g0.id)) ?? g0;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [mo, setMo] = useState<string | null>(null);
  const last = goal.milestones.length - 1;
  const add = () => {
    if (addMilestone(goal.id, name)) setName('');
  };
  return (
    <Gap ten="Các chặng" tom={goal.milestones.length ? `${goal.milestones.length} chặng` : 'Chưa có'} mo={open} onToggle={() => setOpen((v) => !v)}>
      <ul className="fm-ch">
        {goal.milestones.map((m, i) => (
          <li key={m.id} className={mo === m.id ? 'mo' : undefined}>
            <i />
            <input
              defaultValue={m.title}
              aria-label={`Tên chặng ${i + 1}`}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (!v) e.target.value = m.title;
                else if (v !== m.title) updateMilestone(goal.id, m.id, { title: v });
              }}
              onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), e.stopPropagation(), e.currentTarget.blur())}
            />
            <DateInput wrapClassName="han" format={fmtDayMonth} placeholder="Đặt hạn" value={m.due ?? ''} max={goal.due} aria-label={`Hạn chặng ${m.title}`} onChange={(v) => updateMilestone(goal.id, m.id, { due: v })} />
            <button type="button" aria-expanded={mo === m.id} aria-label={`Đổi chỗ hoặc xóa chặng ${m.title}`} title="Đổi chỗ hoặc xóa" onClick={() => setMo((x) => (x === m.id ? null : m.id))}>
              <Icon name="more" />
            </button>
            {mo === m.id && (
              <div className="viec">
                <button type="button" disabled={i === 0} aria-label={`Đẩy chặng ${m.title} lên trên`} onClick={() => moveMilestone(goal.id, m.id, -1)}>
                  <Icon name="chevU" />
                  Lên
                </button>
                <button type="button" disabled={i === last} aria-label={`Đẩy chặng ${m.title} xuống dưới`} onClick={() => moveMilestone(goal.id, m.id, 1)}>
                  <Icon name="chevD" />
                  Xuống
                </button>
                {m.due && (
                  <button type="button" aria-label={`Xóa hạn chặng ${m.title}`} onClick={() => updateMilestone(goal.id, m.id, { due: '' })}>
                    Bỏ hạn
                  </button>
                )}
                <button type="button" className="xoa" aria-label={`Xóa chặng ${m.title}`} onClick={() => deleteMilestone(goal.id, m.id)}>
                  Xóa
                </button>
              </div>
            )}
          </li>
        ))}
        <li className="m">
          <i />
          <input value={name} placeholder="Thêm chặng" aria-label="Tên chặng mới" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onBlur={add} onKeyDown={(e) => isRealEnter(e) && (e.preventDefault(), e.stopPropagation(), add())} />
          {name.trim() && (
            <button type="button" className="them">
              Thêm
            </button>
          )}
        </li>
        <li className="k">
          <i />
          <span>{goal.title}</span>
          {goal.due && <b>{fmtDayMonth(goal.due)}</b>}
        </li>
      </ul>
    </Gap>
  );
}
