import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HintToggle } from '../components/HintToggle';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { useHint } from '../lib/hint';
import { PageHeader } from '../components/PageHeader';
import { goalOfHabit, periodOf, streak, weekProgress, weekdayOf, type Period } from '../lib/habits';
import { ProgressRing } from '../components/ProgressRing';
import { isRealEnter } from '../lib/keys';
import { useClock } from '../lib/useClock';
import { addHabit, addReminderBlock, removeHabit, toggleHabitDay, updateHabit, type HabitForm } from '../store/habits';
import { useStore } from '../store/store';
import type { Habit, Label } from '../store/types';
import { HabitDetail } from './habits/HabitDetail';
import { HabitFormPop } from './habits/HabitForm';
import { HabitRow } from './habits/HabitRow';
import { colorVar, Flame, WN } from './habits/parts';
import './thoi-quen.css';

type Pop = { habit: Habit | null; x: number; y: number } | null;

const PERIODS: Array<{ key: Period; title: string; icon: 'sun' | 'moon' | 'clock' }> = [
  { key: 'sang', title: 'Buổi sáng', icon: 'sun' },
  { key: 'chieu', title: 'Chiều & Tối', icon: 'moon' },
  { key: 'khong', title: 'Không có giờ nhắc', icon: 'clock' },
];

