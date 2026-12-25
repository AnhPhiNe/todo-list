import { useId, useRef, useState, type ReactNode } from 'react';
import { isRealEnter } from '../../lib/keys';
import { tenKhiRe } from '../../lib/useMedia';
import { displayLinkTitle, makeTaskLink, MAX_TASK_LINKS } from '../../lib/taskLinks';
import { makeId } from '../../store/seed';
import type { Label, Subtask, TaskLink } from '../../store/types';
import { Icon } from '../Icon';
import { NewLabelSheet } from '../NewLabelSheet';

/*
 * Thành phần dùng chung của form kiểu "Bên hồ chiều" (Việc, và S3: Mục tiêu, Thói quen):
 * FormGroup (nhãn in hoa + "· không bắt buộc"), ChoiceRow (lựa chọn là chữ), LabelSwatches, StepList, LinkList, DetailsFold.
 */

/** Một nhóm trường: nhãn nhỏ in hoa giãn chữ, tag "· không bắt buộc" tùy chọn, ghi chú nhỏ bên dưới. */
export function FormGroup({ label, optional, tag, hint, phu, children, className }: {
  label: string;
  optional?: boolean;
  /** thay "không bắt buộc" bằng chữ khác (vd "trước giờ bắt đầu") */
  tag?: string;
  hint?: ReactNode;
  /** giá trị đang chọn, nằm bên phải tên nhóm */
  phu?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`tf-fld${className ? ' ' + className : ''}`}>
      <span className="tf-lab">
        {label}
        {(optional || tag) && <em className="tf-tag">· {tag ?? 'không bắt buộc'}</em>}
        {phu && <span className="tf-phu">{phu}</span>}
      </span>
      {children}
      {hint && <small className="tf-hint">{hint}</small>}
    </div>
  );
}

export interface ChoiceItem<K extends string = string> {
  key: K;
  label: string;
}

