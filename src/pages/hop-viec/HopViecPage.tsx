import { useSapLai } from '../../ui/sapLai';
import { useCoGoc } from '../../lib/coGoc';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as PhimKhoi, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { PlanSheet } from '../../components/PlanSheet';
import { TaskForm } from '../../components/task-form/TaskForm';
import { TaskMenuSheet } from '../../components/TaskMenuSheet';
import { flyToToday } from '../../lib/feedback';
import { isActiveRepeat, noOutReason } from '../../lib/viecLap';
import { focusUrl } from '../../lib/focus';
import { addDays, fmtClock, fmtDuration } from '../../lib/time';
import { moveByKey, TOUCH_HOLD_MEP_MS, useDragMove } from '../../lib/useDragMove';
import { hoaRoi } from '../../ui/hieuUng';
import { doneTask, laterTask } from '../../store/hopViec';
import { useAssistant } from '../../store/assistant';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { HI } from './icons';
import { Archive } from './Archive';
import { Board } from './Board';
import { BulkBar } from './BulkBar';
import { Capture, type CaptureApi } from './Capture';
import { Head } from './Head';
import { ManageLabels } from './ManageLabels';
import { Pending } from './Pending';
import { choDat, hetCho, GIO_PX, Side, useLichNho, type ChoDat, type MucKeo } from './Side';
import { viTriThe } from './viTriThe';
import { useHop } from './useHop';
import { MeoNho } from '../../ui/MeoNho';
import { useHuong, useTruot } from '../../ui/truot';
import './hop-viec.css';


