import { useRef, useState, type ReactNode } from 'react';
import { chiO } from '../../ui/chiO';
import { useNhap } from '../../lib/giuNhap';
import { CauViec, OBuoc, rungVat, thaXuongHo, useCaoEm, useKhiDoi, VatForm } from '../../components/task-form/moi';
import { LabelSwatches } from '../../components/task-form/parts';
import { Icon } from '../../components/Icon';
import { docThoiQuen } from '../../lib/docCau';
import { goalOfHabit, MAX_NAME, restPerWeek } from '../../lib/habits';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, parseClockLoose } from '../../lib/time';
import type { HabitForm as Form, HabitResult } from '../../store/habits';
import type { Goal, Habit, Label } from '../../store/types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { cuonToi } from './s3';
import '../../components/task-form/task-form.css';
import '../../components/task-form/form-moi.css';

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

const THU = ['Đọc sách 21h', 'Chạy bộ 3 buổi 6h', 'Uống nước mỗi ngày'];
const GIO_HAY = ['06:00', '12:00', '18:00', '21:00'];

/** Một nhóm của form: tên trái, điều cần biết bên phải. */
export function Nhom({ ten, phu, children }: { ten: string; phu?: string; children: ReactNode }) {
  return (
    <div className="fm-g">
      <p className="fm-t">
        {ten}
        {phu && <span>{phu}</span>}
      </p>
      {children}
    </div>
  );
}

/** Phần gập cuối form. */
export function Gap({ ten, tom, mo, onToggle, children }: { ten: string; tom?: string; mo: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="fm-gap">
      <button type="button" aria-expanded={mo} onClick={onToggle}>
        <Icon name="chevR" />
        {ten}
        {!mo && tom && <span>{tom}</span>}
      </button>
      {mo && children}
    </div>
  );
}

