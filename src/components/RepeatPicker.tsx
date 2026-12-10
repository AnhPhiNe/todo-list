import { useRef, useState } from 'react';
import { useGoogleBusy } from '../lib/googleCalendar';
import { addDays, fmtClock, fmtDateShort, weekday, WEEKDAY_LONG, WEEKDAY_SHORT } from '../lib/time';
import { DateInput, TimeInput } from './DateTimeFields';
import { Icon } from './Icon';
import { PortalMenu } from './PortalMenu';
import { makeId } from '../store/seed';
import {
  dayOfMonth, firstRepeatDate, followsSeriesTemplate, moveSeriesFrom, moveSeriesIssue, recurrenceConflict, repeatDates, seriesInterval,
  seriesMonthDay,
} from '../store/repeat';
import { useStore } from '../store/store';
import type { RepeatRule, TaskSeries } from '../store/types';
import './repeat-editor.css';

/** Mẫu lặp áp lên ngày đầu tiên: chuỗi hằng tháng luôn lặp vào ngày (trong tháng) của ngày đầu tiên. */
function patternOn(rule: RepeatRule, date: string) {
  return { ...rule, ...(seriesMonthDay(rule) !== undefined ? { monthDay: dayOfMonth(date) } : {}), firstDate: date, skipped: [] };
}

export function validRepeat(rule: RepeatRule | undefined, date: string) {
  return !rule || firstRepeatDate(patternOn(rule, date)) !== undefined;
}

type RepeatKind = '' | 'daily' | 'weekly' | 'monthly';
const kindOf = (rule?: RepeatRule): RepeatKind => (!rule ? '' : seriesMonthDay(rule) !== undefined ? 'monthly' : rule.cadence);

const dayLabel = (date: string) => fmtDateShort(date);

export function RepeatPicker({ rule, onChange, date, start, duration, hideLabel = false }: {
  rule?: RepeatRule; onChange: (rule?: RepeatRule) => void; date: string; start: number; duration: number; hideLabel?: boolean;
}) {
  const data = useStore((s) => s.data);
  const busy = useGoogleBusy();
  const weekdays = rule?.weekdays ?? [weekday(date)];
  const kind = kindOf(rule);
  const interval = rule ? seriesInterval(rule) : 1;
  const pattern = rule && patternOn(rule, date);
  const horizon = addDays(date, 365);
  const dates = pattern ? repeatDates(pattern, date, horizon) : [];
  const conflicts = dates.flatMap((day) => {
    const conflict = recurrenceConflict(data, day, start, duration, busy);
    return conflict ? [`${dayLabel(day)} · ${conflict}`] : [];
  });
  const pickKind = (next: RepeatKind) => {
    const until = rule?.until;
    onChange(
      next === 'daily'
        ? { cadence: 'daily', until }
        : next === 'weekly'
          ? { cadence: 'weekly', until }
          : // cadence vẫn 'weekly' để bản app cũ không bỏ chuỗi (xem types.ts)
            next === 'monthly'
            ? { cadence: 'weekly', monthDay: dayOfMonth(date), until }
            : undefined,
    );
  };

  return (
    <div className="repeat-editor">
      <div className="repeat-picker-stack">
        {!hideLabel && <span className="repeat-label">Lặp lại</span>}
        <div className="te-seg te-seg-4" role="group" aria-label="Lặp lại">
          {(
            [
              ['', 'Không'],
              ['daily', 'Mỗi ngày'],
              ['weekly', 'Mỗi tuần'],
              ['monthly', 'Mỗi tháng'],
            ] as const
          ).map(([val, text]) => (
            <button key={val || 'none'} type="button" className={kind === val ? 'on' : undefined} aria-pressed={kind === val} onClick={() => pickKind(val)}>
              {text}
            </button>
          ))}
        </div>
      </div>
      {rule && <>
        {kind === 'weekly' && <label className="repeat-field repeat-every">Lặp mỗi
          <select value={interval} onChange={(e) => {
            const n = Number(e.currentTarget.value);
            const { interval: _old, ...rest } = rule;
            onChange(n > 1 ? { ...rest, interval: n } : rest);
          }}>
            <option value={1}>1 tuần</option><option value={2}>2 tuần (cách tuần)</option>
            <option value={3}>3 tuần</option><option value={4}>4 tuần</option>
          </select>
        </label>}
        {kind === 'monthly' && <p className="repeat-note">
          Ngày {dayOfMonth(date)} mỗi tháng{dayOfMonth(date) > 28 ? '; tháng không có ngày này thì vào ngày cuối tháng' : ''}.
        </p>}
        {kind === 'weekly' && <div className="repeat-days" role="group" aria-label="Ngày lặp trong tuần">
          {WEEKDAY_SHORT.map((day, i) => <button type="button" key={day} aria-label={WEEKDAY_LONG[i]} aria-pressed={weekdays.includes(i)}
            onClick={() => {
              const next = weekdays.includes(i) ? weekdays.filter((value) => value !== i) : [...weekdays, i].sort();
              onChange({ ...rule, weekdays: next });
            }}>{day}</button>)}
        </div>}
        <label className="repeat-field">Kết thúc (tùy chọn)
          <DateInput min={date} value={rule.until ?? ''} placeholder="Không có" onChange={(v) => onChange({ ...rule, until: v || undefined })} />
        </label>
        {dates.length > 0 ? <p className="repeat-note" aria-live="polite">Buổi sắp tới · {dates.slice(0, 4).map(dayLabel).join(' · ')}</p>
          : <p className="repeat-warning" role="alert">Chọn ít nhất một buổi trong khoảng ngày này.</p>}
        {conflicts.length > 0 && <details className="repeat-warning">
          <summary>{conflicts.length} buổi trùng lịch{!rule.until || rule.until > horizon ? ' trong năm tới' : ''}</summary>
          <ul>{conflicts.map((text, i) => <li key={i}>{text}</li>)}</ul>
        </details>}
      </>}
    </div>
  );
}