const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** Trang Thói quen: danh sách có tick và tick bù, chuỗi ngày, bảng 12 tuần và chi tiết thói quen đang chọn. */
export function HabitsPage() {
  const [params, setParams] = useSearchParams();
  const habits = useStore((s) => s.data.habits);
  const labels = useStore((s) => s.data.labels);
  const goals = useStore((s) => s.data.goals);
  const say = useStore((s) => s.say);
  const { today: td } = useClock();

  const [filter, setFilter] = useState<string>('all');
  const [selId, setSelId] = useState<string | null>(null);
  const [pop, setPop] = useState<Pop>(null);
  const [quick, setQuick] = useState('');
  const hint = useHint('habits-legend');
  const addBtn = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const quickRef = useRef<HTMLInputElement>(null);

  const labelOf = useCallback((id: string): Label => labels.find((l) => l.id === id) ?? labels.find((l) => l.id === 'canhan') ?? labels[0], [labels]);

  // nhãn đang có thói quen (theo thứ tự xuất hiện đầu tiên); bộ lọc tự về "Tất cả" khi nhãn không còn thói quen nào
  const usedLabels = useMemo(() => {
    const out: Label[] = [];
    for (const h of habits) {
      const l = labels.find((x) => x.id === h.labelId);
      if (l && !out.includes(l)) out.push(l);
    }
    return out;
  }, [labels, habits]);
  const activeFilter = filter !== 'all' && usedLabels.some((l) => l.id === filter) ? filter : 'all';
  const vis = useMemo(() => (activeFilter === 'all' ? habits : habits.filter((h) => h.labelId === activeFilter)), [habits, activeFilter]);
  const groups = useMemo(
    () =>
      PERIODS.map((p) => ({ ...p, items: vis.filter((h) => periodOf(h.at) === p.key).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')) })).filter((g) => g.items.length),
    [vis],
  );
  /** thứ tự hiện trên màn hình (theo nhóm buổi), dùng cho mũi tên và chọn mặc định */
  const ordered = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const sel = ordered.find((h) => h.id === selId) ?? ordered[0] ?? null;

  const doneToday = habits.filter((h) => h.log[td]).length;
  const prog = useMemo(() => weekProgress(habits, td), [habits, td]);
  /** thói quen đang giữ chuỗi dài nhất: điểm nhấn khích lệ trên thanh tuần */
  const top = useMemo(
    () => habits.reduce<{ h: Habit; n: number } | null>((a, h) => {
      const n = streak(h, td);
      return !a || n > a.n ? { h, n } : a;
    }, null),
    [habits, td],
  );

  /* ---------- thao tác ---------- */
  const tick = (id: string, date: string) => {
    setSelId(id);
    toggleHabitDay(id, date, td);
  };

  const openPop = (habit: Habit | null, anchor: HTMLElement | null) => {
    opener.current = (document.activeElement as HTMLElement) ?? null;
    const r = anchor?.getBoundingClientRect();
    const x = r ? Math.max(10, Math.min(innerWidth - 346, r.right - 330)) : Math.max(300, innerWidth / 2 - 165);
    const y = r ? Math.max(10, Math.min(innerHeight - (goals.length ? 540 : 470), r.bottom + 8)) : 100;
    setPop({ habit, x, y });
  };
  const closePop = useCallback(() => {
    setPop(null);
    const el = opener.current;
    opener.current = null;
    if (el && el !== document.body && el.isConnected) setTimeout(() => el.focus(), 0);
  }, []);

  const submitForm = (form: HabitForm) => {
    const r = pop?.habit ? updateHabit(pop.habit.id, form) : addHabit(form);
    if (r.ok) {
      setSelId(r.id);
      // thói quen vừa lưu phải thấy được ngay, không bị bộ lọc nhãn che
      setFilter((f) => (f === 'all' || f === form.labelId ? f : 'all'));
      closePop();
    }
    return r;
  };

  const quickAdd = () => {
    const name = quick.trim();
    if (!name) {
      quickRef.current?.focus();
      return;
    }
    const r = addHabit({ name, labelId: activeFilter === 'all' ? 'canhan' : activeFilter, perWeek: 5, at: '08:00' });
    if (r.ok) {
      setSelId(r.id);
      setQuick('');
    } else say(r.error);
  };

  // phím N: thêm thói quen mới (dùng bản mới nhất của hàm qua ref)
  const openNew = useRef<() => void>(() => {});
  openNew.current = () => openPop(null, addBtn.current);
  useEffect(() => {
    if (params.get('them') !== '1') return;
    openNew.current();
    const next = new URLSearchParams(params);
    next.delete('them');
    setParams(next, { replace: true });
  }, [params, setParams]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.key.toLowerCase() !== 'n' || isTyping(e.target as HTMLElement)) return;
      // đang có hộp thoại hoặc form thêm/sửa thì không mở form mới đè lên
      if (document.querySelector('[aria-modal="true"], .pg-habits .pop')) return;
      e.preventDefault();
      openNew.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /** Mũi tên lên xuống chọn thói quen kế bên; Delete xóa thói quen đang chọn (có Hoàn tác). */
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const id = t.dataset.nm;
    if (!id) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const i = ordered.findIndex((h) => h.id === id);
      const next = ordered[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      setSelId(next.id);
      listRef.current?.querySelector<HTMLElement>(`[data-nm="${next.id}"]`)?.focus();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      const i = ordered.findIndex((h) => h.id === id);
      const after = ordered[i + 1] ?? ordered[i - 1];
      removeHabit(id);
      if (after) setSelId(after.id);
      if (after) setTimeout(() => listRef.current?.querySelector<HTMLElement>(`[data-nm="${after.id}"]`)?.focus(), 0);
    }
  };

  return (
    <div className="pg-habits" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Thói quen" sub={habits.length ? `${doneToday}/${habits.length} hôm nay` : undefined}>
        <button
          ref={addBtn}
          className="b w"
          type="button"
          data-hpop-opener
          onClick={(e) => (pop ? closePop() : openPop(null, e.currentTarget))}
          title="Thêm thói quen (N)"
        >
          <Icon name="plus" />
          Thói quen
        </button>
      </PageHeader>

      {habits.length === 0 ? (
        <div className="empty">
          <EmptyState
            art="habit"
            title="Chưa có thói quen nào"
            description="Gieo một thói quen nhỏ rồi tick mỗi ngày để lên chuỗi."
            action={
              <button className="b w" type="button" data-hpop-opener onClick={(e) => openPop(null, e.currentTarget)}>
                <Icon name="plus" />
                Thêm thói quen
              </button>
            }
          />
        </div>
      ) : (
        <div className="body">
          <section className="left" aria-label="Danh sách thói quen">
            <div className="wtop">
              <div className="wtop-l">
                <span className="wring" role="progressbar" aria-label="Tiến độ tuần này" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prog.pct}>
                  <ProgressRing pct={prog.pct} size={50} stroke={5} color={['#7CE3B0', '#FFD27A']}>
                    {prog.pct}%
                  </ProgressRing>
                </span>
                <div className="wtxt">
                  <b>
                    Tuần này · {prog.got}/{prog.total}
                  </b>
                  <span>{prog.daysLeft ? `còn ${prog.daysLeft} ngày` : 'hôm nay chốt tuần'}</span>
                </div>
                {top && top.n > 0 && (
                  <span className={'wbest' + (top.n >= 7 ? ' hot' : '')} title={`Chuỗi dài nhất đang giữ: ${top.h.name}`}>
                    <Flame />
                    <b>{top.n}</b> ngày
                    <em>{top.h.name}</em>
                  </span>
                )}
              </div>
              <div className="filts" role="group" aria-label="Lọc theo nhãn">
                <button type="button" className={activeFilter === 'all' ? 'on' : ''} aria-pressed={activeFilter === 'all'} onClick={() => setFilter('all')}>
                  Tất cả
                </button>
                {usedLabels.map((l) => (
                  <button key={l.id} type="button" className={activeFilter === l.id ? 'on' : ''} aria-pressed={activeFilter === l.id} onClick={() => setFilter(l.id)}>
                    <i style={{ background: l.color }} />
                    {l.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="gh">
              <span className="gh-q">
                <HintToggle open={hint.open} onToggle={hint.toggle} label="Chú giải ô màu và phím tắt" />
              </span>
              <span aria-hidden="true" />
              <span className="wk">
                {WN.map((w, i) => (
                  <span key={w} className={i === weekdayOf(td) ? 'on' : undefined}>
                    {w}
                  </span>
                ))}
              </span>
              <span style={{ textAlign: 'right' }}>Chuỗi</span>
            </div>
            {hint.open && (
              <div className="legend" style={colorVar(sel ? labelOf(sel.labelId).color : '#9BF0C6')}>
                <span>
                  <i className="lc d" />
                  Đã làm
                </span>
                <span>
                  <i className="lc r" />
                  Nghỉ hợp lệ
                </span>
                <span>
                  <i className="lc m" />
                  Chưa làm
                </span>
                <span>
                  <i className="lc t" />
                  Hôm nay
                </span>
                <span>
                  <i className="lc f" />
                  Chưa tới
                </span>
                <span className="hint-k">Bấm ô để tick bù · Phím N: thêm mới</span>
              </div>
            )}

            <div className="list" ref={listRef} onKeyDown={onListKey}>
              {groups.map((g) => (
                <div key={g.key} role="group" aria-label={`${g.title}, ${g.items.filter((h) => h.log[td]).length}/${g.items.length} xong`}>
                  <div className="grp-h">
                    <Icon name={g.icon} />
                    {g.title}
                  </div>
                  {g.items.map((h) => (
                    <HabitRow key={h.id} habit={h} label={labelOf(h.labelId)} goalTitle={goalOfHabit(h, goals)?.title} today={td} selected={sel?.id === h.id} onSelect={setSelId} onToggle={tick} />
                  ))}
                </div>
              ))}
            </div>


            <div className="qadd">
              <Icon name="plus" />
              <input
                ref={quickRef}
                value={quick}
                maxLength={60}
                aria-label="Tên thói quen mới"
                placeholder="Thêm thói quen mới, ví dụ: Uống đủ nước (Enter để lưu)"
                autoComplete="off"
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (isRealEnter(e)) {
                    e.preventDefault();
                    quickAdd();
                  }
                }}
              />
              <button className="b sm" type="button" onClick={quickAdd}>
                Thêm
              </button>
            </div>
          </section>

          {sel && (
            <HabitDetail
              habit={sel}
              label={labelOf(sel.labelId)}
              today={td}
              onEdit={(e) => (pop && pop.habit?.id === sel.id ? closePop() : openPop(sel, e.currentTarget))}
              onDelete={() => {
                // bỏ con trỏ khỏi nút Xóa để Enter lần nữa không xóa nhầm thói quen kế
                (document.activeElement as HTMLElement | null)?.blur?.();
                removeHabit(sel.id);
              }}
              onToggleDay={(date) => toggleHabitDay(sel.id, date, td)}
              onReminder={(wd) => addReminderBlock(sel.id, wd, td)}
            />
          )}
        </div>
      )}

      {pop && (
        <HabitFormPop
          key={pop.habit?.id ?? 'new'}
          habit={pop.habit}
          labels={labels}
          goals={goals}
          defaultLabelId={activeFilter === 'all' ? 'canhan' : activeFilter}
          x={pop.x}
          y={pop.y}
          onSubmit={submitForm}
          onClose={closePop}
        />
      )}
    </div>
  );
}