/** Form Thói quen mới / Sửa. Tạo mới thì gõ một câu là đủ ("Đọc sách 4 buổi một tuần 9h tối"); Enter lưu, Esc đóng. */
export function HabitFormModal({ habit, labels, goals, defaultLabelId, initialName, onSubmit, onDelete, onClose }: Props) {
  const nhap = useNhap(`thoi-quen:${habit?.id ?? 'moi'}:${initialName ?? ''}`, () => ({
    raw: habit?.name ?? initialName ?? '',
    labelId: habit?.labelId ?? defaultLabelId,
    nenBuoi: habit?.perWeek ?? 5,
    nenGio: habit ? (habit.at ?? '') : '07:00',
    tay: { buoi: false, gio: false },
    goalId: habit && goals ? (goalOfHabit(habit, goals)?.id ?? '') : '',
  }));
  const { dau } = nhap;
  const [raw, setRaw] = useState(dau.raw);
  const [labelId, setLabelId] = useState(dau.labelId);
  // giá trị chạm tay chọn; câu gõ nhắc tới thì câu thắng, cho tới khi chạm lại
  const [nenBuoi, setNenBuoi] = useState(dau.nenBuoi);
  const [nenGio, setNenGio] = useState(dau.nenGio);
  const [tay, setTay] = useState(dau.tay);
  const [goalId, setGoalId] = useState(dau.goalId);
  const [goalOpen, setGoalOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const nameRef = useRef<HTMLTextAreaElement>(null);
  const atRef = useRef<HTMLInputElement>(null);
  const vatRef = useRef<HTMLDivElement>(null);
  const trong = useRef<HTMLDivElement>(null);

  // sửa thì cả câu là tên, không đọc lại
  const cau = habit ? { ten: raw.trim(), doan: [] } : docThoiQuen(raw);
  const perWeek = (!tay.buoi && 'perWeek' in cau ? cau.perWeek : undefined) ?? nenBuoi;
  const at = (!tay.gio && 'at' in cau ? cau.at : undefined) ?? nenGio;

  useCaoEm(trong);
  useKhiDoi(cau.doan.length, (moi, cu) => moi > cu && rungVat(vatRef.current));

  // chỉ hiện mục Mục tiêu khi có mục tiêu đang theo đuổi (hoặc thói quen đang gắn với một mục tiêu)
  const goalChoices = (goals ?? []).filter((g) => !g.done || g.id === goalId);

  const go = (v: string) => {
    const cu = docThoiQuen(raw);
    const moi = docThoiQuen(v);
    setTay((t) => ({ buoi: t.buoi && moi.perWeek === cu.perWeek, gio: t.gio && moi.at === cu.at }));
    setRaw(v.replace(/\s*[\r\n]+\s*/g, ' '));
    if (error) setError(null);
  };
  const datGio = (v: string) => {
    setNenGio(v);
    setTay((t) => ({ ...t, gio: true }));
    if (error?.field === 'at') setError(null);
  };
  const chuanGio = (v: string) => {
    const m = parseClockLoose(v);
    return m === null ? v.trim() : fmtClock(m);
  };
  const buocGio = (n: 1 | -1) => datGio(fmtClock(((parseClockLoose(at) ?? 420) + n * 15 + 1440) % 1440));

  const save = () => {
    if (!habit && !cau.ten) return chiO(nameRef.current);
    const r = onSubmit({ name: cau.ten, labelId, perWeek, at: chuanGio(at), ...(goalChoices.length ? { goalId: goalId || null } : {}) });
    if (r.ok) {
      nhap.bo();
      if (!habit) thaXuongHo(vatRef.current);
      return;
    }
    setError({ msg: r.error, field: r.field });
    if (r.field === 'at') chiO(atRef.current);
    else chiO(nameRef.current);
  };

  const rest = restPerWeek(perWeek);
  const goalName = goalChoices.find((g) => g.id === goalId)?.title;
  const gioHop = parseClockLoose(at) !== null;

  return (
    <Sheet
      open
      tall
      title={habit ? 'Sửa thói quen' : 'Thói quen mới'}
      className="tf-sheet tf-new"
      onClose={() => {
        nhap.giu({ raw, labelId, nenBuoi, nenGio, tay, goalId });
        onClose();
      }}
      onCloseButton={() => {
        nhap.bo();
        onClose();
      }}
      initialFocus={nameRef}
      tren={<VatForm qua={cau.ten ? 0.6 + cau.doan.length * 0.2 : 0} vatRef={vatRef} />}
      footer={
        <div className="tf-foot">
          <Button aria-disabled={!cau.ten || undefined} onClick={save}>
            {!cau.ten ? 'Đặt tên trước' : habit ? 'Lưu' : cau.ten && gioHop ? `Bắt đầu, nhắc lúc ${chuanGio(at)}` : 'Bắt đầu thói quen'}
          </Button>
          {habit && onDelete && !confirmDel && (
            <button type="button" className="tf-tx danger tf-del" onClick={() => setConfirmDel(true)}>
              Xóa thói quen
            </button>
          )}
        </div>
      }
    >
      <div ref={trong} className="fm">
        <CauViec
          value={raw}
          doan={cau.doan}
          label="Tên thói quen"
          taRef={nameRef}
          maxLength={habit ? MAX_NAME : MAX_NAME + 40}
          placeholder="Bạn muốn giữ nhịp gì?"
          invalid={error?.field === 'name'}
          onChange={go}
          onKeyDown={(e) => {
            if (isRealEnter(e)) {
              e.preventDefault();
              save();
            }
          }}
        />
        {error && (
          <p className="fm-w" role="alert">
            {error.msg}
          </p>
        )}
        {!raw && !habit && (
          <div className="fm-thu" role="group" aria-label="Ví dụ">
            {THU.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  go(t);
                  nameRef.current?.focus();
                }}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        <Nhom ten="Số buổi mỗi tuần" phu={rest ? `nghỉ được ${rest} ngày` : 'không có ngày nghỉ'}>
          <div className="fm-o fm-buoi" role="group" aria-label="Số buổi mỗi tuần">
            <i className="ke" style={{ width: `${(perWeek / 7) * 100}%` }} />
            <i className="vien" style={{ left: `${((perWeek - 1) / 7) * 100}%` }} />
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button
                key={n}
                type="button"
                className={n <= perWeek ? 'd' : undefined}
                aria-pressed={n === perWeek}
                onClick={() => {
                  setNenBuoi(n);
                  setTay((t) => ({ ...t, buoi: true }));
                  if (n !== perWeek) rungVat(vatRef.current, 0.5);
                }}
              >
                <b>{n}</b>
              </button>
            ))}
          </div>
        </Nhom>

        <Nhom ten="Giờ nhắc">
          <div className="tf-gio">
            <div className="gi">
              <OBuoc
                gio
                label="Giờ nhắc"
                bot="Sớm hơn 15 phút"
                them="Muộn hơn 15 phút"
                placeholder="--:--"
                value={at}
                inputRef={atRef}
                invalid={error?.field === 'at'}
                onText={datGio}
                onXong={() => at !== chuanGio(at) && datGio(chuanGio(at))}
                onBuoc={buocGio}
                onEnter={save}
              />
              {at ? (
                <button type="button" className="fm-tx" onClick={() => datGio('')}>
                  Không nhắc
                </button>
              ) : (
                <span>Không nhắc</span>
              )}
            </div>
            <div className="trong" role="group" aria-label="Giờ hay chọn">
              <span>Hay chọn</span>
              {GIO_HAY.map((g) => (
                <button key={g} type="button" aria-pressed={g === at} onClick={() => datGio(g)}>
                  {g}
                </button>
              ))}
            </div>
          </div>
        </Nhom>

        <Nhom ten="Nhãn" phu={labels.find((l) => l.id === labelId)?.name}>
          <LabelSwatches labels={labels} value={labelId} onChange={setLabelId} />
        </Nhom>

        {goalChoices.length > 0 && (
          <Gap ten="Giúp đạt mục tiêu" tom={goalName} mo={goalOpen} onToggle={() => setGoalOpen((v) => !v)}>
            <div className="fm-mt" role="radiogroup" aria-label="Giúp đạt mục tiêu">
              {[{ id: '', title: 'Không gắn' }, ...goalChoices].map((g) => (
                <button key={g.id} type="button" role="radio" aria-checked={goalId === g.id} onClick={() => setGoalId(g.id)}>
                  <i />
                  {g.title}
                </button>
              ))}
            </div>
          </Gap>
        )}

        {habit && onDelete && confirmDel && (
          <div className="s3">
            <div ref={cuonToi} className="conf" role="alertdialog" aria-label="Xác nhận xóa thói quen" style={{ marginTop: 18 }}>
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
          </div>
        )}
      </div>
    </Sheet>
  );
}

export const HabitFormPop = HabitFormModal;
