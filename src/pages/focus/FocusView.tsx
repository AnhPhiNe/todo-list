import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import {
  EXTRA_MIN,
  PRESETS,
  canExtend,
  dayStats,
  extendRun,
  focusChoices,
  fractionLeft,
  graceSeconds,
  isInGrace,
  isOvertime,
  isPaused,
  isPreset,
  labelOfTitle,
  leftSeconds,
  nextOnCalendar,
  overtimeSeconds,
  parseFocusParams,
  pauseRun,
  resumeRun,
  startRun,
  suggestBreak,
  tabTitleForRun,
  workedMinutes,
  FLOW_PING_SEC,
  type FocusRun,
} from '../../lib/focus';
import { isRealEnter } from '../../lib/keys';
import { fmtClock, fmtDuration } from '../../lib/time';
import { useClock } from '../../lib/useClock';
import { captureTask, completeWorkToBreak, enterOvertime, loadPrefs, loadRun, RUN_EVENT, RUN_KEY, saveRun, savePrefs, stopRun } from '../../store/focus';
import { workspaceKey } from '../../store/workspace';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { chime, stopAllAudio } from './audio';
import { CustomRow } from './CustomRow';
import './focus.css';

export interface Pick {
  title: string;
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
 * Trang Tập trung (mockup Tập trung v2): đồng hồ serif lớn là trọng tâm, một nút chính phẳng, phần phụ là chữ.
 * Dùng chung cho máy tính và điện thoại; bảng chọn việc là hộp giữa màn (máy tính) hoặc bảng trượt dưới (điện thoại).
 */
export function FocusView() {
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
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
  const primary = useRef<HTMLButtonElement>(null);
  const capInput = useRef<HTMLInputElement>(null);

  const labels = data.labels;
  const validLabel = (id: string | null | undefined) => (id && labels.some((l) => l.id === id) ? id : null);
  const colorOf = (id: string) => labels.find((l) => l.id === id)?.color ?? FREE_COLOR;

  /* ---------- tham số từ trang khác: ?task=&min=&p= ---------- */
  useEffect(() => {
    if (!sp.has('task') && !sp.has('min') && !sp.has('p') && !sp.has('go')) return;
    const q = parseFocusParams(sp);
    const go = sp.get('go') === '1';
    if (loadRun()) {
      if (!go) say('Đang có một phiên chạy, chưa đổi việc.');
    } else {
      const labelId = q.title || q.labelId ? (validLabel(q.labelId) ?? (q.title ? labelOfTitle(data.tasks, q.title) : null) ?? (q.title ? 'canhan' : '')) : pick.labelId;
      if (q.title || q.labelId) setPick({ title: q.title, labelId });
      if (q.work !== null) {
        setWork(q.work);
        setBrk(suggestBreak(q.work));
        setCustom(!isPreset(q.work, suggestBreak(q.work)));
      }
      // ?go=1 (ví dụ từ Ctrl K): bắt đầu phiên ngay khi chưa có phiên nào
      if (go) {
        const w = q.work ?? work;
        startWork(w, w, q.work !== null ? suggestBreak(q.work) : brk, q.title || pick.title, labelId);
      }
    }
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev);
        ['task', 'min', 'p', 'go'].forEach((k) => n.delete(k));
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
    setPick({ title: r.title, labelId: r.title ? r.labelId : '' });
    setWork(r.work);
    setBrk(r.brk);
    setCustom(!isPreset(r.work, r.brk));
  };

  /* ---------- hành động ---------- */
  const startWork = (minutes = work, w = work, b = brk, title = pick.title, labelId = pick.labelId) => {
    setPickOpen(false);
    setCapOpen(false);
    setOptsOpen(false);
    commit(startRun({ phase: 'work', minutes, title, labelId: validLabel(labelId) ?? 'canhan', work: w, brk: b }, Date.now()));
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
    startWork(run.work, run.work, run.brk, run.title, run.labelId);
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
  const shown = run ? { title: run.title, labelId: run.labelId } : pick;
  const pct = !run ? 0 : ended || workCompleted ? 100 : Math.max(0, Math.min(100, (1 - frac) * 100));

  const stats = useMemo(() => dayStats(data.focus, td), [data.focus, td]);
  const choices = useMemo(() => focusChoices(data.tasks, td), [data.tasks, td]);
  // việc đang chọn/đang làm không tính là "tiếp theo"
  const next = useMemo(() => nextOnCalendar(data.tasks, td, nowMin, shown.title || undefined), [data.tasks, td, nowMin, shown.title]);
  const goal = data.settings.focusGoalMinutes;
  const goalPct = goal > 0 ? Math.min(100, Math.round((stats.total / goal) * 100)) : 0;

  const plannedMin = run ? Math.round(run.total / 60) : work;
  const doneTotalMin = run ? Math.max(1, run.overSec ? Math.round((run.total + run.overSec) / 60) : workedMinutes(run, now)) : plannedMin;

  const phaseTxt = !run
    ? ''
    : ended
      ? isBrk
        ? 'Hết giờ nghỉ'
        : 'Xong một phiên'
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
    ? `${work} phút làm${brk > 0 ? `, ${brk} phút nghỉ` : ', không nghỉ'}. Sẵn sàng thì bắt đầu.`
    : ended
      ? isBrk
        ? `Nghỉ đủ rồi. Làm tiếp ${run.work} phút nhé?`
        : `Xong ${fmtDuration(doneTotalMin)}. ${run.brk > 0 ? `Nghỉ ${run.brk} phút hay làm tiếp?` : 'Làm tiếp nhé?'}`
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
    setPick({ title: t.title, labelId: t.labelId });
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

  const cls = ['fcv', active ? 'act' : '', paused ? 'pause' : '', isBrk && active ? 'brk' : '', overtime ? 'over' : '', inGrace ? 'grace' : '', zen ? 'zen' : ''].filter(Boolean).join(' ');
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
    <button key={t.id} type="button" className="fcv-pk" aria-pressed={!!shown.title && shown.title === t.title} onClick={() => choose({ title: t.title, labelId: t.labelId })}>
      <i className="cd" style={{ background: colorOf(t.labelId) }} />
      <span className="nm">{t.title}</span>
      <span className="val">{hint}</span>
      <Icon name="check" />
    </button>
  );

  return (
    <div className={cls}>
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
          {phaseTxt && <div className="fcv-phase">{phaseTxt}</div>}
          <div className={'fcv-clock' + (overtime ? ' over' : '')} role="timer" aria-live="off">
            {timeTxt}
          </div>
          <div className={'fcv-bar' + (isBrk && active ? ' brk' : '')} aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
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
                  onClick={() => {
                    setCustom(true);
                    setCustomFocus(true);
                  }}
                >
                  Tùy chỉnh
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
              <>
                {ctlBtn(paused ? 'Tiếp tục' : 'Tạm dừng', togglePause, { icon: paused ? 'play' : 'pause' })}
                <div className="fcv-act">
                  {!isBrk && textBtn(`+${EXTRA_MIN} phút`, plus, !canExtend(run))}
                  {textBtn(isBrk ? 'Bỏ qua nghỉ' : 'Kết thúc', stop)}
                </div>
              </>
            )}
            {run && ended && (
              <>
                {!isBrk && run.brk > 0 ? ctlBtn(`Nghỉ ${run.brk} phút`, startBreak, { ref: true }) : ctlBtn(`Làm tiếp ${run.work} phút`, again, { ref: true })}
                <div className="fcv-act">
                  {!isBrk && run.brk > 0 && textBtn(`Làm tiếp ${run.work} phút`, again)}
                  {textBtn('Xong', finishAll)}
                </div>
              </>
            )}
          </div>

