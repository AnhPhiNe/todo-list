import { useSapLai } from '../ui/sapLai';
import { VatForm } from '../components/task-form/moi';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BangChon, BangNho } from '../ui/BangNho';
import { Icon } from '../components/Icon';
import { periodOf, weekProgress, type Period } from '../lib/habits';
import { goalOfHabit } from '../lib/habits';
import { soMoc } from '../lib/uuTien';
import { useClock } from '../lib/useClock';
import { addHabit, addReminderBlock, removeHabit, toggleHabitDay, updateHabit, type HabitForm } from '../store/habits';
import { useStore } from '../store/store';
import type { Habit, Label } from '../store/types';
import { HabitDetail } from './habits/HabitDetail';
import { HabitFormModal } from './habits/HabitForm';
import { HabitRow } from './habits/HabitRow';
import './thoi-quen.css';

type ModalState = { habit: Habit | null; name?: string } | null;

const PERIODS: Array<{ key: Period; title: string }> = [
  { key: 'sang', title: 'Buổi sáng' },
  { key: 'chieu', title: 'Chiều tối' },
  { key: 'khong', title: 'Lúc nào cũng được' },
];

const TRY = ['Uống đủ nước', 'Đọc sách 20 phút', 'Đi bộ 30 phút'];

const isTyping = (el: HTMLElement | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

/** Trang Thói quen (mockup v2): danh sách theo buổi + chi tiết; điện thoại: chạm một thói quen thì chi tiết phủ kín màn. */
export function HabitsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const habits = useStore((s) => s.data.habits);
  const labels = useStore((s) => s.data.labels);
  const goals = useStore((s) => s.data.goals);
  const { today: td } = useClock();

  const [filter, setFilter] = useState<string>('all');
  const [fltOpen, setFltOpen] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [mOpen, setMOpen] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const labelOf = useCallback((id: string): Label => labels.find((l) => l.id === id) ?? labels.find((l) => l.id === 'canhan') ?? labels[0], [labels]);

  // nhãn đang có thói quen; bộ lọc tự về "Tất cả" khi nhãn không còn thói quen nào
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
  const groups = useMemo(() => PERIODS.map((p) => ({ ...p, items: vis.filter((h) => periodOf(h.at) === p.key).sort((a, b) => soMoc(a.at ?? '', b.at ?? '')) })).filter((g) => g.items.length), [vis]);
  /** thứ tự hiện trên màn hình (theo nhóm buổi), dùng cho mũi tên và chọn mặc định */
  const ordered = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const sel = ordered.find((h) => h.id === selId) ?? ordered[0] ?? null;

  const doneToday = habits.filter((h) => h.log[td]).length;
  const prog = useMemo(() => weekProgress(habits, td), [habits, td]);

  /* ---------- thao tác ---------- */
  const selectHabit = useCallback((id: string) => {
    setSelId(id);
    setMOpen(true);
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

  const openModal = useCallback((habit: Habit | null, name?: string) => {
    setConfirmDeleteId(null);
    setModal({ habit, name });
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

  const deleteHabit = useCallback((id: string) => {
    const list = latest.current.ordered;
    const idx = list.findIndex((x) => x.id === id);
    const after = list[idx + 1] ?? list[idx - 1];
    (document.activeElement as HTMLElement | null)?.blur?.();
    setConfirmDeleteId(null);
    setMOpen(false);
    removeHabit(id);
    if (after) setSelId(after.id);
  }, []);
  const onConfirmDeleteSel = useCallback(() => {
    const s = latest.current.sel;
    if (s) deleteHabit(s.id);
  }, [deleteHabit]);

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
  const onOpenGoal = useCallback((goalId: string) => navigate(`/muc-tieu?g=${encodeURIComponent(goalId)}`), [navigate]);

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

  // phím N mở form ở keyup để ký tự "n" không lọt vào ô Tên vừa tự focus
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
      pendingNew = false;
      if (e.key.toLowerCase() === 'n' && !modal && !document.querySelector('[aria-modal="true"]')) openModal(null);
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

  /** Mũi tên lên xuống chọn thói quen kế bên; Delete mở xác nhận xóa trong chi tiết. */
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
      setConfirmDeleteId(null);
      listRef.current?.querySelector<HTMLElement>(`[data-nm="${next.id}"]`)?.focus();
    } else if (e.key === 'Delete') {
      e.preventDefault();
      setSelId(id);
      setConfirmDeleteId(id);
    }
  };

  const sub = habits.length === 0 ? 'Gieo việc nhỏ, tích mỗi ngày' : `${doneToday === habits.length ? 'Xong hết hôm nay' : `Hôm nay ${doneToday}/${habits.length}`} · tuần này ${prog.got}/${prog.total} lần`;

  const trangRef = useRef<HTMLDivElement>(null);
  useSapLai(trangRef);
  return (
    <div ref={trangRef} className="s3 s3page pg-habits">
      <div className="s3in">
        <div className="hd head">
          <div>
            <h1>Thói quen</h1>
            <p>{sub}</p>
          </div>
          <button type="button" className="btn" data-tour="habit-add" title="Thêm thói quen (N)" aria-label="Thói quen mới" onClick={() => openModal(null)}>
            <Icon name="plus" />
            <span className="lg">Thói quen mới</span>
            <span className="sm">Mới</span>
          </button>
        </div>

        {habits.length === 0 ? (
          <div className="panel">
            <div className="empty">
              <VatForm qua={0.6} yen />
              <h2>Chưa có thói quen nào</h2>
              <p>Gieo một thói quen nhỏ rồi tích mỗi ngày để lên chuỗi.</p>
              <button type="button" className="btn" data-tour="habit-add-d" onClick={() => openModal(null)}>
                <Icon name="plus" />
                Thêm thói quen đầu tiên
              </button>
              <div className="tryRow">
                <span>Hoặc thử</span>
                {TRY.map((t) => (
                  <button key={t} type="button" className="tbtn" onClick={() => openModal(null, t)}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="cols">
            <i className="bgp" />
            <section className="lst" aria-label="Danh sách thói quen">
              {usedLabels.length > 1 && (
                  <div className="filt">
                    <BangNho
                      open={fltOpen}
                      onOpen={setFltOpen}
                      title="Lọc theo nhãn"
                      rong={280}
                      canh="trai"
                      nut={
                        <button type="button" className="tbtn">
                          {activeFilter === 'all' ? 'Tất cả nhãn' : labelOf(activeFilter).name}
                          <Icon name={fltOpen ? 'chevU' : 'chevD'} />
                        </button>
                      }
                    >
                      <BangChon
                        items={[{ id: 'all', name: 'Tất cả nhãn' }, ...usedLabels.map((l) => ({ id: l.id, name: l.name, color: l.color }))]}
                        value={activeFilter}
                        onPick={(id) => {
                          setFilter(id);
                          setFltOpen(false);
                        }}
                      />
                    </BangNho>
                  </div>
              )}
              <div ref={listRef} onKeyDown={onListKey}>
                {groups.map((g) => (
                  <div key={g.key} role="group" aria-label={`${g.title}, ${g.items.filter((h) => h.log[td]).length}/${g.items.length} xong`}>
                    <div className="grpH">
                      <span className="eyebrow">{g.title}</span>
                      <span>
                        {g.items.filter((h) => h.log[td]).length}/{g.items.length}
                      </span>
                    </div>
                    <ul>
                      {g.items.map((h) => (
                        <HabitRow key={h.id} habit={h} label={labelOf(h.labelId)} today={td} selected={sel?.id === h.id} onSelect={selectHabit} onToggle={tick} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="addRow">
                <button type="button" className="foldRow" data-tour="habit-add-d" onClick={() => openModal(null)}>
                  <Icon name="plus" />
                  Thêm thói quen
                </button>
              </div>
            </section>

            {sel && (
              <HabitDetail
                key={sel.id}
                habit={sel}
                label={labelOf(sel.labelId)}
                goal={goalOfHabit(sel, goals)}
                today={td}
                open={mOpen}
                confirmDelete={confirmDeleteId === sel.id}
                onBack={() => setMOpen(false)}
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
      </div>

      {modal && (
        <HabitFormModal
          key={modal.habit?.id ?? 'new'}
          habit={modal.habit}
          labels={labels}
          goals={goals}
          defaultLabelId={activeFilter === 'all' ? 'canhan' : activeFilter}
          initialName={modal.name}
          onSubmit={submitForm}
          onDelete={modal.habit ? () => { const id = modal.habit!.id; closeModal(); deleteHabit(id); } : undefined}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
