import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../../ui/Sheet';
import { PlanSheet } from '../../components/PlanSheet';
import { TaskForm } from '../../components/task-form/TaskForm';
import { TaskMenuSheet } from '../../components/TaskMenuSheet';
import { flyToToday } from '../../lib/feedback';
import { addDays, fmtDateShort } from '../../lib/time';
import { setDateFor, doneTask, laterTask } from '../../store/hopViec';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { HI } from './icons';
import { Archive } from './Archive';
import { Board } from './Board';
import { BulkBar } from './BulkBar';
import { Capture, type CaptureApi } from './Capture';
import { Don } from './Don';
import { Head } from './Head';
import { ManageLabels } from './ManageLabels';
import { Pending } from './Pending';
import { Side } from './Side';
import { useHop } from './useHop';
import './hop-viec.css';

type BulkSheet = 'label' | 'date' | null;

/** Trang Hộp việc cho cả máy tính và điện thoại: Đang chờ, Để sau, Đã xong (?xem=), Danh sách, Bảng, Dọn. */
export function HopViecPage() {
  const h = useHop();
  const { xem, view, mobile, navigate } = h;
  const cap = useRef<CaptureApi>(null);
  const patchTask = useStore((s) => s.patchTask);
  const patchTasks = useStore((s) => s.patchTasks);
  const removeTask = useStore((s) => s.removeTask);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [bulk, setBulk] = useState<BulkSheet>(null);
  const [manage, setManage] = useState(false);

  const byId = (id: string | null) => (id ? h.data.tasks.find((t) => t.id === id) ?? null : null);
  const order = useMemo(() => h.groups.flatMap((g) => g.tasks), [h.groups]);
  const focusTask = (t: Task) => navigate(`/tap-trung?task=${encodeURIComponent(t.id)}`);

  // "Thêm việc" ở thanh bên, thanh dưới (điện thoại) và phím N đưa con trỏ vào ô ghi nhanh
  useEffect(() => {
    const on = () => {
      h.setXem('cho');
      setTimeout(() => cap.current?.focus(), 0);
    };
    window.addEventListener('nhip:cap-focus', on);
    return () => window.removeEventListener('nhip:cap-focus', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ?sel=<id> (từ Ctrl K): chọn đúng việc
  const selParam = h.sp.get('sel');
  useEffect(() => {
    if (selParam && h.pending.some((t) => t.id === selParam)) {
      h.clearFilter();
      setCur(selParam);
      setTimeout(() => document.querySelector(`.hv [data-id="${selParam}"]`)?.scrollIntoView({ block: 'center' }), 0);
    }
  }, [selParam]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (cur && !order.some((t) => t.id === cur)) setCur(null);
  }, [order, cur]);

  // phím tắt của trang (giữ phím cũ: J K T E S X L Z, thêm Space xong, Delete xóa, Enter mở menu, Esc bỏ chọn)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && h.isSelecting && !document.querySelector('[aria-modal="true"]')) {
        h.clearSel();
        return;
      }
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.isComposing || !el || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"]') || useAssistant.getState().panelOpen) return;
      if (xem !== 'cho') return;
      const k = e.key.toLowerCase();
      if (k === 'n') {
        e.preventDefault();
        cap.current?.focus();
        return;
      }
      if (k === 'z') {
        useStore.getState().undo();
        return;
      }
      if (view !== 'list') return;
      const i = order.findIndex((t) => t.id === cur);
      const t = byId(cur);
      if (k === 'j' || k === 'arrowdown') {
        e.preventDefault();
        setCur(order[Math.min(order.length - 1, i + 1)]?.id ?? null);
      } else if (k === 'k' || k === 'arrowup') {
        e.preventDefault();
        setCur(order[Math.max(0, i - 1)]?.id ?? null);
      } else if (t) {
        const next = order[i + 1]?.id ?? order[i - 1]?.id ?? null;
        if (k === 't') {
          setCur(next);
          flyToToday(document.querySelector(`.hv [data-id="${t.id}"]`));
          patchTask(t.id, { status: 'scheduled', date: h.today, start: undefined }, `Đã đưa “${t.title}” vào Hôm nay`);
        } else if (k === 'e') {
          e.preventDefault();
          setEditId(t.id);
        } else if (k === 's') {
          setCur(next);
          laterTask(t);
        } else if (k === 'x' || k === 'delete') {
          setCur(next);
          removeTask(t.id);
        } else if (k === 'l') {
          setPlanId(t.id);
        } else if (k === ' ') {
          e.preventDefault();
          setCur(next);
          doneTask(t);
        } else if (k === 'enter') {
          e.preventDefault();
          setMenuId(t.id);
        }
      }
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  });

  const selectingM = mobile && xem === 'cho' && view === 'list' && h.isSelecting;
  const allSel = order.length > 0 && order.every((t) => h.sel.has(t.id));
  const menuTask = byId(menuId);
  const planTask = byId(planId);
  const ids = [...h.sel];
  const done = (fn: () => void) => () => {
    fn();
    h.clearSel();
    setBulk(null);
  };

  return (
    <div className={'hv' + (h.isSelecting ? ' selecting' : '') + (xem !== 'cho' ? ' arch' : '') + ` v-${xem === 'cho' ? view : 'list'}`}>
      <div className="hv-main">
        {selectingM ? (
          <div className="hv-selbar">
            <button type="button" className="hv-selbar-x" aria-label="Bỏ chọn" onClick={h.clearSel}>
              <HI name="x" size={22} />
            </button>
            <b aria-live="polite">Đã chọn {h.sel.size}</b>
            <button type="button" className="hv-selbar-all" onClick={() => h.setSel(allSel ? new Set() : new Set(order.map((t) => t.id)))}>
              {allSel ? 'Bỏ chọn hết' : `Chọn hết ${order.length}`}
            </button>
          </div>
        ) : (
          <Head h={h} onManage={() => setManage(true)} />
        )}
        {!selectingM && xem === 'cho' && view !== 'don' && <Capture ref={cap} h={h} />}
        {!selectingM && xem === 'cho' && view === 'list' && mobile && h.pending.length > 0 && (
          <button type="button" className="hv-fbtn" onClick={() => setBulk('label')}>
            <HI name="tag" size={18} />
            {h.filter.label ? h.data.labels.find((l) => l.id === h.filter.label)?.name ?? 'Nhãn' : 'Nhãn'}
          </button>
        )}
        {xem === 'cho' && view === 'list' && (
          <Pending h={h} cap={cap} cur={cur} onPlan={(t) => setPlanId(t.id)} onFocus={focusTask} onMenu={(t) => setMenuId(t.id)} onLongPress={(t) => h.toggleSel(t.id)} />
        )}
        {xem === 'cho' && view === 'board' && <Board h={h} onMenu={(t) => setMenuId(t.id)} />}
        {xem === 'cho' && view === 'don' && <Don h={h} onFocusTask={focusTask} />}
        {xem !== 'cho' && <Archive h={h} onPlan={(t) => setPlanId(t.id)} />}
      </div>
      {(xem !== 'cho' || view !== 'don') && <Side h={h} onDon={() => h.setView('don')} onManage={() => setManage(true)} />}
      {xem === 'cho' && view === 'list' && h.isSelecting && <BulkBar h={h} onLabel={() => setBulk('label')} onDate={() => setBulk('date')} />}

      <TaskMenuSheet task={menuTask} onClose={() => setMenuId(null)} onPlan={(t) => setPlanId(t.id)} onFocus={focusTask} onDetail={(t) => setEditId(t.id)} />
      <PlanSheet task={planTask} onClose={() => setPlanId(null)} />
      {editId && <TaskForm key={editId} taskId={editId} onClose={() => setEditId(null)} />}
      <ManageLabels open={manage} onClose={() => setManage(false)} />
      <Sheet open={bulk === 'label'} onClose={() => setBulk(null)} title={h.sel.size ? `Đổi nhãn cho ${h.sel.size} việc` : 'Lọc theo nhãn'}>
        <div className="ts">
          <div className="ts-acts one">
            {h.data.labels.map((l) => (
              <button key={l.id} type="button" onClick={h.sel.size ? done(() => patchTasks(ids, { labelId: l.id }, `Đã đổi nhãn ${ids.length} việc`)) : () => { h.patchFilter({ label: h.filter.label === l.id ? null : l.id }); setBulk(null); }}>
                <i className="ts-dot" style={{ background: l.color }} />
                <span>{l.name}</span>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
      <Sheet open={bulk === 'date'} onClose={() => setBulk(null)} title={`Đặt ngày làm cho ${h.sel.size} việc`}>
        <div className="ts">
          {!mobile && <p className="ts-q">Việc vẫn nằm trong Hộp việc, kèm ngày định làm. Chọn giờ cụ thể sau.</p>}
          <div className="ts-acts one">
            {([[0, 'Hôm nay'], [1, 'Mai'], [3, '+3 ngày'], [7, 'Tuần sau']] as const).map(([n, name]) => (
              <button key={n} type="button" onClick={done(() => setDateFor(ids, addDays(h.today, n), h.today))}>
                <span>{name}</span>
                <small>{fmtDateShort(addDays(h.today, n), h.today)}</small>
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </div>
  );
}