const REPEAT_RAIL_OPTS: ReadonlyArray<{ kind: RepeatKind; label: string }> = [
  { kind: '', label: 'Không lặp lại' },
  { kind: 'daily', label: 'Lặp mỗi ngày' },
  { kind: 'weekly', label: 'Lặp mỗi tuần' },
  { kind: 'monthly', label: 'Lặp mỗi tháng' },
];

/** Dòng chọn lặp lại chuẩn Icon-Rail (Google Calendar): 1 dòng dropdown + chi tiết gọn thụt thẳng hàng khi bật lặp. */
export function RepeatRailRow({
  rule,
  onChange,
  date,
  start,
  duration,
}: {
  rule?: RepeatRule;
  onChange: (rule?: RepeatRule) => void;
  date: string;
  start: number;
  duration: number;
}) {
  const data = useStore((s) => s.data);
  const busy = useGoogleBusy();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const weekdays = rule?.weekdays ?? [weekday(date)];
  const kind = kindOf(rule);
  const interval = rule ? seriesInterval(rule) : 1;
  const pattern = rule && patternOn(rule, date);
  const horizon = addDays(date, 365);
  const dates = pattern ? repeatDates(pattern, date, horizon) : [];
  const conflicts = dates.flatMap((day) => {
    const conflict = recurrenceConflict(data, day, start, duration, busy);
    return conflict ? [`${dayLabel(day)} · ${conflict}`] : [];
  });

  const pickKind = (next: RepeatKind) => {
    const until = rule?.until;
    onChange(
      next === 'daily'
        ? { cadence: 'daily', until }
        : next === 'weekly'
          ? { cadence: 'weekly', until }
          : next === 'monthly'
            ? { cadence: 'weekly', monthDay: dayOfMonth(date), until }
            : undefined,
    );
    setOpen(false);
  };

  const currentLabel =
    kind === 'weekly' && interval > 1
      ? `Lặp mỗi ${interval} tuần`
      : (REPEAT_RAIL_OPTS.find((o) => o.kind === kind)?.label ?? 'Không lặp lại');

  return (
    <div className="te-rail-item">
      <button
        ref={triggerRef}
        type="button"
        className={`te-rail-row${rule ? ' filled' : ''}${open ? ' open' : ''}`}
        aria-label={`Lặp lại: ${currentLabel}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`te-rail-row-ic${rule ? ' te-rail-row-ic--gold' : ''}`} aria-hidden="true">
          <Icon name="repeat" size={15} />
        </span>
        <span className="te-rail-row-main">
          <span className="te-rail-row-txt">{currentLabel}</span>
        </span>
        <span className="te-rail-row-chev" aria-hidden="true">
          <Icon name="chevD" size={14} />
        </span>
      </button>

      <PortalMenu open={open} anchorRef={triggerRef} onClose={() => setOpen(false)} label="Lặp lại">
        {REPEAT_RAIL_OPTS.map((opt) => {
          const selected = opt.kind === kind;
          return (
            <button
              key={opt.kind || 'none'}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              className={`te-pop-item${selected ? ' on' : ''}`}
              onClick={() => pickKind(opt.kind)}
            >
              <span>{opt.label}</span>
              {selected && (
                <span className="te-pop-chk" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
              )}
            </button>
          );
        })}
      </PortalMenu>

      {rule && (
        <div className="te-rail-sub repeat-editor">
          {kind === 'weekly' && (
            <div className="repeat-days" role="group" aria-label="Ngày lặp trong tuần">
              {WEEKDAY_SHORT.map((day, i) => (
                <button
                  type="button"
                  key={day}
                  aria-label={WEEKDAY_LONG[i]}
                  aria-pressed={weekdays.includes(i)}
                  onClick={() => {
                    const next = weekdays.includes(i) ? weekdays.filter((value) => value !== i) : [...weekdays, i].sort();
                    onChange({ ...rule, weekdays: next });
                  }}
                >
                  {day}
                </button>
              ))}
            </div>
          )}
          {kind === 'weekly' && (
            <label className="repeat-field repeat-every">
              Lặp mỗi
              <select
                value={interval}
                onChange={(e) => {
                  const n = Number(e.currentTarget.value);
                  const { interval: _old, ...rest } = rule;
                  onChange(n > 1 ? { ...rest, interval: n } : rest);
                }}
              >
                <option value={1}>1 tuần</option>
                <option value={2}>2 tuần (cách tuần)</option>
                <option value={3}>3 tuần</option>
                <option value={4}>4 tuần</option>
              </select>
            </label>
          )}
          {kind === 'monthly' && (
            <p className="repeat-note">
              Ngày {dayOfMonth(date)} mỗi tháng{dayOfMonth(date) > 28 ? '; tháng không có ngày này thì vào ngày cuối tháng' : ''}.
            </p>
          )}
          <label className="repeat-field">
            Kết thúc (tùy chọn)
            <DateInput min={date} value={rule.until ?? ''} placeholder="Không có" onChange={(v) => onChange({ ...rule, until: v || undefined })} />
          </label>
          {dates.length > 0 ? (
            <p className="repeat-note" aria-live="polite">
              Buổi sắp tới · {dates.slice(0, 4).map(dayLabel).join(' · ')}
            </p>
          ) : (
            <p className="repeat-warning" role="alert">
              Chọn ít nhất một buổi trong khoảng ngày này.
            </p>
          )}
          {conflicts.length > 0 && (
            <details className="repeat-warning">
              <summary>
                {conflicts.length} buổi trùng lịch{!rule.until || rule.until > horizon ? ' trong năm tới' : ''}
              </summary>
              <ul>
                {conflicts.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export function MoveRepeatEditor({ taskId, onDone, initial }: {
  taskId: string; onDone: () => void; initial?: { date: string; start: number };
}) {
  const data = useStore((s) => s.data);
  const task = data.tasks.find((item) => item.id === taskId);
  const source = data.taskSeries?.find((s) => s.id === task?.repeatSeriesId);
  const busy = useGoogleBusy();
  const [open, setOpen] = useState(Boolean(initial));
  const [date, setDate] = useState(initial?.date ?? task?.date ?? '');
  const initialStart = initial?.start ?? task?.start;
  const [time, setTime] = useState(initialStart === undefined ? '' : fmtClock(initialStart));
  const [scope, setScope] = useState('one');
  if (!task?.repeatOn || !source || task.status !== 'scheduled') return null;
  const cutoff = task.repeatOn;
  // chuỗi hằng tuần dời theo từng thứ; hằng ngày và hằng tháng dời mọi buổi từ buổi này
  const weeklyBranch = source.cadence === 'weekly' && seriesMonthDay(source) === undefined;
  if (!open) return <button type="button" className="b sm repeat-move-toggle" onClick={() => setOpen(true)}>Dời lịch lặp</button>;
  const [hour, minute] = time.split(':').map(Number);
  const start = hour * 60 + minute;
  const valid = Boolean(date && time && Number.isFinite(start) && start + task.duration <= 1440
    && (scope === 'one' || !source.until || date <= source.until));
  const issue = valid && scope === 'future' ? moveSeriesIssue(data, taskId, date, start) : undefined;
  const apply = () => {
    if (!valid || issue) return;
    if (scope === 'future') {
      const forkId = makeId('repeat');
      useStore.getState().change('Đã dời các buổi trong chuỗi', (d) => moveSeriesFrom(d, taskId, date, start, forkId));
    } else {
      useStore.getState().patchTask(taskId, { date, start }, 'Đã dời riêng buổi này');
    }
    onDone();
  };
  const previewId = 'move-preview:' + source.id;
  const preview = valid && !issue && scope === 'future' ? moveSeriesFrom(data, taskId, date, start, previewId) : data;
  const future: TaskSeries | undefined = preview.taskSeries?.find((s) => s.id === previewId);
  const merged = Boolean(scope === 'future' && valid && !issue && !future);
  const preserved = scope === 'future' && valid && !issue ? data.tasks.filter((t) =>
    t.repeatSeriesId === source.id && t.repeatOn && t.repeatOn >= cutoff
      && (!weeklyBranch || weekday(t.repeatOn) === weekday(cutoff))
      && (merged || t.id !== taskId) && !followsSeriesTemplate(t, source),
  ) : [];
  const preservedIds = new Set(preserved.map((t) => t.id));
  const previewedSessions = new Map(preview.tasks.filter((t) => future && t.repeatSeriesId === future.id).map((t) => [t.repeatOn, t]));
  const dates = future
    ? repeatDates(future, date, addDays(date, 365)).filter((day) => !preservedIds.has(previewedSessions.get(day)?.id ?? ''))
    : valid && !merged ? [date] : [];
  const conflicts = dates.flatMap((day) => {
    const session = future ? previewedSessions.get(day) : task;
    if (future && session && (session.status !== 'scheduled' || session.date !== day || session.start !== start)) return [];
    const clash = recurrenceConflict(preview, day, start, session?.duration ?? future?.duration ?? task.duration, busy, session?.id ?? `${previewId}:${day}`);
    return clash ? [`${dayLabel(day)} · ${clash}`] : [];
  });
  return <div className="repeat-editor repeat-move">
    <label className="repeat-field">Ngày mới<DateInput value={date} onChange={setDate} /></label>
    <label className="repeat-field">Giờ mới<TimeInput value={time} onChange={setTime} /></label>
    <label className="repeat-field">Áp dụng cho<select value={scope} onChange={(e) => setScope(e.target.value)}>
      <option value="one">Chỉ buổi này</option>
      <option value="future">{weeklyBranch ? `Các buổi ${WEEKDAY_LONG[weekday(task.repeatOn)].toLowerCase()} từ buổi này` : 'Từ buổi này trở đi'}</option>
    </select></label>
    {!valid && <p className="repeat-warning" role="alert">Kiểm tra ngày, giờ mới và ngày kết thúc chuỗi.</p>}
    {issue && <p className="repeat-warning" role="alert">{issue}</p>}
    {merged && <p className="repeat-note">Chuỗi đã có {WEEKDAY_LONG[weekday(date)].toLowerCase()}, nên các buổi dời sẽ gộp vào đó và không tạo buổi trùng.</p>}
    {future && dates.length > 0 && <p className="repeat-note">Các buổi theo lịch mới · {dates.slice(0, 4).map(dayLabel).join(' · ')}{dates.length > 4 ? '…' : ''}</p>}
    {preserved.length > 0 && <details className="repeat-note">
      <summary>Giữ nguyên {preserved.length} buổi đã sửa riêng hoặc đã xong</summary>
      <ul>{preserved.map((t) => <li key={t.id}>{dayLabel(t.date ?? t.repeatOn!)} · {t.title}</li>)}</ul>
    </details>}
    {conflicts.length > 0 && <details className="repeat-warning"><summary>{conflicts.length} buổi trùng lịch{future ? ' trong năm tới' : ''}</summary>
      <ul>{conflicts.map((text, i) => <li key={i}>{text}</li>)}</ul></details>}
    <button type="button" className="b sm w" disabled={!valid || Boolean(issue)} onClick={apply}>Lưu thay đổi</button>
  </div>;
}
