import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { BangNho } from '../../ui/BangNho';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import {
  EXTRA_MIN,
  PRESETS,
  canExtend,
  dayStats,
  extendRun,
  focusChoices,
  fmtTimer,
  fractionLeft,
  graceSeconds,
  isInGrace,
  isOvertime,
  isPaused,
  isPreset,
  isTryRun,
  labelOfTitle,
  leftSeconds,
  nextOnCalendar,
  overtimeSeconds,
  parseFocusParams,
  pauseRun,
  resumeRun,
  startRun,
  suggestBreak,
  taskOfFocus,
  tabTitleForRun,
  workedMinutes,
  FLOW_PING_SEC,
  type FocusRun,
} from '../../lib/focus';
import { HANG, conBaoNhieu, hangBat, hangCua } from '../../lib/hang';
import { isRealEnter } from '../../lib/keys';
import { addDays, fmtClock, fmtDuration, startOfWeek } from '../../lib/time';
import { AM_LIST, playAm, releaseAm, resumeAm, setAmAudible, setAmFade, setAmVolume, stopAm, useAmNen, type AmKey } from '../../lib/amNen';
import { canhGhiDe, isCanh } from '../../lib/canh';
import { gioCanh, hoaDau, vatCua } from '../../lib/ho';
import { useCanh } from '../../lib/useCanh';
import { useClock } from '../../lib/useClock';
import { HuyHieu, Sao } from '../../components/hang/HuyHieu';
import { hoBus, useHoFeed } from '../../components/ho/feed';
import { captureTask, chotKet, completeWorkToBreak, docKet, enterOvertime, ketRaw, loadPrefs, loadRun, RUN_EVENT, RUN_KEY, saveRun, savePrefs, stopRun } from '../../store/focus';
import { workspaceKey } from '../../store/workspace';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { chime, stopAllAudio } from './audio';
import { CustomRow } from './CustomRow';
import { HopKet, type BuocKe } from './HopKet';
import './focus.css';

/* ảnh hạng và bộ vẽ chỉ tải khi mở tới */
const TrangHang = lazy(() => import('../../components/hang/TrangHang'));
const LenHang = lazy(() => import('../../components/hang/LenHang'));

const theoDoiKet = (fn: () => void) => {
  window.addEventListener(RUN_EVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(RUN_EVENT, fn);
    window.removeEventListener('storage', fn);
  };
};

export interface Pick {
  title: string;
  taskId?: string;
  labelId: string;
}

/** Nhịp chạy theo mốc thời gian: đợi đúng lúc số giây tiếp theo đổi (hỗ trợ cả đếm ngược và đếm dư flow). */
const delayToNextSecond = (target: number, up = false) => {
  const diff = up ? Date.now() - target : target - Date.now();
  const rem = ((diff % 1000) + 1000) % 1000;
  const ms = up ? 1000 - rem : rem;
  return (ms > 0 ? ms : 1000) + 20;
};

const mmss = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const FREE_COLOR = '#b9b3c6';

const SwapIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
  </svg>
);
const SlidersIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4" />
  </svg>
);

const AM_ICON: Record<AmKey, string> = {
  song: 'M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0',
  mua: 'M7 15a4 4 0 0 1-.5-8A6 6 0 0 1 18 8a3.5 3.5 0 0 1-.5 7M8 18l-1 2M12 18l-1 2M16 18l-1 2',
  nau: 'M3 12h2l2-5 3 10 3-8 2 6 2-3h4',
  lua: 'M12 21c-3.5 0-6-2.3-6-5.6 0-3.4 3-5.2 3.5-8.4 2 1.5 2.5 3 2.5 4.5 1-1 1.5-2.3 1.5-3.5 2.3 1.8 4.5 4.3 4.5 7.4 0 3.3-2.5 5.6-6 5.6z',
  gio: 'M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7',
};
const AmIcon = ({ k }: { k: AmKey }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d={AM_ICON[k]} />
  </svg>
);
const NoteIcon = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 18V6l11-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="17.5" cy="16" r="2.5" />
  </svg>
);
/** cảnh mưa gợi ý Mưa nhẹ, cảnh đêm gợi ý Sóng hồ */
const amForScene = (): AmKey | null => {
  const c = typeof document === 'undefined' ? '' : document.documentElement.dataset.canh;
  return c === 'rain' ? 'mua' : c === 'night' ? 'song' : null;
};

/** Hàng có dấu ✓ bên phải: bật hoặc tắt một tùy chọn. */
function TickRow({ text, sub, on, onToggle }: { text: string; sub: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="fcv-trow" role="switch" aria-checked={on} onClick={onToggle}>
      <span className="tx">
        {text}
        <small>{sub}</small>
      </span>
      <Icon name="check" />
    </button>
  );
}

/**
 * Trang Tập trung (mockup 22/12): đồng hồ serif lớn trên trời, một chiếc thuyền căng buồm giữa hồ (tối là đèn sáng dần theo phiên).
 * Đang chạy thì khung điều hướng lặn đi; rê chuột vào mép trái hoặc chạm mặt hồ để hiện lại.
 * Dùng chung cho máy tính và điện thoại; bảng chọn việc là hộp giữa màn (máy tính) hoặc bảng trượt dưới (điện thoại).
 */
