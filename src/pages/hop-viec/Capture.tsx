import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { insertTip, splitExample, QUICK_EXAMPLES, QUICK_EXAMPLES_SHORT, QUICK_EXAMPLES_TINY, QUICK_TIPS } from '../../lib/quickTips';
import { isRealEnter } from '../../lib/keys';
import { parseQuickAdd, quickTaskSchedule } from '../../lib/quickadd';
import { splitLines } from '../../lib/hopViec';
import { remindChip } from '../../lib/reminders';
import { repeatSummary } from '../../store/repeat';
import { addDays, fmtClock, fmtDateShort, fmtDuration } from '../../lib/time';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { useStore } from '../../store/store';
import { addManyTasks } from '../../store/hopViec';
import { Button } from '../../ui/Button';
import { HI } from './icons';
import type { Hop } from './useHop';
import '../../mobile/them-viec-m.css';

export interface CaptureApi {
  focus: () => void;
  fill: (s: string) => void;
}

const dayText = (d: string, td: string) => (d === td ? 'Hôm nay' : d === addDays(td, 1) ? 'Mai' : fmtDateShort(d, td));

/**
 * Ô ghi nhanh: một dòng thì Enter; dán nhiều dòng thì xem trước từng dòng, bỏ từng dòng, Ctrl/Cmd+Enter thêm hết (một bước hoàn tác).
 * Placeholder xoay 3 ví dụ (dừng khi focus, không xoay khi prefers-reduced-motion); nút "?" mở thẻ 4 mẹo, chạm một dòng chèn mẹo vào câu.
 * Thứ tự thống nhất ở mọi nơi: tên việc, thời lượng, #nhãn, ngày, gấp (xem lib/quickTips).
 */
