import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { askAgent } from '../../lib/agentActions';
import { autoPlan } from '../../lib/autoplan';
import { currentGoogleBusy } from '../../lib/googleCalendar';
import { applyFilter, doneGroups, groupInbox, hasFilter, NO_FILTER, pendingTasks, todayLoad, type HopFilter } from '../../lib/hopViec';
import { QUICK_PLAN_LABEL } from '../../lib/labels';
import { useClock } from '../../lib/useClock';
import { MOBILE_Q, useMedia } from '../../lib/useMedia';
import { nowMinutes, today as todayNow } from '../../lib/time';
import { useStore } from '../../store/store';

export type Xem = 'cho' | 'de-sau' | 'da-xong';
export type View = 'list' | 'board' | 'don';

const KEY_DESK = 'nhip-hop-xem';
const KEY_MOB = 'nhip-hop-xem-mobile';
const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* bỏ qua */
  }
};

/** Trạng thái và thao tác chung của trang Hộp việc (máy tính và điện thoại dùng cùng một bộ). */
export function useHop() {
  const { today, now } = useClock();
  const data = useStore((s) => s.data);
  const mobile = useMedia(MOBILE_Q);
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const xem: Xem = sp.get('xem') === 'de-sau' ? 'de-sau' : sp.get('xem') === 'da-xong' ? 'da-xong' : 'cho';
  const setXem = useCallback(
    (k: Xem) =>
      setSp(
        (prev) => {
          const n = new URLSearchParams(prev);
          if (k === 'cho') n.delete('xem');
          else n.set('xem', k);
          n.delete('id');
          return n;
        },
        { replace: true },
      ),
    [setSp],
  );

  const [deskView, setDeskView] = useState<'list' | 'board'>(() => (read(KEY_DESK) === 'board' ? 'board' : 'list'));
  const [mobView, setMobView] = useState<'list' | 'don'>(() => (read(KEY_MOB) === 'don' ? 'don' : 'list'));
  const [donOn, setDonOn] = useState(false);
  // điện thoại nhớ chế độ Từng việc: mở lại trang là vào thẳng
  useEffect(() => {
    if (mobile && mobView === 'don' && xem === 'cho') setDonOn(true);
  }, [mobile, mobView, xem]);
  const view: View = donOn && xem === 'cho' ? 'don' : !mobile && deskView === 'board' ? 'board' : 'list';
  const setView = (v: View) => {
    if (v === 'don') {
      setDonOn(true);
      if (mobile) {
        setMobView('don');
        write(KEY_MOB, 'don');
      }
      return;
    }
    setDonOn(false);
    if (mobile) {
      setMobView('list');
      write(KEY_MOB, 'list');
    } else {
      setDeskView(v);
      write(KEY_DESK, v);
    }
  };

  const [filter, setFilter] = useState<HopFilter>(NO_FILTER);
  const patchFilter = (p: Partial<HopFilter>) => setFilter((f) => ({ ...f, ...p }));
  const clearFilter = () => setFilter(NO_FILTER);
  // nhãn đang lọc bị xóa thì bỏ lọc
  useEffect(() => {
    if (filter.label && !data.labels.some((l) => l.id === filter.label)) setFilter((f) => ({ ...f, label: null }));
  }, [data.labels, filter.label]);

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const isSelecting = selecting || sel.size > 0;
  const toggleSel = (id: string) => {
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setSelecting(true);
  };
  const clearSel = () => {
    setSel(new Set());
    setSelecting(false);
  };
  // việc đang chọn không còn trong Đang chờ (đồng bộ, đã làm) thì bỏ khỏi lựa chọn
  const pending = useMemo(() => pendingTasks(data.tasks), [data.tasks]);
  useEffect(() => {
    setSel((s) => {
      if (!s.size) return s;
      const ids = new Set(pending.map((t) => t.id));
      const n = new Set([...s].filter((id) => ids.has(id)));
      return n.size === s.size ? s : n;
    });
  }, [pending]);

  const filtered = useMemo(() => applyFilter(pending, filter, today, now), [pending, filter, today, now]);
  const groups = useMemo(() => groupInbox(filtered, today, now), [filtered, today, now]);
  const laterCount = useMemo(() => data.tasks.filter((t) => t.status === 'later').length, [data.tasks]);
  const doneCount = useMemo(() => data.tasks.filter((t) => t.status === 'done').length, [data.tasks]);
  // "Xem cũ hơn" ở Đã xong: số lần đã mở thêm 30 ngày; Head cần để ghi "N ngày gần nhất"
  const [doneExtra, setDoneExtra] = useState(0);
  const doneShown = useMemo(() => doneGroups(data.tasks, today, doneExtra).shown, [data.tasks, today, doneExtra]);
  const load = useMemo(() => todayLoad(data.tasks, today, now), [data.tasks, today, now]);

  const [q, setQ] = useState('');
  const [qOpen, setQOpen] = useState(false);
  // đổi chế độ xem thì bỏ tìm kiếm
  useEffect(() => {
    setQ('');
    setQOpen(false);
  }, [xem]);

  const quickPlan = () => {
    const fresh = useStore.getState().data.tasks;
    const inbox = fresh.filter((t) => t.status === 'inbox');
    if (!inbox.length) {
      useStore.getState().say('Hộp việc đã trống rồi.');
      return;
    }
    const plan = autoPlan(inbox, fresh, { today: todayNow(), now: nowMinutes(), busy: currentGoogleBusy() });
    useStore.getState().change(`Nhịp đã xếp: ${plan.today} hôm nay, ${plan.tomorrow} ngày mai, ${plan.later} để sau`, (d) => ({
      ...d,
      tasks: d.tasks.map((t) => (plan.patches.has(t.id) ? { ...t, ...plan.patches.get(t.id) } : t)),
    }));
  };
  const askPlan = () =>
    askAgent('Xếp các việc chưa xếp giờ vào giờ trống mấy ngày tới giúp mình', { fallback: { label: QUICK_PLAN_LABEL, run: quickPlan } });

  return {
    today, now, data, mobile, navigate, sp, setSp, xem, setXem, view, setView, donOn, setDonOn,
    filter, patchFilter, clearFilter, filtered, groups, pending, laterCount, doneCount, doneExtra, setDoneExtra, doneShown, load, hasFilter: hasFilter(filter),
    sel, isSelecting, selecting, setSelecting, toggleSel, clearSel, setSel,
    q, setQ, qOpen, setQOpen, askPlan,
  };
}
export type Hop = ReturnType<typeof useHop>;
