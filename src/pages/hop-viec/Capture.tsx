import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { isRealEnter } from '../../lib/keys';
import { parseQuickAdd, quickTaskSchedule } from '../../lib/quickadd';
import { splitLines } from '../../lib/hopViec';
import { remindChip } from '../../lib/reminders';
import { repeatSummary } from '../../store/repeat';
import { addDays, fmtClock, fmtDateShort, fmtDuration } from '../../lib/time';
import { useMedia } from '../../lib/useMedia';
import { useStore } from '../../store/store';
import { addManyTasks } from '../../store/hopViec';
import { Button } from '../../ui/Button';
import { HI } from './icons';
import type { Hop } from './useHop';

export interface CaptureApi {
  focus: () => void;
  fill: (s: string) => void;
}

const dayText = (d: string, td: string) => (d === td ? 'Hôm nay' : d === addDays(td, 1) ? 'Mai' : fmtDateShort(d, td));

/** Ô ghi nhanh: một dòng thì Enter; dán nhiều dòng thì xem trước từng dòng, bỏ từng dòng, Ctrl/Cmd+Enter thêm hết (một bước hoàn tác). */
export const Capture = forwardRef<CaptureApi, { h: Hop }>(function Capture({ h }, ref) {
  const { today, now, data } = h;
  const [text, setText] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const plantToday = h.sp.get('n') === 'today';
  const tiny = useMedia('(max-width: 360px)');
  const small = useMedia('(max-width: 840px)');

  const grow = () => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  };
  useEffect(grow, [text]);
  useImperativeHandle(ref, () => ({
    focus: () => {
      ta.current?.focus();
      ta.current?.scrollIntoView({ block: 'center' });
    },
    fill: (s) => {
      setText(s);
      ta.current?.focus();
    },
  }));
  useEffect(() => {
    if (h.sp.get('n')) ta.current?.focus();
  }, [h.sp]);

  const lines = useMemo(() => splitLines(text), [text]);
  const items = useMemo(
    () => lines.map((s) => { const r = parseQuickAdd(s, { today, now, labels: data.labels }); return { s, r, issue: quickTaskSchedule(r, plantToday && !r.date && !r.repeat ? today : undefined).issue }; }),
    [lines, today, now, data.labels, plantToday],
  );
  const many = lines.length > 1;

  const commit = () => {
    if (!items.length) {
      ta.current?.focus();
      return;
    }
    if (items.length === 1) {
      const { r, issue } = items[0];
      if (!r.title || issue) return;
      const scheduledInText = Boolean(r.date || r.repeat);
      const id = addQuickTask(r, plantToday && !scheduledInText ? today : undefined);
      if (!id) return;
      setText('');
      if (plantToday) h.navigate('/hom-nay', { replace: true });
      return;
    }
    const res = addManyTasks(lines, { today, now });
    if (res.added) setText('');
  };
  const drop = (i: number) => setText(lines.filter((_, k) => k !== i).join('\n'));

  return (
    <div className="hv-capwrap">
      <form className="hv-cap" autoComplete="off" onSubmit={(e) => { e.preventDefault(); commit(); }} data-tour="add">
        <span className="hv-capic" aria-hidden="true"><HI name="plus" size={20} /></span>
        <textarea
          ref={ta}
          rows={1}
          value={text}
          aria-label="Ghi nhanh việc"
          placeholder={plantToday ? 'Gieo một việc hôm nay…' : tiny ? 'Thả một việc…' : small ? 'Thả một việc vào hồ…' : 'Thả một việc vào hồ, hoặc dán cả danh sách…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setText('');
              ta.current?.blur();
            } else if (e.key === 'Enter' && !e.shiftKey && isRealEnter(e)) {
              // một dòng: Enter; nhiều dòng: Ctrl/Cmd+Enter (Enter xuống dòng)
              if (!many || e.ctrlKey || e.metaKey) {
                e.preventDefault();
                commit();
              }
            }
          }}
        />
        <Button type="submit" variant="primary" className="hv-capgo">{many ? `Thêm ${lines.length} việc` : 'Thêm'}</Button>
      </form>
      <div className={'hv-prev' + (many ? ' many' : '')} aria-live="polite">
        {items.length > 0 && (
          <>
            {many && (
              <p className="hv-prev-h">
                Sẽ thêm {items.length} việc <span>Ctrl Enter để thêm hết</span>
              </p>
            )}
            <ul>
              {items.map(({ s, r, issue }, i) => {
                const lb = r.labelId ? data.labels.find((l) => l.id === r.labelId) : null;
                return (
                  <li key={i}>
                    <b>{r.title || s}</b>
                    {lb && <span className="hv-lab"><i style={{ background: lb.color }} />{lb.name}{r.guessed ? <em> đoán</em> : null}</span>}
                    {!lb && r.newLabel && <span className="hv-lab">Nhãn mới: {r.newLabel}</span>}
                    {r.repeat && <span>{repeatSummary(r.repeat)}</span>}
                    {r.date && r.start !== undefined ? <span className="hv-when">{dayText(r.date, today)} {fmtClock(r.start)} · vào Lịch</span> : r.date ? <span>Làm {dayText(r.date, today).toLowerCase()}</span> : null}
                    {r.duration ? <span>{fmtDuration(r.duration)}</span> : null}
                    {(r.due || r.dueTime !== undefined) && <span className="hv-due">Hạn {dayText(r.due ?? today, today).toLowerCase()}{r.dueTime !== undefined ? ` ${fmtClock(r.dueTime)}` : ''}</span>}
                    {r.remindBefore !== undefined && <span>{remindChip(r.remindBefore)}</span>}
                    {r.urgent && <span className="hv-hot">Gấp</span>}
                    {issue && <span className="hv-issue" role="status">{issue}</span>}
                    {many && (
                      <button type="button" className="hv-x" aria-label={`Bỏ dòng “${r.title || s}”`} title="Bỏ dòng này" onClick={() => drop(i)}>
                        <HI name="x" size={16} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
});
