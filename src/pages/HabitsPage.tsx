import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { ProgressRing } from '../components/ProgressRing';
import { goalOfHabit, periodOf, weekProgress, weekdayOf, type Period } from '../lib/habits';
import { useClock } from '../lib/useClock';
import { addHabit, addReminderBlock, removeHabit, toggleHabitDay, updateHabit, type HabitForm } from '../store/habits';
import { useStore } from '../store/store';
import type { Habit, Label } from '../store/types';
import { HabitDetail } from './habits/HabitDetail';
import { HabitFormModal } from './habits/HabitForm';
import { HabitRow } from './habits/HabitRow';
import { colorVar, WN } from './habits/parts';
import './thoi-quen.css';

type ModalState = { habit: Habit | null } | null;

const PERIODS: Array<{ key: Period; title: string; icon: 'sun' | 'moon' | 'clock' }> = [
  { key: 'sang', title: 'Buổi sáng', icon: 'sun' },
  { key: 'chieu', title: 'Chiều & Tối', icon: 'moon' },
  { key: 'khong', title: 'Không có giờ nhắc', icon: 'clock' },
];

const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** Trang Thói quen: tiến độ hôm nay, danh sách tick & chuỗi nối 7 ngày, chi tiết phẳng có Mốc kế tiếp & lịch sử 12 tuần. */
export function HabitsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const habits = useStore((s) => s.data.habits);
  const labels = useStore((s) => s.data.labels);
  const goals = useStore((s) => s.data.goals);
  const { today: td } = useClock();

  const [filter, setFilter] = useState<string>('all');
  const [selId, setSelId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [ghStuck, setGhStuck] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const ghSentinelRef = useRef<HTMLDivElement>(null);

  const syncGhStuck = useCallback(() => {
    const body = bodyRef.current;
    const sen = ghSentinelRef.current;
    if (!body || !sen) return;
    const next = body.scrollTop > 0 && sen.getBoundingClientRect().top < body.getBoundingClientRect().top - 1;
    setGhStuck((prev) => (prev === next ? prev : next));
  }, []);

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
  useEffect(() => {
    syncGhStuck();
  }, [syncGhStuck, activeFilter, vis.length]);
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
  const leftToday = habits.length - doneToday;

  /* ---------- thao tác ---------- */
  const selectHabit = useCallback((id: string) => {
    setSelId(id);
    setConfirmDeleteId(null);
  }, []);

  const tick = useCallback(
    (id: string, date: string) => {
      setSelId(id);
      setConfirmDeleteId(null);
      toggleHabitDay(id, date, td);
    },
    [td],
  );

  const openModal = useCallback((habit: Habit | null) => {
    setConfirmDeleteId(null);
    setModal({ habit });
  }, []);
  const closeModal = useCallback(() => setModal(null), []);

  const latest = useRef({ sel, ordered });
  latest.current = { sel, ordered };

  const onEditSel = useCallback(() => {
    const s = latest.current.sel;
    if (s) openModal(s);
  }, [openModal]);

  const onRequestDeleteSel = useCallback(() => {
    const s = latest.current.sel;
    if (s) setConfirmDeleteId(s.id);
  }, []);

  const onCancelDeleteSel = useCallback(() => setConfirmDeleteId(null), []);

  const onConfirmDeleteSel = useCallback(() => {
    const { sel: s, ordered: list } = latest.current;
    if (!s) return;
    const idx = list.findIndex((x) => x.id === s.id);
    const after = list[idx + 1] ?? list[idx - 1];
    (document.activeElement as HTMLElement | null)?.blur?.();
    setConfirmDeleteId(null);
    removeHabit(s.id);
    if (after) setSelId(after.id);
  }, []);

  const onToggleDaySel = useCallback(
    (date: string) => {
      const s = latest.current.sel;
      if (s) toggleHabitDay(s.id, date, td);
    },
    [td],
  );

  const onReminderSel = useCallback(
    (wd: number) => {
      const s = latest.current.sel;
      if (s) addReminderBlock(s.id, wd, td);
    },
    [td],
  );

  const onOpenGoal = useCallback(
    (goalId: string) => {
      navigate(`/muc-tieu?g=${encodeURIComponent(goalId)}`);
    },
    [navigate],
  );

  const submitForm = (form: HabitForm) => {
    const r = modal?.habit ? updateHabit(modal.habit.id, form) : addHabit(form);
    if (r.ok) {
      setSelId(r.id);
      setFilter((f) => (f === 'all' || f === form.labelId ? f : 'all'));
      closeModal();
    }
    return r;
  };

  // ?them=1 từ menu tạo nhanh trên thanh bên
  useEffect(() => {
    if (params.get('them') !== '1') return;
    openModal(null);
    const next = new URLSearchParams(params);
    next.delete('them');
    setParams(next, { replace: true });
  }, [params, setParams, openModal]);

  // phím N mở hộp thoại ở keyup để ký tự "n" không lọt vào ô Tên vừa tự focus
  useEffect(() => {
    let pendingNew = false;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTyping(e.target as HTMLElement)) {
        pendingNew = false;
        return;
      }
      if (e.key.toLowerCase() === 'n' && !modal && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) pendingNew = true;
      } else {
        pendingNew = false;
      }
    };
    const onKeyUp = (e: globalThis.KeyboardEvent) => {
      if (!pendingNew) return;
      if (e.key.toLowerCase() === 'n') {
        pendingNew = false;
        if (!modal && !document.querySelector('[aria-modal="true"]')) openModal(null);
      } else {
        pendingNew = false;
      }
    };
    const onBlur = () => {
      pendingNew = false;
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [modal, openModal]);

  /** Mũi tên lên xuống chọn thói quen kế bên; Delete mở xác nhận xóa ngay trong bảng chi tiết. */
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const id = t.dataset.nm;
    if (!id) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const i = ordered.findIndex((h) => h.id === id);
      const next = ordered[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      selectHabit(next.id);
      listRef.current?.querySelector<HTMLElement>(`[data-nm="${next.id}"]`)?.focus();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      setSelId(id);
      setConfirmDeleteId(id);
    }
  };

  return (
    <div className="pg-habits" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Thói quen">
        <button className="b w" data-tour="habit-add" type="button" onClick={() => openModal(null)} title="Thêm thói quen (N)">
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
              <button className="b w" type="button" onClick={() => openModal(null)}>
                <Icon name="plus" />
                Thêm thói quen
              </button>
            }
          />
        </div>
      ) : (
        <div className="body" ref={bodyRef} onScroll={syncGhStuck}>
          <section className="left" aria-label="Danh sách thói quen">
            <div className="wtop">
              <div className="wtop-l">
                <span className={'wring' + (habits.length >= 10 ? ' wide' : '')} role="progressbar" aria-label="Thói quen đã làm hôm nay" aria-valuemin={0} aria-valuemax={habits.length} aria-valuenow={doneToday}>
                  <ProgressRing pct={(doneToday / habits.length) * 100} size={52} stroke={5} color={['#7CE3B0', '#CFFBE4']}>
                    {doneToday}
                    <small>/{habits.length}</small>
                  </ProgressRing>
                </span>
                <div className="wtxt">
                  <b>{leftToday ? `Còn ${leftToday} thói quen hôm nay` : 'Xong hết hôm nay'}</b>
                  <span title={`Đã làm ${prog.got} trên ${prog.total} buổi đặt ra cho tuần này`}>
                    Tuần này {prog.got}/{prog.total} buổi
                  </span>
                </div>
              </div>
              {usedLabels.length > 1 && (
                <div className="filts" role="group" aria-label="Lọc theo nhãn">
                  <button type="button" className={activeFilter === 'all' ? 'on' : ''} aria-pressed={activeFilter === 'all'} onClick={() => setFilter('all')}>
                    Tất cả
                  </button>
                  {usedLabels.map((l) => (
                    <button key={l.id} type="button" className={activeFilter === l.id ? 'on' : ''} aria-pressed={activeFilter === l.id} onClick={() => setFilter(l.id)}>
                      <i style={{ background: l.color }} aria-hidden="true" />
                      {l.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div ref={ghSentinelRef} aria-hidden="true" />
            <div className={'gh' + (ghStuck ? ' stuck' : '')}>
              <span className="gh-count">{vis.length} thói quen</span>
              <span className="wk">
                {WN.map((w, i) => (
                  <span key={w} className={i === weekdayOf(td) ? 'on' : undefined}>
                    {w}
                  </span>
                ))}
              </span>
              <span style={{ textAlign: 'right' }}>Chuỗi</span>
            </div>

            <div className="list" ref={listRef} onKeyDown={onListKey}>
              {groups.map((g) => (
                <div key={g.key} role="group" aria-label={`${g.title}, ${g.items.filter((h) => h.log[td]).length}/${g.items.length} xong`}>
                  <div className="grp-h">
                    <Icon name={g.icon} />
                    {g.title}
                  </div>
                  {g.items.map((h) => (
                    <HabitRow key={h.id} habit={h} label={labelOf(h.labelId)} goalTitle={goalOfHabit(h, goals)?.title} today={td} selected={sel?.id === h.id} onSelect={selectHabit} onToggle={tick} />
                  ))}
                </div>
              ))}
            </div>

            <div className="legend" role="group" aria-label="Chú giải ô màu" style={colorVar(sel ? labelOf(sel.labelId).color : '#7CE3B0')}>
              <span>
                <i className="lc d" aria-hidden="true" />
                Đã làm
              </span>
              <span>
                <i className="lc r" aria-hidden="true" />
                Nghỉ hợp lệ
              </span>
              <span>
                <i className="lc m" aria-hidden="true" />
                Chưa làm
              </span>
              <span>
                <i className="lc t" aria-hidden="true" />
                Hôm nay
              </span>
              <span>
                <i className="lc f" aria-hidden="true" />
                Chưa tới
              </span>
            </div>
          </section>

          {sel && (
            <HabitDetail
              key={sel.id}
              habit={sel}
              label={labelOf(sel.labelId)}
              goal={goalOfHabit(sel, goals)}
              today={td}
              confirmDelete={confirmDeleteId === sel.id}
              onEdit={onEditSel}
              onRequestDelete={onRequestDeleteSel}
              onCancelDelete={onCancelDeleteSel}
              onConfirmDelete={onConfirmDeleteSel}
              onToggleDay={onToggleDaySel}
              onReminder={onReminderSel}
              onOpenGoal={onOpenGoal}
            />
          )}
        </div>
      )}

      {modal && (
        <HabitFormModal
          key={modal.habit?.id ?? 'new'}
          habit={modal.habit}
          labels={labels}
          goals={goals}
          defaultLabelId={activeFilter === 'all' ? 'canhan' : activeFilter}
          onSubmit={submitForm}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