/** Hàng lựa chọn bằng chữ: mục đang chọn màu nhấn kèm gạch chân 2px. Mỗi mục là nút aria-pressed. */
export function ChoiceRow<K extends string>({ label, items, value, onPick, className }: {
  label: string;
  items: ReadonlyArray<ChoiceItem<K>>;
  /** khóa đang chọn; null/undefined nghĩa là chưa chọn mục nào */
  value: K | null | undefined;
  onPick: (key: K) => void;
  className?: string;
}) {
  return (
    <div className={`tf-opts${items.length > 5 ? ' tf-opts--nhieu' : ''}${className ? ' ' + className : ''}`} role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.key} type="button" aria-pressed={value === it.key} onClick={() => onPick(it.key)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Hàng 7 thứ trong tuần (T2…CN), chọn nhiều. `days` theo quy ước của app: 0 = T2 … 6 = CN. */
export function WeekdayPicks({ days, labels, names, onToggle, label }: {
  days: readonly number[];
  labels: readonly string[];
  names: readonly string[];
  onToggle: (day: number) => void;
  label: string;
}) {
  return (
    <div className="tf-days" role="group" aria-label={label}>
      {labels.map((text, i) => (
        <button key={text} type="button" aria-label={names[i]} aria-pressed={days.includes(i)} onClick={() => onToggle(i)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * Chọn nhãn: chấm màu + tên nằm ngang (tên dài cắt "…", rê/giữ thấy đủ tên), nhãn chọn có nền nhạt theo màu nhãn và dấu tích,
 * ô "+ Nhãn mới" mở bảng Nhãn mới dùng chung; tạo xong thì nhãn mới được chọn luôn. Không gạch chân.
 */
export function LabelSwatches({ labels, value, onChange }: {
  labels: readonly Label[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="tf-cols" role="radiogroup" aria-label="Nhãn" data-gon="">
        {labels.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={value === l.id} title={tenKhiRe(l.name)} style={{ ['--c' as string]: l.color }} onClick={() => onChange(l.id)}>
            <i className="tf-sw" />
            <span>{l.name}</span>
            {value === l.id && (
              <svg className="tf-tick" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7" />
              </svg>
            )}
          </button>
        ))}
        <button type="button" className="tf-newlab-btn" aria-haspopup="dialog" aria-label="Nhãn mới" onClick={() => setAdding(true)}>
          <b className="tf-plus" aria-hidden="true">+</b>
          <span>Nhãn mới</span>
        </button>
      </div>
      {adding && <NewLabelSheet onClose={() => setAdding(false)} onCreated={onChange} />}
    </>
  );
}

/** "Thêm chi tiết": gập phần phụ của form; khi gập hiện dòng tóm tắt những gì đã đặt. */
export function DetailsFold({ open, onToggle, summary, empty, children }: {
  open: boolean;
  onToggle: () => void;
  summary: string;
  /** chữ khi chưa đặt gì */
  empty: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <button type="button" className="tf-more" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="tf-chev" aria-hidden="true">
          <Icon name="chevR" />
        </span>
        <span className="tf-more-t">Thêm chi tiết</span>
        {!open && <span className={`tf-sum${summary ? ' on' : ''}`}>{summary || empty}</span>}
      </button>
      <div className="tf-morebox" id={id} hidden={!open}>
        {children}
      </div>
    </>
  );
}

/** Một dòng trong "Thêm chi tiết": tên trái, giá trị đang đặt phải, chạm để mở phần chỉnh ngay bên dưới. */
export function DetailRow({ label, value, open, onToggle, on, children }: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  /** đã đặt giá trị khác mặc định: tô sáng giá trị */
  on?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className={`tf-row${open ? ' is-open' : ''}`}>
      <button type="button" className="tf-row-h" aria-expanded={open} aria-controls={id} aria-label={`${label} · ${value}`} onClick={onToggle}>
        <span className="tf-row-l">{label}</span>
        <span className={`tf-row-v${on ? ' on' : ''}`}>{value}</span>
        <span className="tf-chev" aria-hidden="true">
          <Icon name="chevR" />
        </span>
      </button>
      {open && (
        <div className="tf-row-b" id={id}>
          {children}
        </div>
      )}
    </div>
  );
}

export const MAX_STEPS = 12;

/** Các bước nhỏ: số thứ tự, ô tích, ô nhập, ✕. Bước trống bị bỏ khi lưu. */
export function StepList({ steps, onChange }: { steps: readonly Subtask[]; onChange: (steps: Subtask[]) => void }) {
  const refs = useRef(new Map<string, HTMLInputElement>());
  const patch = (id: string, change: Partial<Subtask>) => onChange(steps.map((s) => (s.id === id ? { ...s, ...change } : s)));
  const focusLater = (id: string) => requestAnimationFrame(() => refs.current.get(id)?.focus());
  const add = () => {
    if (steps.length >= MAX_STEPS) return;
    const step: Subtask = { id: makeId('sub'), title: '', done: false };
    onChange([...steps, step]);
    focusLater(step.id);
  };
  return (
    <>
      {steps.length > 0 && (
        <ol className="tf-steps">
          {steps.map((s, i) => (
            <li key={s.id} className={`tf-step${s.done ? ' done' : ''}`}>
              <i aria-hidden="true">{i + 1}</i>
              <button
                type="button"
                className="tf-chk"
                role="checkbox"
                aria-checked={s.done}
                aria-label={s.done ? `Đánh dấu chưa xong bước ${s.title || i + 1}` : `Đánh dấu xong bước ${s.title || i + 1}`}
                onClick={() => patch(s.id, { done: !s.done })}
              >
                <Icon name="check" />
              </button>
              <input
                ref={(el) => {
                  if (el) refs.current.set(s.id, el);
                  else refs.current.delete(s.id);
                }}
                className="u-input"
                aria-label={`Bước ${i + 1}`}
                maxLength={140}
                placeholder="vd Chuẩn bị tài liệu"
                value={s.title}
                autoComplete="off"
                onChange={(e) => patch(s.id, { title: e.currentTarget.value })}
                onKeyDown={(e) => {
                  if (!isRealEnter(e)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const next = steps[i + 1];
                  if (next) focusLater(next.id);
                  else if (s.title.trim()) add();
                }}
              />
              <button
                type="button"
                className="tf-x"
                aria-label={`Xóa bước ${s.title || i + 1}`}
                onClick={() => {
                  onChange(steps.filter((x) => x.id !== s.id));
                  const near = steps[i + 1] ?? steps[i - 1];
                  if (near) focusLater(near.id);
                }}
              >
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ol>
      )}
      {steps.length < MAX_STEPS && (
        <button type="button" className="tf-tx acc tf-addstep" onClick={add}>
          + Thêm bước
        </button>
      )}
    </>
  );
}

/** Đường dẫn đính kèm (tối đa 5): danh sách có ✕, ô dán link và nút Gắn. */
export function LinkList({ links, onChange }: { links: readonly TaskLink[]; onChange: (links: TaskLink[]) => void }) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    if (!input.trim()) return;
    if (links.length >= MAX_TASK_LINKS) {
      setError(`Tối đa ${MAX_TASK_LINKS} đường dẫn.`);
      return;
    }
    const created = makeTaskLink(input);
    if (!created) {
      setError('Đường dẫn chưa hợp lệ (vd: meet.google.com/… hoặc https://…).');
      return;
    }
    onChange([...links, created]);
    setInput('');
    setError('');
  };
  return (
    <>
      {links.length > 0 && (
        <ul className="tf-links">
          {links.map((lk, i) => (
            <li key={`${lk.url}-${i}`} className="tf-link">
              <a href={lk.url} target="_blank" rel="noopener noreferrer" title={lk.url}>
                {displayLinkTitle(lk)} ↗
              </a>
              <button type="button" className="tf-x" aria-label={`Bỏ đường dẫn ${displayLinkTitle(lk)}`} onClick={() => onChange(links.filter((_, j) => j !== i))}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {links.length < MAX_TASK_LINKS && (
        <div className="tf-add">
          <input
            type="url"
            className="u-input"
            inputMode="url"
            value={input}
            aria-label="Đường dẫn đính kèm"
            placeholder="Dán link Google Docs, Meet, Figma…"
            onChange={(e) => {
              setInput(e.currentTarget.value);
              if (error) setError('');
            }}
            onKeyDown={(e) => {
              if (!isRealEnter(e)) return;
              e.preventDefault();
              e.stopPropagation();
              add();
            }}
          />
          <button type="button" className="tf-tx acc" onClick={add}>
            Gắn
          </button>
        </div>
      )}
      {error && (
        <p className="tf-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