export const Capture = forwardRef<CaptureApi, { h: Hop }>(function Capture({ h }, ref) {
  const { today, now, data } = h;
  const [text, setText] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const addQuickTask = useStore((s) => s.addQuickTask);
  const plantToday = h.sp.get('n') === 'today';
  const mobile = useMedia(MOBILE_Q);
  const tiny = useMedia('(max-width: 360px)');
  const small = useMedia('(max-width: 840px)');
  const still = useMedia('(prefers-reduced-motion: reduce)');
  const [focused, setFocused] = useState(false);
  const [ex, setEx] = useState(0);
  const [tips, setTips] = useState(false);
  const qBtn = useRef<HTMLButtonElement>(null);
  const tipBox = useRef<HTMLDivElement>(null);

  // placeholder xoay chậm khi ô trống và chưa focus
  useEffect(() => {
    if (still || focused || text || tips) return;
    const id = window.setInterval(() => setEx((k) => (k + 1) % QUICK_EXAMPLES.length), 3200);
    return () => window.clearInterval(id);
  }, [still, focused, text, tips]);
  // thẻ mẹo: Esc hoặc chạm ra ngoài thì đóng (Esc chỉ đóng thẻ, không xóa câu đang gõ)
  useEffect(() => {
    if (!tips) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setTips(false);
      if (tipBox.current?.contains(document.activeElement)) qBtn.current?.focus();
    };
    const onDown = (e: Event) => {
      const t = e.target as Node;
      if (!tipBox.current?.contains(t) && !qBtn.current?.contains(t)) setTips(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [tips]);

  // một câu: luôn một dòng, câu dài thì ô cuộn ngang (wrap=off) để nút "?" và nút Thêm không bị đẩy; dán nhiều dòng: xuống dòng, cao tới 220px
  const grow = () => {
    const el = ta.current;
    if (!el) return;
    if (!el.value) {
      // ô trống: một dòng, kể cả khi placeholder dài bị bẻ dòng
      el.style.height = '';
      el.style.overflowY = 'hidden';
      return;
    }
    el.style.height = 'auto';
    const cap = splitLines(el.value).length > 1 ? 220 : 42;
    el.style.height = `${Math.min(el.scrollHeight, cap)}px`;
    // chỉ cho cuộn trong ô khi chữ vượt chiều cao tối đa; nếu không, lăn chuột trên ô làm chữ nhích lên xuống
    el.style.overflowY = el.scrollHeight > cap + 1 ? 'auto' : 'hidden';
  };
  useEffect(grow, [text]);
  // điện thoại: không còn ô gõ tại chỗ, mọi lối thêm việc mở bảng Thêm việc dùng chung (MobileShell nghe nhip:add)
  const openSheet = (t?: string) => window.dispatchEvent(new CustomEvent('nhip:add', { detail: { ...(t ? { text: t } : {}), ...(plantToday ? { today: true } : {}) } }));
  useImperativeHandle(ref, () => ({
    focus: () => {
      if (mobile) return openSheet();
      ta.current?.focus();
      ta.current?.scrollIntoView({ block: 'center' });
    },
    fill: (s) => {
      if (mobile) return openSheet(s);
      setText(s);
      ta.current?.focus();
    },
  }));
  useEffect(() => {
    if (!h.sp.get('n')) return;
    if (mobile) openSheet();
    else ta.current?.focus();
  }, [h.sp]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (mobile) {
    // đợt wow 21/12: nút Thêm ở thanh dưới đã làm việc này; chỉ giữ hàng Thêm việc khi danh sách còn trống
    if (h.pending.length > 0 || h.xem !== 'cho') return null;
    return (
      <div className="hv-capwrap hv-capwrap--m">
        <button type="button" className="hv-addrow" data-tour="add" aria-label="Thêm việc" onClick={() => openSheet()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          <span>Thêm việc…</span>
        </button>
      </div>
    );
  }

  return (
    <div className="hv-capwrap">
      <form className="hv-cap" autoComplete="off" onSubmit={(e) => { e.preventDefault(); commit(); }} data-tour="add">
        <span className="hv-capic" aria-hidden="true"><HI name="plus" size={20} /></span>
        <textarea
          ref={ta}
          rows={1}
          wrap={many ? 'soft' : 'off'}
          value={text}
          aria-label="Ghi nhanh việc"
          placeholder={plantToday ? 'Gieo một việc hôm nay…' : tiny ? QUICK_EXAMPLES_TINY[ex] : small ? QUICK_EXAMPLES_SHORT[ex] : 'Thêm việc… ví dụ: ' + QUICK_EXAMPLES[ex]}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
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
        <button
          ref={qBtn}
          type="button"
          className="hv-capq"
          aria-label="Cách gõ nhanh"
          aria-expanded={tips}
          aria-controls="hv-tips"
          onClick={() => setTips((v) => !v)}
        >
          <span aria-hidden="true">?</span>
        </button>
        <Button type="submit" variant="primary" className="hv-capgo" aria-label={many ? `Thêm ${lines.length} việc` : 'Thêm'}>
          {tiny ? <HI name="plus" size={20} /> : many ? `Thêm ${lines.length} việc` : 'Thả vào bến'}
        </Button>
        {tips && (
          <div id="hv-tips" ref={tipBox} className="hv-tips" role="group" aria-label="Cách gõ nhanh">
            <h4>Gõ một câu, Nhịp tự hiểu</h4>
            <p className="hv-tips-ex" aria-label={QUICK_EXAMPLES[ex]}>
              {splitExample(QUICK_EXAMPLES[ex]).map((p, i) => (p.kind ? <mark key={i} className={'k-' + p.kind}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
            </p>
            {QUICK_TIPS.map((t) => (
              <button
                key={t.note}
                type="button"
                onClick={() => {
                  setText(insertTip(text, t.insert));
                  setTips(false);
                  requestAnimationFrame(() => {
                    const el = ta.current;
                    if (!el) return;
                    el.focus();
                    el.setSelectionRange(el.value.length, el.value.length);
                  });
                }}
              >
                <b>{t.show}</b>
                <span>{t.note}</span>
              </button>
            ))}
          </div>
        )}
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
                    {r.duration ? <span>{fmtDuration(r.duration)}</span> : null}
                    {r.date && r.start !== undefined ? <span className="hv-when">{dayText(r.date, today)} {fmtClock(r.start)} · vào Lịch</span> : r.date ? <span>Làm {dayText(r.date, today).toLowerCase()}</span> : null}
                    {r.repeat && <span>{repeatSummary(r.repeat)}</span>}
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