          <div className="fcv-mini">
            <Button
              variant="text"
              aria-expanded={capOpen}
              onClick={() => {
                setCapOpen((o) => !o);
                setOptsOpen(false);
              }}
            >
              <Icon name="pen" />
              Ghi nhanh
            </Button>
            <Button
              variant="text"
              aria-expanded={optsOpen}
              onClick={() => {
                setOptsOpen((o) => !o);
                setCapOpen(false);
              }}
            >
              <SlidersIcon />
              Tùy chọn
            </Button>
          </div>

          {capOpen && (
            <div className="fcv-panel">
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
            </div>
          )}
          {optsOpen && (
            <div className="fcv-panel">
              <TickRow text="Chuông báo khi xong phiên" sub="Cả phiên làm và phiên nghỉ" on={chimeOn} onToggle={toggleChime} />
              <TickRow text="Tự nghỉ sau 10 giây" sub="Hết giờ làm thì tự chuyển sang nghỉ" on={autoBreak} onToggle={toggleAutoBreak} />
              <TickRow text="Không gian yên tĩnh" sub="Ẩn thanh bên, Esc để thoát" on={zen} onToggle={() => setZen((z) => !z)} />
            </div>
          )}

          <div className="fcv-info">
            <button type="button" className="ln" aria-expanded={sessOpen} aria-label="Xem các phiên hôm nay" onClick={() => setSessOpen((o) => !o)}>
              <span className="k">Hôm nay</span>
              <span className="v">
                {stats.total} phút<span className="of"> · mục tiêu {goal}</span>
              </span>
              <Icon name={sessOpen ? 'chevU' : 'chevD'} />
            </button>
            <div className="pb" aria-hidden="true">
              <i style={{ width: `${goalPct}%` }} />
            </div>
            {sessOpen &&
              (stats.list.length ? (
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
              ))}
            {next ? (
              <button type="button" className="ln" aria-label={`Tập trung việc tiếp theo: ${next.title}`} aria-disabled={active} onClick={() => pickNext(next)}>
                <span className="k">Tiếp theo</span>
                <span className="v">{next.title}</span>
                <span className="r">{fmtClock(next.start as number)}</span>
                <Icon name="chevR" />
              </button>
            ) : (
              <Link className="ln" to="/lich">
                <span className="k">Tiếp theo</span>
                <span className="v">Không còn việc nào trên lịch</span>
                <Icon name="chevR" />
              </Link>
            )}
          </div>
        </div>
      </div>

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