export function FocusView() {
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const patchTask = useStore((s) => s.patchTask);
  const { today: td, now: nowMin } = useClock();
  const [sp, setSp] = useSearchParams();

  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [now, setNow] = useState(() => Date.now());

  const prefs = useMemo(loadPrefs, []);
  const [work, setWork] = useState(prefs.work);
  const [brk, setBrk] = useState(prefs.brk);
  const [autoBreak, setAutoBreak] = useState(prefs.autoBreak);
  const [custom, setCustom] = useState(!isPreset(prefs.work, prefs.brk));
  const [customFocus, setCustomFocus] = useState(false);
  const [pick, setPick] = useState<Pick>({ title: '', labelId: '' });
  const [pickOpen, setPickOpen] = useState(false);
  const [chimeOn, setChimeOn] = useState(prefs.chime);
  const [zen, setZen] = useState(false);
  const [cap, setCap] = useState('');
  const [capOpen, setCapOpen] = useState(false);
  const [optsOpen, setOptsOpen] = useState(false);
  const [sessOpen, setSessOpen] = useState(false);
  const [amOpen, setAmOpen] = useState(false);
  const am = useAmNen();
  const primary = useRef<HTMLButtonElement>(null);
  const capInput = useRef<HTMLInputElement>(null);

  const labels = data.labels;
  const validLabel = (id: string | null | undefined) => (id && labels.some((l) => l.id === id) ? id : null);
  const colorOf = (id: string) => labels.find((l) => l.id === id)?.color ?? FREE_COLOR;

  /* ---------- tham số từ trang khác: ?task=&min=&p= ---------- */
  useEffect(() => {
    if (!sp.has('task') && !sp.has('id') && !sp.has('min') && !sp.has('p') && !sp.has('go')) return;
    const q = parseFocusParams(sp);
    const go = sp.get('go') === '1';
    if (loadRun()) {
      if (!go) say('Đang có một phiên chạy, chưa đổi việc.');
    } else {
      const viec = taskOfFocus(data.tasks, { title: q.title, taskId: q.taskId ?? undefined }, td);
      const title = viec?.title ?? q.title;
      const labelId = title || q.labelId ? (viec?.labelId ?? validLabel(q.labelId) ?? (title ? labelOfTitle(data.tasks, title) : null) ?? (title ? 'canhan' : '')) : pick.labelId;
      const chon: Pick = title || q.labelId ? { title, taskId: viec?.id, labelId } : pick;
      setPick(chon);
      if (q.work !== null) {
        setWork(q.work);
        setBrk(suggestBreak(q.work));
        setCustom(!isPreset(q.work, suggestBreak(q.work)));
      }
      // ?go=1 (ví dụ từ Ctrl K): bắt đầu phiên ngay khi chưa có phiên nào
      if (go) {
        const w = q.work ?? work;
        startWork(w, w, q.work !== null ? suggestBreak(q.work) : brk, chon);
      }
    }
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        ['task', 'id', 'min', 'p', 'go'].forEach((k) => n.delete(k));
        return n;
      },
      { replace: true },
    );
    // chỉ phản ứng khi đường dẫn đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  /* ---------- ghi nhận trạng thái ---------- */
  const commit = useCallback((next: FocusRun | null) => {
    saveRun(next);
    setRun(next);
    setNow(Date.now());
  }, []);

  /* nhịp chạy theo mốc thời gian */
  const ticking = !!run && !run.ended && !isPaused(run);
  const tickTarget = run ? (isInGrace(run) ? (run.graceEnd ?? run.end) : run.end) : 0;
  const tickUp = !!run && isOvertime(run);
  useEffect(() => {
    if (!ticking) return;
    let id: number;
    const loop = () => {
      setNow(Date.now());
      id = window.setTimeout(loop, delayToNextSecond(tickTarget, tickUp));
    };
    id = window.setTimeout(loop, delayToNextSecond(tickTarget, tickUp));
    const wake = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [ticking, tickTarget, tickUp]);

  /* Hết giờ do bộ theo dõi ở khung chung xử lý (ghi phiên, chuông); trang chỉ theo trạng thái đã lưu. */
  useEffect(() => {
    const sync = () => {
      const stored = loadRun();
      setRun((cur) => (JSON.stringify(cur) === JSON.stringify(stored) ? cur : stored));
      setNow(Date.now());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === workspaceKey(RUN_KEY) || e.key === null) sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(RUN_EVENT, sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(RUN_EVENT, sync);
    };
  }, []);

  /* khi xong hẳn hoặc dừng thì giữ lại việc và thời lượng của phiên vừa rồi cho lần sau */
  const settle = (r: FocusRun) => {
    setPick({ title: r.title, taskId: r.taskId, labelId: r.title ? r.labelId : '' });
    setWork(r.work);
    setBrk(r.brk);
    setCustom(!isPreset(r.work, r.brk));
  };

  /* ---------- hành động ---------- */
  const startWork = (minutes = work, w = work, b = brk, { title, taskId, labelId }: Pick = pick) => {
    setPickOpen(false);
    setCapOpen(false);
    setOptsOpen(false);
    chotKet();
    commit(startRun({ phase: 'work', minutes, title, taskId, labelId: validLabel(labelId) ?? 'canhan', work: w, brk: b }, Date.now()));
    say(`Bắt đầu ${fmtDuration(minutes)} tập trung${title ? ` cho “${title}”` : ''}.`);
  };
  const startBreak = () => {
    if (!run) return;
    const next = completeWorkToBreak(run, Date.now());
    if (next) {
      setRun(next);
      setNow(Date.now());
    }
  };
  const stayInFlow = () => {
    if (!run) return;
    const next = enterOvertime(run, Date.now());
    if (next) {
      setRun(next);
      setNow(Date.now());
      say('Đang flow — đồng hồ sẽ đếm thêm thời gian.');
    }
  };
  const again = () => {
    if (!run) return;
    startWork(run.work, run.work, run.brk, run);
  };
  const finishAll = () => {
    if (run) settle(run);
    commit(null);
  };
  const togglePause = () => {
    if (!run || isInGrace(run)) return;
    const t = Date.now();
    commit(isPaused(run) ? resumeRun(run, t) : pauseRun(run, t));
  };
  const plus = () => {
    if (!run) return;
    commit(extendRun(run));
    say(`Đã cộng thêm ${EXTRA_MIN} phút cho phiên này`);
  };
  const stop = () => {
    if (!run) return;
    settle(run);
    stopRun(run, Date.now());
    commit(null);
  };

  const setMode = (w: number, b: number, ab = autoBreak) => {
    setWork(w);
    setBrk(b);
    setAutoBreak(ab);
    savePrefs({ work: w, brk: b, autoBreak: ab });
  };
  const toggleAutoBreak = () => setMode(work, brk, !autoBreak);

  /* phím tắt Space để bắt đầu / tạm dừng / tiếp tục khi không đang gõ hoặc đứng trên nút */
  const spaceAction = useRef<() => void>(() => undefined);
  spaceAction.current = () => {
    if (!run) startWork();
    else if (!run.ended) togglePause();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName))) return;
      e.preventDefault();
      spaceAction.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- hiển thị ---------- */
  const active = run !== null;
  const ended = !!run?.ended;
  const inGrace = !!run && isInGrace(run);
  const overtime = !!run && isOvertime(run);
  const paused = !!run && isPaused(run);
  const isBrk = run?.phase === 'break';
  const workCompleted = !isBrk && (inGrace || overtime || ended);
  const left = run ? leftSeconds(run, now) : work * 60;
  const graceLeft = run && inGrace ? graceSeconds(run, now) : 0;
  const overSec = run && overtime ? overtimeSeconds(run, now) : 0;
  const frac = run ? (ended ? 0 : fractionLeft(run, now)) : 1;
  const shown: Pick = run ?? pick;
  const pct = !run ? 0 : ended || workCompleted ? 100 : Math.max(0, Math.min(100, (1 - frac) * 100));

  const stats = useMemo(() => dayStats(data.focus, td), [data.focus, td]);
  const choices = useMemo(() => focusChoices(data.tasks, td), [data.tasks, td]);
  // việc đang chọn/đang làm không tính là "tiếp theo"
  const next = useMemo(() => nextOnCalendar(data.tasks, td, nowMin, { title: shown.title, taskId: shown.taskId }), [data.tasks, td, nowMin, shown.title, shown.taskId]);
  const goal = data.settings.focusGoalMinutes;
  const goalPct = goal > 0 ? Math.min(100, Math.round((stats.total / goal) * 100)) : 0;

  const plannedMin = run ? Math.round(run.total / 60) : work;
  const doneTotalMin = run ? Math.max(1, run.overSec ? Math.round((run.total + run.overSec) / 60) : workedMinutes(run, now)) : plannedMin;

  /* chiếc thuyền (tối là đèn) giữa hồ */
  const canh = useCanh();
  const cho = gioCanh(canh, !canhGhiDe() && !isCanh(data.settings.canh), nowMin);
  const vat = vatCua(cho.h, cho.rain);
  const setFeed = useHoFeed((s) => s.setFeed);
  const running = active && !ended && !paused && !inGrace && !isBrk;
  const qua = workCompleted || isBrk ? 1 : active ? 0.1 + 0.9 * (Math.round(pct) / 100) : 0.06;
  const daXong = workCompleted || (isBrk && active);
  useEffect(() => setFeed({ tasks: [], sel: null, session: running, tt: { qua, chay: running, xong: daXong } }), [setFeed, qua, running, daXong]);
  useEffect(() => () => setFeed(null), [setFeed]);

  /* đang chạy: khung điều hướng lặn đi; chạm mặt hồ thì hiện lại vài giây */
  const [hien, setHien] = useState(false);
  const an = running && !hien;
  useEffect(() => {
    document.body.classList.toggle('nhip-tt-chay', an);
    return () => document.body.classList.remove('nhip-tt-chay');
  }, [an]);
  useEffect(() => {
    if (!hien) return;
    const id = window.setTimeout(() => setHien(false), 5000);
    return () => window.clearTimeout(id);
  }, [hien]);
  const cham = (e: MouseEvent) => {
    if ((e.target as Element).closest('button,a,input,label,[role=dialog]')) return;
    hoBus.poke?.(e.clientX, e.clientY, false);
    if (running) setHien((v) => !v);
  };
  /* việc trong app ứng với phiên vừa xong, để bấm "Xong việc này" là gạch luôn */
  const viecCuaPhien = run ? taskOfFocus(data.tasks, run, td) : undefined;
  const xongViec = () => {
    if (viecCuaPhien) patchTask(viecCuaPhien.id, { status: 'done' }, 'Xong');
    finishAll();
  };

  const tryRun = !!run && isTryRun(run);

  /* hạng và hộp hết phiên */
  const hang = useMemo(() => hangCua({ focus: data.focus, settings: data.settings }), [data.focus, data.settings]);
  const coHang = hangBat(data);
  const [hangMo, setHangMo] = useState(false);
  const [canhHang, setCanhHang] = useState<number | null>(null);
  const ketLuu = useSyncExternalStore(theoDoiKet, ketRaw);
  const ket = useMemo(() => docKet(ketLuu), [ketLuu]);
  const phienKet = ket && data.focus.find((f) => f.id === ket.id);
  const viecKet = ket ? taskOfFocus(data.tasks, ket, td) : undefined;
  /** Chốt số phút rồi đi tiếp. Nghỉ là lúc chiếu cảnh Lên hạng; làm tiếp thì để dành tới lần nghỉ sau. */
  const chot = (xong: boolean, chieu = false) => {
    chotKet();
    if (xong && viecKet) patchTask(viecKet.id, { status: 'done' }, 'Xong');
    if (chieu && coHang && hang.moi) setCanhHang(hang.b);
  };
  const lamTiep = (phut: number): BuocKe => ({
    chu: `Làm tiếp ${phut} phút`,
    lam: (xong) => {
      const r = run;
      chot(xong);
      if (r) startWork(phut, phut, phut === r.work ? r.brk : suggestBreak(phut), xong ? { title: '', labelId: '' } : r);
    },
  });
  const nghi: BuocKe = { chu: `Nghỉ ${run?.brk ?? 0} phút`, lam: (xong) => { chot(xong, true); startBreak(); } };
  const thoi: BuocKe = { chu: tryRun ? 'Dừng ở đây' : 'Thôi', lam: (xong) => { chot(xong); if (run?.ended) finishAll(); else if (run) stop(); } };
  const nghiTiep: BuocKe = { chu: 'Nghỉ tiếp', lam: (xong) => chot(xong, true) };
  const buocKet: BuocKe[] = !run
    ? [{ chu: 'Xong', lam: (xong) => chot(xong) }]
    : isBrk
      ? run.ended ? [lamTiep(run.work)] : [nghiTiep, lamTiep(run.work)]
      : tryRun
        ? [lamTiep(15), nghi]
        : run.brk > 0 ? [nghi, lamTiep(run.work)] : [lamTiep(run.work)];
  /* 5 phút cuối: mới cần +5 phút (điện thoại chỉ hiện ô này lúc đó cho gọn) */
  const late = !!run && !ended && !isBrk && !inGrace && !overtime && left <= 5 * 60;
  const weekMin = useMemo(() => {
    const a = startOfWeek(td);
    const b = addDays(a, 6);
    return data.focus.reduce((s, f) => (f.date >= a && f.date <= b ? s + f.minutes : s), 0);
  }, [data.focus, td]);

  /* trọn phiên: [phần thường, phần nhấn] */
  const cauXong = run && ended && !isBrk && !tryRun ? ([vat === 'chiếc đèn' ? 'Đèn đã sáng.' : 'Thuyền ra khơi.', `${hoaDau(fmtDuration(doneTotalMin))} trọn vẹn.`] as const) : null;
  const phaseTxt = !run
    ? ''
    : ended
      ? isBrk
        ? 'Hết giờ nghỉ'
        : tryRun
          ? 'Xong 10 phút rồi. Làm tiếp chứ?'
          : cauXong!.join(' ')
      : inGrace
        ? 'Hết giờ'
        : overtime
          ? paused
            ? 'Tạm dừng flow'
            : 'Đếm thêm'
          : isBrk
            ? 'Nghỉ'
            : paused
              ? 'Đang tạm dừng'
              : 'Đang làm';
  const stTxt = !run
    ? work === 10 && !custom
      ? 'Chỉ 10 phút thôi. Hết giờ Nhịp hỏi bạn làm tiếp hay nghỉ.'
      : `Làm ${work} phút${brk > 0 ? `, nghỉ ${brk} phút` : ', không nghỉ'}.`
    : ended
      ? isBrk
        ? `Nghỉ đủ rồi. Làm tiếp ${run.work} phút nhé?`
        : tryRun
          ? 'Khó nhất là bắt đầu, bạn đã qua rồi.'
          : `Hôm nay ${stats.total}/${goal} phút · tuần này ${fmtDuration(weekMin)}`
      : inGrace
        ? `Hết giờ làm rồi. Tự nghỉ sau ${graceLeft} giây nếu bạn không chọn.`
        : overtime
          ? overSec >= FLOW_PING_SEC
            ? `Đã làm thêm ${fmtDuration(Math.max(1, Math.floor(overSec / 60)))}. Nghỉ chút nhé?`
            : 'Bạn đang flow. Nghỉ khi nào cũng được.'
          : paused
            ? 'Tạm dừng. Tiếp tục khi sẵn sàng.'
            : isBrk
              ? 'Đứng dậy, uống nước, nhìn ra xa một chút.'
              : `Còn ${Math.ceil(left / 60)} phút. Chỉ làm một việc này thôi.`;
  const timeTxt = overtime ? `+${mmss(overSec)}` : inGrace || (ended && !isBrk) ? mmss(0) : mmss(left);

  /* đồng hồ trên tiêu đề tab */
  useEffect(() => {
    const prev = document.title;
    return () => {
      document.title = prev;
    };
  }, []);
  useEffect(() => {
    document.title = tabTitleForRun(run, now) ?? 'Nhịp · Tập trung';
  }, [run, now]);

  /* hết giờ thì đưa con trỏ tới nút chính để Enter là làm tiếp hoặc nghỉ */
  useEffect(() => {
    if (ended) primary.current?.focus({ preventScroll: true });
  }, [ended]);

  /* mở ô ghi nhanh thì đưa con trỏ vào ô gõ */
  useEffect(() => {
    if (capOpen) capInput.current?.focus({ preventScroll: true });
  }, [capOpen]);

  /* chuông báo xong phiên: bật hoặc tắt, nghe thử một lần khi bật */
  const toggleChime = () => {
    const nx = !chimeOn;
    setChimeOn(nx);
    savePrefs({ work, brk, chime: nx });
    if (nx) chime();
  };
  useEffect(() => stopAllAudio, []);

  /* âm thanh nền: phát khi đang làm hoặc chưa bắt đầu; tạm dừng thì tắt; giờ nghỉ / hết phiên thì nhỏ dần nếu bật */
  const quiet = paused || (am.prefs.fade && ((isBrk && active) || ended || inGrace));
  useEffect(() => setAmAudible(!quiet), [quiet]);
  useEffect(() => releaseAm, []);
  const pickAm = (k: AmKey) => {
    void playAm(k).then((r) => {
      if (r === 'error') say('Máy này chưa phát được âm thanh.');
    });
  };
  /** phiên đang đếm hoặc tạm dừng: mọi việc phụ gom vào một nút Tùy chọn */
  const dangChay = !!run && !ended && !inGrace && !overtime;
  const amName = am.prefs.key ? AM_LIST.find((a) => a.key === am.prefs.key)?.ten : '';
  const amSuggest = amOpen ? amForScene() : null;

  /* không gian yên tĩnh */
  useEffect(() => {
    document.body.classList.add('nhip-focus-pg');
    return () => document.body.classList.remove('nhip-focus-pg', 'nhip-zen');
  }, []);
  useEffect(() => {
    document.body.classList.toggle('nhip-zen', zen);
  }, [zen]);
  useEffect(() => {
    if (!zen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      setZen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zen]);

  const pickNext = (t: Task) => {
    if (active) {
      say('Đang có một phiên chạy, chưa đổi việc.');
      return;
    }
    setPick({ title: t.title, taskId: t.id, labelId: t.labelId });
    say(`Đã chọn “${t.title}”`);
  };
  const closePicker = useCallback(() => setPickOpen(false), []);
  const choose = (p: Pick) => {
    setPick(p);
    setPickOpen(false);
  };
  const submitCap = () => {
    if (captureTask(cap)) setCap('');
  };

  const hopMo = !!ket && !!phienKet && canhHang === null && !(run && !run.ended && !isBrk);
  const cls = ['fcv', hopMo || hangMo || canhHang !== null ? 'cohop' : '', active ? 'act' : '', paused ? 'pause' : '', isBrk && active ? 'brk' : '', overtime ? 'over' : '', inGrace ? 'grace' : '', zen ? 'zen' : '', am.prefs.key ? 'snd' : '', !active ? 'idle' : '', ended ? 'end' : '', late ? 'late' : ''].filter(Boolean).join(' ');
  const name = shown.title || 'Tập trung tự do';
  const nameColor = shown.title ? colorOf(shown.labelId) : FREE_COLOR;
  const ctlBtn = (text: string, onClick: () => void, o: { icon?: 'play' | 'pause'; ref?: boolean; disabled?: boolean } = {}) => (
    <button ref={o.ref ? primary : undefined} type="button" className="u-btn u-btn--primary fcv-big" disabled={o.disabled} onClick={onClick}>
      {o.icon && <Icon name={o.icon} />}
      {text}
    </button>
  );
  const textBtn = (text: string, onClick: () => void, disabled = false) => (
    <Button variant="text" disabled={disabled} onClick={onClick}>
      {text}
    </Button>
  );

  const pkRow = (t: Task, hint: string) => (
    <button key={t.id} type="button" className="fcv-pk" aria-pressed={shown.taskId ? shown.taskId === t.id : !!shown.title && shown.title === t.title} onClick={() => choose({ title: t.title, taskId: t.id, labelId: t.labelId })}>
      <i className="cd" style={{ background: colorOf(t.labelId) }} />
      <span className="nm">{t.title}</span>
      <span className="val">{hint}</span>
      <Icon name="check" />
    </button>
  );

  /* bảng nhỏ gắn vào nút: mở ra không đẩy đồng hồ và các nút khác */
  const bangGhi = (nut: ReactElement) => (
    <BangNho open={capOpen} onOpen={setCapOpen} title="Ghi nhanh" rong={400} nut={nut}>
      <div className="fcv-cap">
                <Icon name="inbox" />
                <input
                  ref={capInput}
                  value={cap}
                  placeholder="Ghi nhanh việc khác, gõ rồi Enter"
                  aria-label="Ghi nhanh một việc vào Hộp việc"
                  autoComplete="off"
                  maxLength={200}
                  onChange={(e) => setCap(e.target.value)}
                  onKeyDown={(e) => {
                    if (!isRealEnter(e)) return;
                    e.preventDefault();
                    submitCap();
                  }}
                />
                {cap.trim() && (
                  <Button variant="text" onClick={submitCap}>
                    Thêm
                  </Button>
                )}
              </div>
    </BangNho>
  );
  const bangTuyChon = (nut: ReactElement) => (
    <BangNho open={optsOpen} onOpen={setOptsOpen} title="Tùy chọn" rong={400} nut={nut}>
      {dangChay && (
                <>
                  {!isBrk && (
                    <button type="button" className="fcv-trow go" disabled={!canExtend(run!)} onClick={plus}>
                      <span className="tx">{`+${EXTRA_MIN} phút`}</span>
                      <Icon name="plus" />
                    </button>
                  )}
                  <button type="button" className="fcv-trow go" aria-haspopup="dialog" onClick={() => { setOptsOpen(false); setAmOpen(true); }}>
                    <span className="tx">Âm thanh nền{amName ? ` · ${amName}` : ''}</span>
                    <Icon name="chevR" />
                  </button>
                </>
              )}
              {!dangChay && coHang && (
                <button type="button" className="fcv-trow go hg-thap" aria-haspopup="dialog" onClick={() => { setOptsOpen(false); setHangMo(true); }}>
                  <span className="tx">Hạng của bạn: {HANG[hang.b].ten}</span>
                  <Icon name="chevR" />
                </button>
              )}
              <TickRow text="Chuông báo khi xong phiên" sub="Cả phiên làm và phiên nghỉ" on={chimeOn} onToggle={toggleChime} />
              <TickRow text="Tự nghỉ sau 10 giây" sub="Hết giờ làm thì tự chuyển sang nghỉ" on={autoBreak} onToggle={toggleAutoBreak} />
              {!dangChay && <TickRow text="Không gian yên tĩnh" sub="Ẩn thanh bên, Esc để thoát" on={zen} onToggle={() => { setOptsOpen(false); setZen((z) => !z); }} />}
    </BangNho>
  );

  return (
    <div className={cls} onClick={cham}>
      <div className="fcv-w">
        <div className="fcv-top">
          <div className="fcv-task">
            <span className="nm" title={name}>
              <i className="cd" style={{ background: nameColor }} aria-hidden="true" />
              <span>{name}</span>
            </span>
            {!active && (
              <Button variant="text" className="fcv-swap" aria-haspopup="dialog" aria-label={`Đổi việc, đang chọn: ${name}`} onClick={() => setPickOpen(true)}>
                <SwapIcon />
                Đổi việc
              </Button>
            )}
          </div>
          {phaseTxt && (
            <div className="fcv-phase">
              {cauXong ? (
                <>
                  {cauXong[0]} <em>{cauXong[1]}</em>
                </>
              ) : (
                phaseTxt
              )}
            </div>
          )}
          <div className={'fcv-clock' + (overtime ? ' over' : '')} role="timer" aria-live="off">
            {timeTxt}
          </div>
          <p className="fcv-st" aria-live="polite">
            {stTxt}
          </p>
        </div>

        <div className="fcv-bot">
          {!active && (
            <div className="fcv-dur">
              <div className="fcv-seg" role="group" aria-label="Độ dài phiên">
                {PRESETS.map((p) => {
                  const on = !custom && work === p.work && brk === p.brk;
                  return (
                    <button
                      key={p.work}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${p.work} phút`}
                      onClick={() => {
                        setCustom(false);
                        setCustomFocus(false);
                        setMode(p.work, p.brk);
                      }}
                    >
                      {p.work}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={custom}
                  aria-label="Tùy chỉnh"
                  onClick={() => {
                    setCustom(true);
                    setCustomFocus(true);
                  }}
                >
                  Khác
                </button>
              </div>
              {custom && <CustomRow work={work} brk={brk} autoFocus={customFocus} onWork={(n) => setMode(n, brk)} onBrk={(n) => setMode(work, n)} />}
            </div>
          )}

          <div className="fcv-ctl">
            {!run && ctlBtn('Bắt đầu', () => startWork(), { icon: 'play' })}
            {run && inGrace && (
              <>
                {ctlBtn(`Nghỉ ngay (${run.brk}p)`, startBreak, { ref: true })}
                <div className="fcv-act">
                  {textBtn('Đang flow, làm tiếp', stayInFlow)}
                  {textBtn('Kết thúc', stop)}
                </div>
              </>
            )}
            {run && overtime && !ended && (
              <>
                {run.brk > 0 ? ctlBtn(`Nghỉ ${run.brk} phút`, startBreak) : ctlBtn(paused ? 'Tiếp tục' : 'Tạm dừng', togglePause, { icon: paused ? 'play' : 'pause' })}
                <div className="fcv-act">
                  {run.brk > 0 && textBtn(paused ? 'Tiếp tục' : 'Tạm dừng', togglePause)}
                  {textBtn('Kết thúc', stop)}
                </div>
              </>
            )}
            {run && !ended && !inGrace && !overtime && (
              <div className="fcv-tiles">
                <button type="button" className="t main" onClick={togglePause}>
                  <Icon name={paused ? 'play' : 'pause'} />
                  {paused ? 'Tiếp tục' : 'Tạm dừng'}
                </button>
                {!isBrk && bangGhi(
                  <button type="button" className="t">
                    <Icon name="pen" />
                    Ghi nhanh
                  </button>,
                )}
                <button type="button" className="t" onClick={stop}>
                  <Icon name={isBrk ? 'later' : 'check'} />
                  {isBrk ? 'Bỏ qua nghỉ' : 'Kết thúc'}
                </button>
                {bangTuyChon(
                  <button type="button" className="t them" aria-label="Tùy chọn" title="Tùy chọn">
                    <SlidersIcon />
                    <span>Tùy chọn</span>
                  </button>,
                )}
              </div>
            )}
            {run && ended && tryRun && (
              <>
                {ctlBtn('Làm tiếp 15 phút', () => startWork(15, 15, 5, run), { ref: true })}
                <div className="fcv-act">
                  {textBtn('Nghỉ 5 phút', startBreak)}
                  {textBtn('Dừng ở đây', finishAll)}
                </div>
              </>
            )}
            {run && ended && !tryRun && (
              <>
                {!isBrk && run.brk > 0 ? ctlBtn(`Nghỉ ${run.brk} phút`, startBreak, { ref: true }) : ctlBtn(`Làm tiếp ${run.work} phút`, again, { ref: true })}
                <div className="fcv-act">
                  {isBrk || !viecCuaPhien ? textBtn('Xong', finishAll) : textBtn('Xong việc này', xongViec)}
                  {!isBrk && run.brk > 0 && textBtn('Làm tiếp', again)}
                </div>
              </>
            )}
          </div>

          {!dangChay && <div className="fcv-mini">
            {run && (inGrace || overtime) && bangGhi(
              <Button variant="text">
                <Icon name="pen" />
                Ghi nhanh
              </Button>,
            )}
            {!am.prefs.key || !run || ended ? (
              <Button variant="text" aria-haspopup="dialog" onClick={() => setAmOpen(true)}>
                <NoteIcon />
                Âm thanh nền
              </Button>
            ) : null}
            {bangTuyChon(
              <Button className="fcv-opts" variant="text">
                <SlidersIcon />
                Tùy chọn
              </Button>,
            )}
          </div>}

          <div className="fcv-info">
            <BangNho
              open={sessOpen}
              onOpen={setSessOpen}
              title="Các phiên hôm nay"
              nut={
                <button type="button" className="ln" aria-label="Xem các phiên hôm nay">
              <span className="k">Hôm nay</span>
              <span className="v">
                {stats.total}<span className="of"> / {goal} phút</span>
              </span>
              <span className="pb" aria-hidden="true">
                <i style={{ width: `${goalPct}%` }} />
              </span>
              <Icon name="chevU" />
            </button>
              }
            >
              {stats.list.length ? (
                <ul className="sess">
                  {stats.list.map((s) => (
                    <li key={s.id}>
                      <span className="num">{fmtClock(s.start)}</span>
                      <span title={s.title}>{s.title}</span>
                      <span className="num">{s.minutes}p</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="sess-empty">Chưa có phiên nào hôm nay.</p>
              )}
            </BangNho>
            {coHang && (
              <button type="button" className="ln hg" aria-haspopup="dialog" onClick={() => setHangMo(true)}>
                <HuyHieu b={hang.b} co={44} />
                {hang.moi ? (
                  <span className="v">Xem hạng mới: {HANG[hang.b].ten}</span>
                ) : (
                  <>
                    <span className="k">
                      {HANG[hang.b].ten} <Sao n={hang.sao} />
                    </span>
                    <span className="v">{conBaoNhieu(hang)}</span>
                  </>
                )}
                <Icon name="chevR" />
              </button>
            )}
            {next ? (
              <button type="button" className="ln nx" aria-label={`Tập trung việc tiếp theo: ${next.title}`} aria-disabled={active} onClick={() => pickNext(next)}>
                <span className="k">Tiếp theo</span>
                <span className="v">{next.title}</span>
                <span className="r">{fmtClock(next.start as number)}</span>
                <Icon name="chevR" />
              </button>
            ) : (
              <Link className="ln nx" to="/lich">
                <span className="k">Tiếp theo</span>
                <span className="v">Lịch đã trống</span>
                <span className="r">Xếp việc</span>
                <Icon name="chevR" />
              </Link>
            )}
          </div>
        </div>
      </div>

      {am.prefs.key && (
        <div className={'fcv-snd' + (am.playing ? ' on' : '')} role="group" aria-label="Âm thanh nền">
          {am.playing ? (
            <span className="eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <button type="button" className="ic" aria-label={`Phát ${amName}`} onClick={() => void resumeAm()}>
              <Icon name="play" />
            </button>
          )}
          <button type="button" className="nm" aria-haspopup="dialog" onClick={() => setAmOpen(true)}>
            {am.loading ? 'Đang tạo âm…' : amName}
          </button>
          <input type="range" min={0} max={100} value={am.prefs.vol} aria-label="Âm lượng" onChange={(e) => setAmVolume(Number(e.target.value))} />
          <button type="button" className="ic" aria-label="Tắt âm thanh nền" onClick={stopAm}>
            <Icon name="x" />
          </button>
        </div>
      )}

      {hopMo && (
        <HopKet
          key={ket.id}
          ket={ket}
          phien={phienKet}
          data={data}
          viec={viecKet?.title}
          tomTat={`Hôm nay ${stats.total}/${goal} phút`}
          dangNghi={isBrk && !ended ? fmtTimer(left) : undefined}
          buoc={buocKet}
          phu={run?.ended ? thoi : undefined}
          onXemHang={(b, xong) => { chot(xong); setCanhHang(b); }}
          onDong={() => chot(false)}
        />
      )}
      <Suspense fallback={null}>
        {canhHang !== null && <LenHang b={canhHang} onXong={() => setCanhHang(null)} />}
        {hangMo && <TrangHang onDong={() => setHangMo(false)} />}
      </Suspense>

      <Sheet
        open={amOpen}
        onClose={() => setAmOpen(false)}
        title="Âm thanh nền"
        mid={560}
        className="fcv-am"
        footer={
          <>
            {am.prefs.key && (
              <Button variant="text" onClick={stopAm}>
                Tắt
              </Button>
            )}
            <button type="button" className="u-btn u-btn--primary" onClick={() => setAmOpen(false)}>
              Xong
            </button>
          </>
        }
      >
        <p className="fcv-am-lead">Bấm một ô để nghe. Âm nhỏ, đều, không lời, để bạn tập trung.</p>
        <div className="fcv-am-grid" role="group" aria-label="Chọn âm thanh">
          {AM_LIST.map((a) => (
            <button key={a.key} type="button" className="fcv-am-t" aria-pressed={am.prefs.key === a.key && (am.playing || am.loading)} onClick={() => pickAm(a.key)}>
              <AmIcon k={a.key} />
              <b>{a.ten}</b>
              <small>{amSuggest === a.key ? 'Hợp cảnh này' : a.mo}</small>
            </button>
          ))}
        </div>
        <label className="fcv-am-vol">
          <NoteIcon />
          <input type="range" min={0} max={100} value={am.prefs.vol} aria-label="Âm lượng" onChange={(e) => setAmVolume(Number(e.target.value))} />
        </label>
        <TickRow text="Nhỏ dần khi hết phiên" sub="Giờ nghỉ yên tĩnh, vào phiên mới thì phát lại" on={am.prefs.fade} onToggle={() => setAmFade(!am.prefs.fade)} />
        <p className="fcv-am-note">Âm thanh tạo ngay trên máy, không cần mạng.</p>
      </Sheet>

      <Sheet
        open={pickOpen && !active}
        onClose={closePicker}
        title="Việc hiện tại"
        mid={520}
        className="fcv-pick"
        footer={
          <Button variant="text" onClick={closePicker}>
            Hủy
          </Button>
        }
      >
        <div className="fcv-grp">Hôm nay</div>
        {choices.today.length ? choices.today.map((t) => pkRow(t, t.start !== undefined ? fmtClock(t.start) : 'chưa có giờ')) : <p className="none">Hôm nay chưa có việc nào.</p>}
        {choices.inbox.length > 0 && <div className="fcv-grp">Trong Hộp việc</div>}
        {choices.inbox.map((t) => pkRow(t, 'chưa có giờ'))}
        <div className="fcv-grp">Tự do</div>
        <button type="button" className="fcv-pk" aria-pressed={!shown.title} onClick={() => choose({ title: '', labelId: '' })}>
          <i className="cd" style={{ background: FREE_COLOR }} />
          <span className="nm">Tập trung tự do, không gắn việc</span>
          <Icon name="check" />
        </button>
      </Sheet>
    </div>
  );
}
