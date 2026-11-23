import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { dueInfo } from '../lib/due';
import { parseQuickAdd } from '../lib/quickadd';
import { bestSlot, ceil15, freeSlots, type Slot } from '../lib/schedule';
import { addDays, diffDays, fmtClock, fmtDuration, nowMinutes, today } from '../lib/time';
import { makeId } from '../store/seed';
import { useStore } from '../store/store';
import type { Label, Task } from '../store/types';
import './hop-viec.css';

const SWATCHES = ['#C9B6FF', '#FF8A8A', '#6FD3E0', '#E6D26F', '#B5E36B', '#FF9AE0'];
const DRY_DAYS = 7;
const DAY_END = 1320;

type Pop = { kind: 'sched' | 'label' | 'newlabel'; id: string | null; x: number; y: number } | null;

export function InboxPage() {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const removeTask = useStore((s) => s.removeTask);
  const td = today();
  const now = nowMinutes();

  const [text, setText] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const [nudgeOff, setNudgeOff] = useState(false);
  const [pop, setPop] = useState<Pop>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const labels = data.labels;
  const labelOf = (id: string): Label => labels.find((l) => l.id === id) ?? labels[labels.length - 1];
  const age = (t: Task) => diffDays(td, t.createdAt);

  const inbox = useMemo(() => data.tasks.filter((t) => t.status === 'inbox'), [data.tasks]);
  const visible = labelFilter ? inbox.filter((t) => t.labelId === labelFilter) : inbox;
  const fresh = visible.filter((t) => age(t) < DRY_DAYS);
  const dry = visible.filter((t) => age(t) >= DRY_DAYS);
  const ordered = [...fresh, ...dry];
  const shorts = fresh.filter((t) => t.duration <= 15);

  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, { today: td, labels }) : null), [text, td, labels]);

  // chọn việc đầu tiên khi mở trang hoặc khi việc đang chọn không còn
  useEffect(() => {
    if (sel && !inbox.some((t) => t.id === sel)) setSel(ordered[0]?.id ?? null);
  }, [inbox, sel, ordered]);

  const scheduledToday = data.tasks.filter((t) => t.date === td && t.start !== undefined && t.status !== 'inbox');
  const slotFrom = Math.max(ceil15(now + 5), 480);
  const slots = freeSlots(
    scheduledToday.map((t) => ({ start: t.start as number, duration: t.duration })),
    slotFrom,
    DAY_END,
  );

  /* ---------- hành động ---------- */
  const leave = (id: string, fn: () => void) => {
    setLeaving(id);
    setTimeout(() => {
      setLeaving(null);
      fn();
    }, 260);
  };
  const advanceSel = (id: string) => {
    const i = ordered.findIndex((t) => t.id === id);
    setSel(ordered[i + 1]?.id ?? ordered[i - 1]?.id ?? null);
  };
  const toToday = (t: Task) => {
    advanceSel(t.id);
    patchTask(t.id, { status: 'scheduled', date: td }, `Đã đưa “${t.title}” vào Hôm nay`);
  };
  const toLater = (t: Task) => {
    advanceSel(t.id);
    patchTask(t.id, { status: 'later' }, `Đã để “${t.title}” lại sau`);
  };
  const drop = (t: Task) => {
    advanceSel(t.id);
    removeTask(t.id);
  };
  const schedule = (t: Task, date: string, start: number) => {
    advanceSel(t.id);
    const when = date === td ? fmtClock(start) : date === addDays(td, 1) ? `mai ${fmtClock(start)}` : `${date.slice(8)}/${date.slice(5, 7)} ${fmtClock(start)}`;
    patchTask(t.id, { status: 'scheduled', date, start }, `Đã xếp “${t.title}”: ${when}`);
  };

  const addFromInput = () => {
    if (!parsed || !parsed.title) return;
    const id = makeId('t');
    const colors = SWATCHES;
    change(`Đã thêm “${parsed.title}”`, (d) => {
      let labelId = parsed.labelId ?? 'canhan';
      let nextLabels = d.labels;
      if (!parsed.labelId && parsed.newLabel) {
        const name = parsed.newLabel.charAt(0).toUpperCase() + parsed.newLabel.slice(1);
        labelId = makeId('l');
        nextLabels = [...d.labels, { id: labelId, name, color: colors[(d.labels.length - 4) % colors.length] }];
      }
      const task: Task = {
        id,
        title: parsed.title,
        labelId,
        duration: parsed.duration ?? 30,
        status: 'inbox',
        createdAt: td,
        ...(parsed.due ? { due: parsed.due } : {}),
        ...(parsed.dueTime !== undefined ? { dueTime: parsed.dueTime } : {}),
        ...(parsed.urgent ? { urgent: true } : {}),
      };
      return { ...d, labels: nextLabels, tasks: [task, ...d.tasks] };
    });
    setText('');
    setSel(id);
    setFreshId(id);
    setLabelFilter(null);
    setTimeout(() => setFreshId(null), 900);
  };

  /* ---------- phím tắt ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const cur = ordered.find((t) => t.id === sel);
      if (pop) {
        // menu đang mở: phím 1-4 chọn nhanh giờ, Esc đóng
        if (k === 'escape') setPop(null);
        else if (pop.kind === 'sched' && /^[1-4]$/.test(k)) {
          const t = data.tasks.find((x) => x.id === pop.id);
          const o = t && schedOptions(t)[+k - 1];
          if (t && o) {
            e.preventDefault();
            setPop(null);
            leave(t.id, () => schedule(t, o.date, o.start));
          }
        }
        return;
      }
      const i = ordered.findIndex((t) => t.id === sel);
      if (k === 'n') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (k === 'z') {
        useStore.getState().undo();
      } else if (k === 'j' || k === 'arrowdown') {
        e.preventDefault();
        setSel(ordered[Math.min(ordered.length - 1, i + 1)]?.id ?? null);
      } else if (k === 'k' || k === 'arrowup') {
        e.preventDefault();
        setSel(ordered[Math.max(0, i - 1)]?.id ?? null);
      } else if (cur && k === 't') toToday(cur);
      else if (cur && k === 's') toLater(cur);
      else if (cur && k === 'x') drop(cur);
      else if (cur && k === 'l') {
        const btn = document.querySelector<HTMLElement>('.pg-inbox .row.sel [data-act="sched"]');
        if (btn) openSched(cur.id, btn);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.pop, [data-act="sched"], .lb, .seed, #lnew')) setPop(null);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    document.querySelector('.pg-inbox .row.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const openSched = (id: string, anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect();
    setPop({ kind: 'sched', id, x: Math.min(innerWidth - 286, r.right - 270), y: r.bottom + 8 > innerHeight - 300 ? r.top - 270 : r.bottom + 8 });
  };
  const openLabel = (id: string, anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect();
    setPop({ kind: 'label', id, x: Math.max(10, Math.min(innerWidth - 286, r.left)), y: r.bottom + 8 > innerHeight - 330 ? Math.max(10, r.top - 300) : r.bottom + 8 });
  };

  /* ---------- dòng thời gian hôm nay ---------- */
  const TLS = Math.max(420, Math.min(1200, Math.floor((now - 30) / 60) * 60));
  const TLE = 1320;
  const pos = (m: number) => `${(((m - TLS) / (TLE - TLS)) * 100).toFixed(2)}%`;
  const selTask = sel ? inbox.find((t) => t.id === sel) : undefined;
  const fits = selTask ? slots.filter((s) => s.end - s.start >= selTask.duration) : [];
  const best = selTask ? bestSlot(slots, selTask.duration) : null;
  const freeTotal = slots.reduce((a, s) => a + s.end - s.start, 0);
  const hoursLines: number[] = [];
  for (let h = Math.ceil(TLS / 120) * 2; h <= 22; h += 2) hoursLines.push(h);
  const placeIn = (t: Task, s: Slot) => {
    if (t.duration > s.end - s.start) {
      useStore.getState().say(`Việc này cần ${fmtDuration(t.duration)}, khoảng trống chỉ ${fmtDuration(s.end - s.start)}`);
      return;
    }
    schedule(t, td, s.start);
  };

  /* ---------- đề xuất giờ ---------- */
  const schedOptions = (t: Task) => {
    const opts: Array<{ label: string; hint: string; date: string; start: number; smart?: boolean }> = [];
    const fit = slots.filter((s) => s.end - s.start >= t.duration);
    const b = bestSlot(slots, t.duration);
    if (b) opts.push({ label: `Hôm nay · ${fmtClock(b.start)}`, hint: `trống ${fmtDuration(b.end - b.start)}`, date: td, start: b.start, smart: true });
    const other = fit.find((s) => s !== b);
    if (other) opts.push({ label: `Hôm nay · ${fmtClock(other.start)}`, hint: `trống ${fmtDuration(other.end - other.start)}`, date: td, start: other.start });
    opts.push({ label: 'Ngày mai · 09:00', hint: '', date: addDays(td, 1), start: 540 });
    opts.push({ label: 'Ngày kia · 09:00', hint: '', date: addDays(td, 2), start: 540 });
    return opts.slice(0, 4);
  };

  const counts = (id: string | null) => (id ? inbox.filter((t) => t.labelId === id).length : inbox.length);

  const rowFor = (t: Task) => {
    const lb = labelOf(t.labelId);
    const dry_ = age(t) >= DRY_DAYS;
    const di = dueInfo(t.due, t.dueTime, td);
    return (
      <div
        key={t.id}
        className={'row' + (dry_ ? ' dry' : '') + (t.id === sel ? ' sel' : '') + (t.id === freshId ? ' new' : '') + (t.id === leaving ? ' out' : '')}
        draggable
        data-id={t.id}
        style={{ ['--c' as string]: dry_ ? '#9C8466' : lb.color }}
        role="option"
        tabIndex={t.id === sel ? 0 : -1}
        aria-selected={t.id === sel}
        onClick={() => setSel(t.id)}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', t.id);
          e.dataTransfer.effectAllowed = 'move';
          setSel(t.id);
        }}
      >
        <span
          className="seed"
          title={lb.name}
          onClick={(e) => {
            e.stopPropagation();
            openLabel(t.id, e.currentTarget);
          }}
        >
          <i className="rg" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="nm">
            {t.title}
            {t.urgent && <span className="gap">Gấp</span>}
          </div>
          <div className="mt">
            <button
              type="button"
              className="lb"
              title="Đổi nhãn"
              onClick={(e) => {
                e.stopPropagation();
                openLabel(t.id, e.currentTarget);
              }}
            >
              <i style={{ background: lb.color }} />
              {lb.name}
            </button>
            <em className="sp">·</em>
            {fmtDuration(t.duration)}
            {di && (
              <>
                <em className="sp">·</em>
                <span className={di.level}>{di.text}</span>
              </>
            )}
          </div>
        </div>
        <div className="age">{dry_ ? `${age(t)} ngày` : ''}</div>
        <div className="ra">
          <button type="button" className="t1" title="Đưa vào Hôm nay (T)" onClick={(e) => { e.stopPropagation(); leave(t.id, () => toToday(t)); }}>
            <Icon name="sun" size={15} />
            Hôm nay
          </button>
          <button type="button" data-act="sched" title="Lên lịch (L)" aria-label="Lên lịch" onClick={(e) => { e.stopPropagation(); openSched(t.id, e.currentTarget); }}>
            <Icon name="cal" size={16} />
          </button>
          <button type="button" title="Để sau (S)" aria-label="Để sau" onClick={(e) => { e.stopPropagation(); leave(t.id, () => toLater(t)); }}>
            <Icon name="moon" size={16} />
          </button>
          <button type="button" className="x" title="Bỏ (X)" aria-label="Bỏ" onClick={(e) => { e.stopPropagation(); leave(t.id, () => drop(t)); }}>
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
    );
  };

  const popTask = pop?.id ? data.tasks.find((t) => t.id === pop.id) : undefined;

  return (
    <div className="pg-inbox ma" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Hộp việc" sub={inbox.length ? `${inbox.length} việc chờ xếp` : 'trống trơn'} />

      <div className="cap">
        <label className="cbox">
          <Icon name="plus" size={20} style={{ color: 'var(--tx2)' }} />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addFromInput();
              } else if (e.key === 'Escape') {
                setText('');
                inputRef.current?.blur();
              }
            }}
            autoComplete="off"
            aria-label="Thêm việc mới"
            placeholder="Thêm việc… ví dụ: nộp báo cáo thứ 6 lúc 9h #công-việc"
          />
          <kbd>N</kbd>
        </label>
        <div className="cchips" aria-live="polite">
          {parsed && (parsed.due || parsed.dueTime !== undefined || parsed.duration || parsed.labelId || parsed.newLabel || parsed.urgent) && (
            <>
              <span className="tip">Nhịp hiểu là</span>
              {parsed.due && (
                <span className="chip">
                  <Icon name="cal" size={13} />
                  {parsed.due === td ? 'Hôm nay' : parsed.due === addDays(td, 1) ? 'Ngày mai' : `${parsed.due.slice(8)}/${parsed.due.slice(5, 7)}`}
                </span>
              )}
              {parsed.dueTime !== undefined && (
                <span className="chip">
                  <Icon name="clock" size={13} />
                  {fmtClock(parsed.dueTime)}
                </span>
              )}
              {parsed.duration && (
                <span className="chip">
                  <Icon name="hg" size={13} />
                  {fmtDuration(parsed.duration)}
                </span>
              )}
              {parsed.labelId && (
                <span className={'chip' + (parsed.guessed ? ' g' : '')}>
                  <i className="dot" style={{ background: labelOf(parsed.labelId).color }} />
                  {labelOf(parsed.labelId).name}
                  {parsed.guessed ? ' · Nhịp đoán' : ''}
                </span>
              )}
              {!parsed.labelId && parsed.newLabel && <span className="chip g">Nhãn mới: {parsed.newLabel}</span>}
              {parsed.urgent && (
                <span className="chip pr">
                  <Icon name="flag" size={13} />
                  Gấp
                </span>
              )}
              <span className="tip" style={{ marginLeft: 'auto' }}>Enter để thêm</span>
            </>
          )}
        </div>
        <div className="lbar" role="group" aria-label="Lọc theo nhãn">
          <button type="button" className={'lc' + (!labelFilter ? ' on' : '')} onClick={() => setLabelFilter(null)}>
            Tất cả <b>{counts(null)}</b>
          </button>
          {labels.map((l) => (
            <button key={l.id} type="button" className={'lc' + (labelFilter === l.id ? ' on' : '')} onClick={() => setLabelFilter(labelFilter === l.id ? null : l.id)}>
              <i style={{ background: l.color }} />
              {l.name} <b>{counts(l.id)}</b>
            </button>
          ))}
          <button
            type="button"
            className="lc add"
            id="lnew"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setPop({ kind: 'newlabel', id: null, x: r.left, y: r.bottom + 8 });
            }}
          >
            <Icon name="plus" size={13} />
            Nhãn
          </button>
        </div>
      </div>

      <div className="body">
        <section className="mode ma" aria-label="Danh sách">
          <div className="list scroll" role="listbox" aria-label="Các việc trong hộp">
            {shorts.length >= 2 && !nudgeOff && !labelFilter && slots.length > 0 && (
              <div className="nudge">
                <Icon name="spark" size={17} />
                <span>
                  <b>{shorts.length} việc ngắn</b> vừa khít khoảng trống {fmtClock(slots[0].start)} hôm nay.
                </span>
                <span className="sp" />
                <button
                  className="b sm w"
                  type="button"
                  onClick={() => {
                    let cs = slots[0].start;
                    const assignments = new Map<string, number>();
                    shorts.forEach((t) => {
                      assignments.set(t.id, cs);
                      cs += t.duration + 5;
                    });
                    change(`Đã xếp ${shorts.length} việc ngắn vào ${fmtClock(slots[0].start)}`, (d) => ({
                      ...d,
                      tasks: d.tasks.map((t) => (assignments.has(t.id) ? { ...t, status: 'scheduled', date: td, start: assignments.get(t.id) } : t)),
                    }));
                  }}
                >
                  Xếp vào
                </button>
                <button className="x" type="button" aria-label="Ẩn gợi ý" onClick={() => setNudgeOff(true)}>
                  <Icon name="x" size={15} />
                </button>
              </div>
            )}
            {fresh.map(rowFor)}
            {dry.length > 0 && (
              <>
                <div className="grp">
                  Để lâu rồi<i />
                  <button
                    type="button"
                    onClick={() => patchTasks(dry.map((t) => t.id), { status: 'later' }, `Đã để ${dry.length} việc cũ lại sau`)}
                  >
                    Để sau cả {dry.length}
                  </button>
                </div>
                {dry.map(rowFor)}
              </>
            )}
            {!visible.length && (
              <div className="zero">
                {labelFilter ? (
                  'Chưa có việc nào mang nhãn này.'
                ) : (
                  <>
                    <b>Hộp việc đang trống</b>Gõ ở trên để thêm việc đầu tiên.
                    <div style={{ marginTop: 16 }}>
                      <Link className="b w" to="/hom-nay">Về Hôm nay</Link>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <aside className="td" aria-label="Hôm nay">
            <h3>
              Hôm nay<span>còn {fmtDuration(freeTotal)} trống</span>
            </h3>
            <div className={'tl' + (selTask ? ' pick' : '')}>
              {hoursLines.map((h) => (
                <div key={h} style={{ display: 'contents' }}>
                  <div className="ln" style={{ top: pos(h * 60) }} />
                  <span className="hr" style={{ top: pos(h * 60) }}>{h}:00</span>
                </div>
              ))}
              {selTask &&
                fits.map((s, i) => {
                  const isBest = s === best;
                  return (
                    <div
                      key={s.start}
                      className={'fr' + (isBest ? ' best' : '') + (dragOver === i ? ' over' : '')}
                      style={{ top: pos(s.start), height: `calc(${(((s.end - s.start) / (TLE - TLS)) * 100).toFixed(2)}% - 3px)` }}
                      role="button"
                      tabIndex={0}
                      onClick={() => placeIn(selTask, s)}
                      onKeyDown={(e) => e.key === 'Enter' && placeIn(selTask, s)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(i);
                      }}
                      onDragLeave={() => setDragOver(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(null);
                        const t = inbox.find((x) => x.id === e.dataTransfer.getData('text/plain'));
                        if (t) placeIn(t, s);
                      }}
                    >
                      {isBest ? '✦ Nhịp gợi ý' : `Trống ${fmtDuration(s.end - s.start)}`}
                      <span>{fmtClock(s.start)}</span>
                    </div>
                  );
                })}
              {selTask && !fits.length && (
                <div className="nofit">Hôm nay không còn khoảng trống đủ {fmtDuration(selTask.duration)}. Thử xếp sang ngày mai.</div>
              )}
              {scheduledToday
                .filter((t) => (t.start as number) + t.duration > TLS)
                .map((t) => {
                  const c = labelOf(t.labelId).color;
                  const s0 = Math.max(t.start as number, TLS);
                  const e0 = Math.min((t.start as number) + t.duration, TLE);
                  return (
                    <div
                      key={t.id}
                      className={'bk' + (t.status === 'done' || (t.start as number) + t.duration <= now ? ' done' : '')}
                      style={{ top: pos(s0), height: `calc(${(((e0 - s0) / (TLE - TLS)) * 100).toFixed(2)}% - 2px)`, ['--c' as string]: c, background: `color-mix(in srgb, ${c} 26%, transparent)` }}
                    >
                      {t.title}
                    </div>
                  );
                })}
              {now >= TLS && now <= TLE && <div className="nw" style={{ top: pos(now) }} />}
            </div>
          </aside>
        </section>
      </div>

      {pop &&
        createPortal(
          <div className="pg-inbox" style={{ display: 'contents' }}>
            <div className="pop show" role="menu" style={{ left: pop.x, top: pop.y }}>
              {pop.kind === 'sched' && popTask && (
                <>
                  <div className="pk">Giờ trống cho {fmtDuration(popTask.duration)}</div>
                  {schedOptions(popTask).map((o, i) => (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => {
                        setPop(null);
                        leave(popTask.id, () => schedule(popTask, o.date, o.start));
                      }}
                    >
                      <Icon name={o.smart ? 'spark' : 'clock'} size={15} />
                      {o.label}
                      <small className={o.smart ? 'ok' : ''}>{o.hint ? `${o.hint} · ${i + 1}` : `phím ${i + 1}`}</small>
                    </button>
                  ))}
                  <hr />
                  <Link className="pop-link" to="/lich" onClick={() => setPop(null)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', fontSize: 14, fontWeight: 600, color: 'inherit', textDecoration: 'none' }}>
                    <Icon name="cal" size={15} />
                    Mở Lịch để kéo thả
                  </Link>
                </>
              )}
              {pop.kind === 'label' && popTask && (
                <>
                  <div className="pk">Nhãn của việc này</div>
                  {labels.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        patchTask(popTask.id, { labelId: l.id }, `Đã đổi nhãn thành “${l.name}”`);
                        setPop(null);
                      }}
                    >
                      <i className="dot" style={{ background: l.color }} />
                      {l.name}
                      {popTask.labelId === l.id && <small>✓</small>}
                    </button>
                  ))}
                </>
              )}
              {pop.kind === 'newlabel' && <NewLabelForm onDone={() => setPop(null)} />}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function NewLabelForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(SWATCHES[0]);
  const addLabel = useStore((s) => s.addLabel);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const save = () => {
    const n = name.trim();
    if (!n) return;
    addLabel(n.charAt(0).toUpperCase() + n.slice(1), color);
    onDone();
  };
  return (
    <>
      <div className="pk">Nhãn mới</div>
      <input
        ref={ref}
        className="nlin"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') onDone();
        }}
        placeholder="Tên nhãn, ví dụ: Đọc sách"
        autoComplete="off"
      />
      <div className="sws">
        {SWATCHES.map((c) => (
          <button key={c} type="button" className={'sw' + (c === color ? ' on' : '')} style={{ background: c }} aria-label="Màu" onClick={() => setColor(c)} />
        ))}
      </div>
      <button type="button" className="b w sm" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={save}>
        Tạo nhãn
      </button>
    </>
  );
}
