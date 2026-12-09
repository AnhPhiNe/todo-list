import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import {
  PRESETS,
  canExtend,
  dayStats,
  extendRun,
  fmtTimer,
  focusChoices,
  fractionLeft,
  isPaused,
  isPreset,
  labelOfTitle,
  leftSeconds,
  nextOnCalendar,
  parseFocusParams,
  pauseRun,
  resumeRun,
  startRun,
  suggestBreak,
  EXTRA_MIN,
  type FocusRun,
} from '../lib/focus';
import { useJustChanged } from '../lib/feedback';
import { isRealEnter } from '../lib/keys';
import { fmtDuration } from '../lib/time';
import { useClock } from '../lib/useClock';
import { captureTask, loadPrefs, loadRun, RUN_EVENT, RUN_KEY, saveRun, savePrefs, stopRun } from '../store/focus';
import { workspaceKey } from '../store/workspace';
import { useStore } from '../store/store';
import { Dial, FocusBurst } from './focus/Dial';
import { CustomRow } from './focus/CustomRow';
import { AURA, SOUNDS, setVolume, startSound, stopAllAudio, stopSound, type Sound } from './focus/audio';
import { Side } from './focus/Side';
import { TaskPicker, type Pick } from './focus/TaskPicker';
import './focus.css';

/** Nhịp chạy theo mốc thời gian: đợi đúng lúc số giây tiếp theo đổi, không đếm lùi từng giây. */
const delayToNextSecond = (end: number) => {
  const ms = (end - Date.now()) % 1000;
  return (ms > 0 ? ms : 1000) + 20;
};

const SOUND_ICONS: Record<Sound, string> = {
  '': 'M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6',
  rain: 'M12 3s6 7.4 6 11a6 6 0 11-12 0c0-3.6 6-11 6-11z',
  cafe: 'M17 8h1a4 4 0 010 8h-1M3 8h14v7a4 4 0 01-4 4H7a4 4 0 01-4-4V8zM6 2v3M10 2v3M14 2v3',
  forest: 'M12 3l6 8h-4l5 7H5l5-7H6l6-8zM12 18v4',
  white: 'M2 12h3l2-6 4 12 3-8 2 4h6',
};