/** Trang Hộp việc cho cả máy tính và điện thoại: Đang chờ, Để sau, Đã xong (?xem=), Danh sách, Bảng. */
export function HopViecPage() {
  const h = useHop();
  const { xem, view, mobile, navigate } = h;
  const cap = useRef<CaptureApi>(null);
  const patchTask = useStore((s) => s.patchTask);
  const removeTask = useStore((s) => s.removeTask);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [planId, setPlanId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [manage, setManage] = useState(false);

  const byId = (id: string | null) => (id ? h.data.tasks.find((t) => t.id === id) ?? null : null);
  const order = useMemo(() => h.groups.flatMap((g) => g.tasks), [h.groups]);
  // kéo một việc thả vào lịch nhỏ bên phải (chỉ máy tính)
  const { lich, setNgay } = useLichNho(h);
  const cuonRef = useRef<HTMLDivElement>(null);
  const [tren, setTren] = useState<ChoDat | null>(null);
  /** đang đưa một khối của lịch nhỏ ra danh sách: thả là bỏ giờ */
  const [boGio, setBoGio] = useState(false);
  const [vua, setVua] = useState<string | null>(null);
  const daKeo = useRef(false);
  const trongLich = useRef(false);
  const seriesIds = useMemo(() => new Set((h.data.taskSeries ?? []).map((x) => x.id)), [h.data.taskSeries]);
  const tenNgay = lich.ngay === 'nay' ? 'Hôm nay' : 'Ngày mai';
  const duoi = (x: number, y: number, m: MucKeo): { cho: ChoDat | null; ra: boolean } => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    // đưa việc lên chữ "Hôm nay" hay "Ngày mai" thì lịch nhỏ đổi sang ngày đó
    const ngay = el?.closest<HTMLElement>('[data-ngay]')?.dataset.ngay;
    if (m.kieu !== 'dai' && ngay && ngay !== lich.ngay) setNgay(ngay === 'mai' ? 'mai' : 'nay');
    const truc = (m.kieu === 'dai' ? cuonRef.current?.querySelector<HTMLElement>('[data-truc]') : el?.closest<HTMLElement>('[data-truc]')) ?? null;
    trongLich.current = Boolean(truc);
    if (!truc) return { cho: null, ra: m.kieu === 'doi' && Boolean(el?.closest('.hv-main')) };
    return { cho: choDat(lich, m, ((y - truc.getBoundingClientRect().top) / GIO_PX) * 60 - (m.kieu === 'dai' ? m.nam : 0)), ra: false };
  };
  const dat = (t: Task, cho: ChoDat, msg: string) =>
    patchTask(t.id, { status: 'scheduled', date: lich.date, ...cho }, msg + (t.status === 'scheduled' && isActiveRepeat(t, seriesIds) ? ', chỉ buổi này' : ''));
  const thoiKeo = () => {
    setTren(null);
    setBoGio(false);
    trongLich.current = false;
  };
  const keo = useDragMove<MucKeo>({
    giu: (m) => (m.kieu === 'dai' ? TOUCH_HOLD_MEP_MS : undefined),
    maxScroll: 4,
    scrollEl: () => (trongLich.current ? cuonRef.current : null),
    onStart: () => { daKeo.current = true; setVua(null); },
    onMove: (m, p) => {
      const d = duoi(p.x, p.y, m);
      setTren(d.cho);
      setBoGio(d.ra);
    },
    onDrop: (m, p) => {
      const { cho, ra } = duoi(p.x, p.y, m);
      const { t } = m;
      thoiKeo();
      // cú bấm ngay sau khi thả không được mở form; lần bấm sau thì có
      if (m.kieu !== 'xep') window.setTimeout(() => { daKeo.current = false; }, 0);
      if (ra) {
        const why = noOutReason(t, seriesIds);
        if (why) useStore.getState().say(why);
        else patchTask(t.id, { status: 'inbox', date: undefined, start: undefined }, `Đã bỏ giờ “${t.title}”, việc về lại Hộp việc`);
        return;
      }
      if (!cho) {
        // thả vào lịch mà hết chỗ thì nói lý do; thả lại danh sách là đổi ý, không cần báo
        const het = hetCho(lich, m);
        if (het && !document.elementFromPoint(p.x, p.y)?.closest('.hv-main')) useStore.getState().say(het);
        return;
      }
      if (t.status === 'scheduled' && t.date === lich.date && t.start === cho.start && t.duration === cho.duration) return;
      if (m.kieu === 'dai') return dat(t, cho, `Đã đổi “${t.title}” thành ${fmtDuration(cho.duration)}`);
      if (m.kieu === 'xep') hoaRoi(p.x, p.y, 8);
      setVua(t.id);
      dat(t, cho, `${m.kieu === 'xep' ? 'Đã xếp vào' : 'Đã dời sang'} ${tenNgay} ${fmtClock(cho.start)}`);
    },
    onCancel: () => { thoiKeo(); daKeo.current = false; },
  });
  // lời trên thẻ đang kéo khi chỗ này không thả được
  const nhac = keo.drag && tren === null ? hetCho(lich, keo.drag.item) ?? (keo.drag.item.kieu !== 'doi' ? null : keo.drag.item.t.date === lich.date ? 'Thả ở đây thì giữ giờ cũ' : 'Kéo xuống lịch để chọn giờ') : null;
  const batKeo = (e: PointerEvent, m: MucKeo) => {
    daKeo.current = false;
    keo.begin(e, m);
  };
  // bàn phím trên lịch nhỏ, cùng phím với trang Lịch: lên xuống dời 15 phút, Shift đổi độ dài, trái phải đổi ngày
  const phimKhoi = (e: PhimKhoi, id: string) => {
    const t = byId(id);
    const day = lich.ngay === 'nay' ? 0 : 1;
    const r = t?.start !== undefined && moveByKey(e, { minute: t.start, duration: t.duration, day }, { days: 2 });
    if (!t || !r) return;
    e.preventDefault();
    e.stopPropagation();
    if (r.day !== day) setNgay(r.day ? 'mai' : 'nay');
    patchTask(id, { date: addDays(h.today, r.day), start: r.minute, duration: r.duration }, `“${t.title}” ${r.day ? 'Ngày mai' : 'Hôm nay'} ${fmtClock(r.minute)}, ${fmtDuration(r.duration)}`);
  };
  const focusTask = (t: Task) => navigate(focusUrl({ title: t.title, taskId: t.id }));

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
      if (e.key === 'Escape' && h.hasFilter && xem === 'cho' && !document.querySelector('[aria-modal="true"]') && !(e.target as HTMLElement | null)?.closest?.('input,textarea')) {
        h.clearFilter();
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

  useCoGoc('hv-dang-chon', h.isSelecting);
  useCoGoc('hv-dang-keo', Boolean(keo.drag) && tren === null);
  const selectingM = mobile && xem === 'cho' && view === 'list' && h.isSelecting;
  const allSel = order.length > 0 && order.every((t) => h.sel.has(t.id));
  const menuTask = byId(menuId);
  const planTask = byId(planId);
  const chinh = useRef<HTMLDivElement>(null);
  const trangRef = useRef<HTMLDivElement>(null);
  useSapLai(trangRef);
  useTruot(chinh, `${xem}:${xem === 'cho' ? view : ''}`, useHuong(['cho', 'de-sau', 'da-xong'].indexOf(xem)));

  return (
    <div className={'hv' + (h.isSelecting ? ' selecting' : '') + (xem !== 'cho' ? ' arch' : '') + ` v-${xem === 'cho' ? view : 'list'}`}>
      <div ref={trangRef} className="hv-main">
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
        {!selectingM && <Capture ref={cap} h={h} />}
        <div ref={chinh} className="hv-doi">
        {xem === 'cho' && view === 'list' && (
          <Pending h={h} cap={cap} cur={cur} onPlan={(t) => setPlanId(t.id)} onFocus={focusTask} onMenu={(t) => setMenuId(t.id)} onSua={(t) => setEditId(t.id)} onXoa={(t) => removeTask(t.id)} onLongPress={(t) => h.toggleSel(t.id)} onKeo={(e, t) => batKeo(e, { t, kieu: 'xep', nam: 0 })} vuaKeo={() => { const v = daKeo.current; daKeo.current = false; return v; }} nhac={keo.drag?.item.t.id ?? null} />
        )}
        {xem === 'cho' && view === 'board' && <Board h={h} onMenu={(t) => setMenuId(t.id)} />}
        {xem !== 'cho' && <Archive h={h} onPlan={(t) => setPlanId(t.id)} />}
        </div>
      </div>
      {!mobile && view === 'list' && <Side h={h} lich={lich} onNgay={setNgay} keo={keo.drag?.item ?? null} tren={tren} vua={vua} onKeo={batKeo} onPhim={phimKhoi} onMo={(id) => { if (!daKeo.current) setEditId(id); }} cuonRef={cuonRef} />}
      {keo.drag && tren === null && createPortal(<div className="hv-ghost" style={viTriThe(keo.drag.point)}>{keo.drag.item.t.title}{(boGio || nhac) && <small>{boGio ? 'Thả để bỏ giờ' : nhac}</small>}</div>, document.body)}
      {mobile && xem === 'cho' && view === 'list' && !h.isSelecting && h.pending.length > 0 && (
        <MeoNho id="hop-viec-vuot" noi>
          Vuốt một việc sang phải là xong, sang trái để xếp giờ.
        </MeoNho>
      )}
      {xem === 'cho' && view === 'list' && h.isSelecting && <BulkBar h={h} />}

      <TaskMenuSheet task={menuTask} onClose={() => setMenuId(null)} onPlan={(t) => setPlanId(t.id)} onFocus={focusTask} onDetail={(t) => setEditId(t.id)} />
      <PlanSheet task={planTask} onClose={() => setPlanId(null)} />
      {editId && <TaskForm key={editId} taskId={editId} onClose={() => setEditId(null)} />}
      <ManageLabels open={manage} onClose={() => setManage(false)} />
    </div>
  );
}