export function FocusPage() {
  const data = useStore((s) => s.data);
  const say = useStore((s) => s.say);
  const { today: td, now: nowMin } = useClock();
  const [sp, setSp] = useSearchParams();

  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [now, setNow] = useState(() => Date.now());

  const prefs = useMemo(loadPrefs, []);
  const [work, setWork] = useState(prefs.work);
  const [brk, setBrk] = useState(prefs.brk);
  const [custom, setCustom] = useState(!isPreset(prefs.work, prefs.brk));
  const [customFocus, setCustomFocus] = useState(false);
  const [pick, setPick] = useState<Pick>({ title: '', labelId: '' });
  const [pickOpen, setPickOpen] = useState(false);

  const [snd, setSnd] = useState<Sound>('');
  const [sndOpen, setSndOpen] = useState(false);
  const [vol, setVol] = useState(65);
  const volRef = useRef(vol);
  volRef.current = vol;
  const sndAnchor = useRef<HTMLDivElement>(null);

  const [zen, setZen] = useState(false);
  const [cap, setCap] = useState('');
  const primary = useRef<HTMLButtonElement>(null);
  const startBtn = useRef<HTMLButtonElement>(null);

  const labels = data.labels;
  const validLabel = (id: string | null | undefined) => (id && labels.some((l) => l.id === id) ? id : null);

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
  const end = run?.end ?? 0;
  useEffect(() => {
    if (!ticking) return;
    let id: number;
    const loop = () => {
      setNow(Date.now());
      id = window.setTimeout(loop, delayToNextSecond(end));
    };
    id = window.setTimeout(loop, delayToNextSecond(end));
    const wake = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [ticking, end]);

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

  /* đóng popover âm thanh khi bấm ra ngoài hoặc nhấn Esc */
  useEffect(() => {
    if (!sndOpen) return;
    const away = (e: MouseEvent) => {
      if (sndAnchor.current && !sndAnchor.current.contains(e.target as Node)) setSndOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSndOpen(false);
      }
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', onEsc);
    };
  }, [sndOpen]);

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
    commit(startRun({ phase: 'work', minutes, title, labelId: validLabel(labelId) ?? 'canhan', work: w, brk: b }, Date.now()));
    say(`Bắt đầu ${fmtDuration(minutes)} tập trung${title ? ` cho “${title}”` : ''}.`);
  };
  const startBreak = () => {
    if (!run) return;
    commit(startRun({ phase: 'break', minutes: run.brk, title: run.title, labelId: run.labelId, work: run.work, brk: run.brk }, Date.now()));
  };
  const again = () => {
    if (!run) return;
    startWork(run.work, run.work, run.brk, run.title, run.labelId);
  };
  const finishAll = () => {
    if (run) settle(run);
    setSnd('');
    commit(null);
  };
  const togglePause = () => {
    if (!run) return;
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
    setSnd('');
    stopRun(run, Date.now());
    commit(null);
  };

  const setMode = (w: number, b: number) => {
    setWork(w);
    setBrk(b);
    savePrefs({ work: w, brk: b });
  };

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
  const paused = !!run && isPaused(run);
  const isBrk = run?.phase === 'break';
  // hết giờ một phiên làm việc đủ thời lượng: vòng sáng & tia sao tỏa một lần
  const burstOn = useJustChanged(ended && !isBrk, 1050) && ended && !isBrk;
  const left = run ? leftSeconds(run, now) : work * 60;
  const frac = run ? (ended ? 0 : fractionLeft(run, now)) : 1;
  const running = active && !ended && !paused;
  const shown = run ? { title: run.title, labelId: run.labelId } : pick;

  const stats = useMemo(() => dayStats(data.focus, td), [data.focus, td]);
  const choices = useMemo(() => focusChoices(data.tasks, td), [data.tasks, td]);
  const next = useMemo(() => nextOnCalendar(data.tasks, td, nowMin), [data.tasks, td, nowMin]);

  const phaseTxt = !run ? 'Tập trung sâu' : ended ? (isBrk ? 'Hết giờ nghỉ' : 'Xong phiên') : isBrk ? 'Giờ nghỉ nhẹ' : paused ? 'Đang tạm dừng' : 'Đang tập trung';
  const stTxt = !run
    ? `Nhịp ${work} phút làm${brk > 0 ? ` · ${brk} phút nghỉ` : ', không nghỉ'}`
    : ended
      ? isBrk
        ? 'Sẵn sàng phiên tiếp theo chưa?'
        : `Xong ${fmtDuration(Math.round(run.total / 60))}. ${run.brk > 0 ? `Nghỉ ${run.brk} phút hay làm tiếp?` : 'Làm tiếp nhé?'}`
      : paused
        ? 'Hít thở một chút rồi quay lại nhé'
        : isBrk
          ? 'Đứng dậy vươn vai, uống ngụm nước mát'
          : 'Mọi thứ khác có thể chờ tới sau phiên này';

  /* đồng hồ trên tiêu đề tab */
  useEffect(() => {
    const prev = document.title;
    return () => {
      document.title = prev;
    };
  }, []);
  useEffect(() => {
    document.title = active && !ended ? `${fmtTimer(left)} · Tập trung` : 'Nhịp · Tập trung';
  }, [active, ended, left]);

  /* hết giờ thì đưa con trỏ tới nút chính để Enter là làm tiếp hoặc nghỉ */
  useEffect(() => {
    if (ended) primary.current?.focus({ preventScroll: true });
  }, [ended]);

  /* âm thanh nền: phát khi đã chọn, dừng khi tạm dừng, hết giờ, tắt hoặc rời trang */
  const playing = snd !== '' && !paused && !ended;
  useEffect(() => {
    if (playing) startSound(snd, volRef.current / 100);
    else stopSound();
  }, [snd, playing]);
  useEffect(() => setVolume(vol / 100), [vol]);
  useEffect(() => stopAllAudio, []);

  /* chế độ yên tĩnh */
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

  const pickNext = (t: { title: string; labelId: string }) => {
    setPick({ title: t.title, labelId: t.labelId });
    say(`Đã chọn “${t.title}”`);
  };
  const closePicker = useCallback(() => setPickOpen(false), []);

  const auraStyle = isBrk && active ? undefined : ({ ['--a1' as string]: AURA[snd][0], ['--a2' as string]: AURA[snd][1] } as React.CSSProperties);
  const sndLabel = SOUNDS.find((s) => s.id === snd)?.long ?? 'Tắt';
  const rootCls = ['pg-focus', active ? 'act' : '', running ? 'run' : '', paused ? 'pause' : '', isBrk && active ? 'brk' : '', zen ? 'zen' : ''].filter(Boolean).join(' ');

  return (
    <div className={rootCls} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <PageHeader title="Tập trung">
        <button className={'b sm zenbtn' + (zen ? ' on' : '')} type="button" aria-pressed={zen} title="Ẩn các thanh phụ để tập trung trọn vẹn (Esc để thoát)" onClick={() => setZen((z) => !z)}>
          <svg className="i" viewBox="0 0 24 24" style={{ width: 15, height: 15 }} aria-hidden="true">
            <path d="M8 3H5a2 2 0 00-2 2v3M21 8V5a2 2 0 00-2-2h-3M3 16v3a2 2 0 002 2h3M16 21h3a2 2 0 002-2v-3" />
          </svg>
          <span>{zen ? 'Thoát chế độ yên tĩnh' : 'Không gian yên tĩnh'}</span>
          {zen && <kbd>Esc</kbd>}
        </button>
      </PageHeader>

      <div className="body">
        <section className="main" aria-label="Phiên tập trung">
          <div className="aura" aria-hidden="true" style={auraStyle} />
          <div className="orbit" aria-hidden="true">
            <svg viewBox="0 0 332 332" fill="none">
              <circle cx="166" cy="166" r="160" stroke="rgba(255,255,255,0.09)" strokeWidth="1" strokeDasharray="3 9" />
              <circle cx="166" cy="6" r="2.2" fill="rgba(255,232,176,0.75)" />
              <circle cx="166" cy="326" r="1.6" fill="rgba(158,194,255,0.55)" />
            </svg>
          </div>

          <TaskPicker
            value={shown}
            labels={labels}
            today={choices.today}
            inbox={choices.inbox}
            open={pickOpen && !active}
            disabled={active}
            onOpen={() => setPickOpen(true)}
            onClose={closePicker}
            onPick={setPick}
          />

          <div className={'ring' + (isBrk && active ? ' brk' : '')}>
            <Dial frac={frac} brk={!!isBrk && active} running={running} paused={paused} />
            {burstOn && <FocusBurst brk={!!isBrk} />}
            <div className="tx">
              <div className="phase">
                <span className="pdot" aria-hidden="true" />
                {phaseTxt}
              </div>
              <div className="tm" role="timer" aria-live="off">
                {fmtTimer(left)}
              </div>
              <div className="st" aria-live="polite">
                {stTxt}
              </div>
            </div>
          </div>

          <div className="ctrls">
            <div className="presets-wrap">
              <div className="seg modes" role="group" aria-label="Độ dài phiên">
                {PRESETS.map((p) => (
                  <button
                    key={p.work}
                    type="button"
                    aria-pressed={!custom && work === p.work && brk === p.brk}
                    className={!custom && work === p.work && brk === p.brk ? 'on' : ''}
                    disabled={active}
                    onClick={() => {
                      setCustom(false);
                      setCustomFocus(false);
                      setMode(p.work, p.brk);
                    }}
                  >
                    {p.work} phút
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={custom}
                  className={custom ? 'on' : ''}
                  disabled={active}
                  onClick={() => {
                    setCustom(true);
                    setCustomFocus(true);
                  }}
                >
                  Tùy chỉnh
                </button>
              </div>
              {custom && !active && <CustomRow work={work} brk={brk} autoFocus={customFocus} onWork={(n) => setMode(n, brk)} onBrk={(n) => setMode(work, n)} />}
            </div>

            <div className="ctl">
              {!run && (
                <button ref={startBtn} className="b w" type="button" onClick={() => startWork()}>
                  <svg className="i" viewBox="0 0 24 24" style={{ fill: 'currentColor', stroke: 'none' }} aria-hidden="true">
                    <path d="M7 5l12 7-12 7z" />
                  </svg>
                  Bắt đầu phiên
                </button>
              )}
              {run && !ended && (
                <>
                  <button className="b w" type="button" onClick={togglePause}>
                    {paused ? 'Tiếp tục' : 'Tạm dừng'}
                  </button>
                  {!isBrk && (
                    <button className="b" type="button" disabled={!canExtend(run)} onClick={plus}>
                      +{EXTRA_MIN} phút
                    </button>
                  )}
                  <button className="b" type="button" onClick={stop}>
                    {isBrk ? 'Bỏ qua nghỉ' : 'Kết thúc'}
                  </button>
                </>
              )}
              {run && ended && (
                <>
                  {!isBrk && run.brk > 0 && (
                    <button ref={primary} className="b w" type="button" onClick={startBreak}>
                      Nghỉ {run.brk} phút
                    </button>
                  )}
                  <button ref={!isBrk && run.brk > 0 ? undefined : primary} className={'b' + (!isBrk && run.brk > 0 ? '' : ' w')} type="button" onClick={again}>
                    Làm tiếp {run.work} phút
                  </button>
                  <button className="b" type="button" onClick={finishAll}>
                    Xong
                  </button>
                </>
              )}
            </div>

            {!ended && (
              <div className="kbd-hint" aria-hidden="true">
                Bấm <kbd>Space</kbd> để {active ? (paused ? 'tiếp tục' : 'tạm dừng') : 'bắt đầu nhanh'}
              </div>
            )}
          </div>

          <div className="tools">
            <div className="snd-anchor" ref={sndAnchor}>
              <div className={'sndbox' + (sndOpen ? ' show' : '')} id="fc-snd">
                <div className="snd" role="group" aria-label="Âm thanh nền">
                  {SOUNDS.map((s) => (
                    <button key={s.id || 'off'} type="button" className={snd === s.id ? 'on' : ''} aria-pressed={snd === s.id} onClick={() => setSnd(s.id)}>
                      <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                        <path d={SOUND_ICONS[s.id]} />
                      </svg>
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className={'vol' + (snd ? ' show' : '')} title="Âm lượng nền">
                  <span>Âm lượng</span>
                  <input type="range" min={10} max={100} value={vol} aria-label="Âm lượng âm thanh nền" onChange={(e) => setVol(+e.target.value)} />
                  <span className="vol-v">{vol}%</span>
                </div>
              </div>
              <button
                className={'sndT' + (playing ? ' on' : '')}
                type="button"
                aria-expanded={sndOpen}
                aria-controls="fc-snd"
                aria-label={`Âm thanh nền: ${sndLabel}`}
                onClick={() => setSndOpen((o) => !o)}
              >
                {playing ? (
                  <span className="fc-eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 18V6l10-2v12M9 18a3 3 0 11-6 0 3 3 0 016 0zM19 16a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                )}
                Âm thanh nền · <span>{sndLabel}</span>
              </button>
            </div>
            <label className="cap">
              <Icon name="inbox" />
              <input
                value={cap}
                placeholder="Ghi nhanh việc khác… gõ rồi Enter"
                aria-label="Ghi nhanh một việc vào Hộp việc"
                autoComplete="off"
                maxLength={200}
                onChange={(e) => setCap(e.target.value)}
                onKeyDown={(e) => {
                  if (!isRealEnter(e)) return;
                  e.preventDefault();
                  if (captureTask(cap)) setCap('');
                }}
              />
            </label>
          </div>
        </section>

        <Side
          sessions={stats.list}
          total={stats.total}
          goal={data.settings.focusGoalMinutes}
          labels={labels}
          now={nowMin}
          next={next}
          running={active}
          runningWork={running && !isBrk}
          onPickNext={pickNext}
        />
      </div>
    </div>
  );
}
