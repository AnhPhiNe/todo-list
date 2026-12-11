import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FLOW_PING_SEC,
  GRACE_SEC,
  PRESETS,
  canExtend,
  dayStats,
  extendRun,
  fmtTimer,
  focusChoices,
  fractionLeft,
  goalDots,
  graceSeconds,
  isInGrace,
  isOvertime,
  isPaused,
  labelOfTitle,
  leftSeconds,
  overtimeSeconds,
  parseFocusParams,
  pauseRun,
  resumeRun,
  startRun,
  suggestBreak,
  workedMinutes,
  type FocusRun,
} from '../lib/focus';
import { useJustChanged } from '../lib/feedback';
import { fmtClock, fmtDuration, fmtDurationShort } from '../lib/time';
import { useClock } from '../lib/useClock';
import { Dial, FocusBurst } from '../pages/focus/Dial';
import { AURA, SOUNDS, setVolume, startSound, stopAllAudio, stopSound, type Sound } from '../pages/focus/audio';
import { RUN_EVENT, captureTask, completeWorkToBreak, enterOvertime, loadPrefs, loadRun, savePrefs, saveRun, stopRun } from '../store/focus';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';
import './focus-m.css';

export function MobileFocus() {
  const [sp] = useSearchParams();
  const { today } = useClock();

  const data = useStore((s) => s.data);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));

  const initialPrefs = loadPrefs();
  const [work, setWork] = useState(initialPrefs.work);
  const [brk, setBrk] = useState(initialPrefs.brk);
  const [autoBreak, setAutoBreak] = useState(initialPrefs.autoBreak);
  const [tipOpen, setTipOpen] = useState(false);
  const [customMin, setCustomMin] = useState(35);

  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [, setTick] = useState(0);

  const [taskTitle, setTaskTitle] = useState(() => parseFocusParams(sp).title || '');
  const [taskLabelId, setTaskLabelId] = useState(() => parseFocusParams(sp).labelId || data.labels[0]?.id || 'canhan');

  const [sound, setSound] = useState<Sound>('');
  const [vol, setVol] = useState(0.65);
  const volRef = useRef(vol);
  volRef.current = vol;
  const [zen, setZen] = useState(false);

  const [sheet, setSheet] = useState<'pick' | 'custom' | 'sound' | 'log' | 'capture' | null>(null);
  const captureInput = useRef<HTMLInputElement>(null);
  const [captureDraft, setCaptureDraft] = useState('');

  // Hydrate from URL query params (?task=...&min=...&p=...)
  useEffect(() => {
    const p = parseFocusParams(sp);
    if (p.title) {
      setTaskTitle(p.title);
      const found = p.labelId ?? labelOfTitle(data.tasks, p.title);
      if (found) setTaskLabelId(found);
    }
    if (p.work !== null && !loadRun()) {
      setWork(p.work);
      setBrk(suggestBreak(p.work));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  // Keep local run synced with RUN_EVENT (from useFocusWatcher / other tabs)
  useEffect(() => {
    const sync = () => setRun(loadRun());
    window.addEventListener(RUN_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(RUN_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Chỉ vẽ lại khi đang đếm ngược. Hết giờ do useFocusWatcher ở khung chung xử lý.
  useEffect(() => {
    if (!run || isPaused(run) || run.ended) return;
    const id = setInterval(() => setTick((n) => n + 1), 500);
    const wake = () => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1);
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [run]);

  const paused = run ? isPaused(run) : false;
  const ended = Boolean(run?.ended);
  const playing = sound !== '' && !paused && !ended;

  useEffect(() => {
    if (playing) startSound(sound, volRef.current);
    else stopSound();
  }, [sound, playing]);

  useEffect(() => {
    return () => stopAllAudio();
  }, []);

  const pickSound = (next: Sound) => {
    setSound(next);
  };

  const changeVol = (v: number) => {
    setVol(v);
    setVolume(v);
  };

  const todayStats = dayStats(data.focus, today);
  const goalMin = data.settings.focusGoalMinutes;
  const dots = goalDots(todayStats.total, goalMin);
  const choices = focusChoices(data.tasks, today, 6);

  const fallbackTask = choices.today[0] ?? choices.inbox[0];
  const displayTitle = run?.title || taskTitle || fallbackTask?.title || 'Tập trung tự do';
  const displayLabelId = run?.labelId || (taskTitle ? taskLabelId : fallbackTask?.labelId) || 'canhan';
  const displayColor = labelsById.get(displayLabelId)?.color ?? '#FF9AC6';

  const nowMs = Date.now();
  const isBreak = run?.phase === 'break';
  const inGrace = Boolean(run && isInGrace(run));
  const overtime = Boolean(run && isOvertime(run));
  const running = Boolean(run) && !paused && !ended && !inGrace;
  const workCompleted = !isBreak && (inGrace || overtime || ended);
  const burstOn = useJustChanged(workCompleted, 1050) && workCompleted;
  const secsLeft = run ? leftSeconds(run, nowMs) : work * 60;
  const graceLeft = run && inGrace ? graceSeconds(run, nowMs) : 0;
  const overSec = run && overtime ? overtimeSeconds(run, nowMs) : 0;
  const frac = run ? (ended ? 0 : fractionLeft(run, nowMs)) : 1;
  const activePip = running && !isBreak && dots.filled < dots.count ? dots.filled : -1;

  const beginWork = (minutes = work, breakMin = brk) => {
    const next = startRun({ phase: 'work', minutes, title: displayTitle, labelId: displayLabelId, work: minutes, brk: breakMin }, Date.now());
    saveRun(next);
    setRun(next);
  };

  const beginBreak = () => {
    if (!run) return;
    const next = completeWorkToBreak(run, Date.now());
    if (next) setRun(next);
  };

  const stayInFlow = () => {
    if (!run) return;
    const next = enterOvertime(run, Date.now());
    if (next) setRun(next);
  };

  const applyPreset = (w: number, b: number, ab = autoBreak) => {
    setWork(w);
    setBrk(b);
    setAutoBreak(ab);
    savePrefs({ work: w, brk: b, autoBreak: ab });
  };
  const toggleAutoBreak = () => applyPreset(work, brk, !autoBreak);

  const activeWork = run ? run.work : work;
  const isCustom = !PRESETS.some((p) => p.work === activeWork);
  const auraStyle = isBreak && run ? undefined : ({ ['--a1' as string]: AURA[sound][0], ['--a2' as string]: AURA[sound][1] } as React.CSSProperties);
  const stageCls = ['m-fc-stage m-no-sb', running ? 'is-run' : '', paused ? 'is-pause' : '', isBreak && run ? 'is-brk' : '', overtime ? 'is-over' : '', inGrace ? 'is-grace' : ''].filter(Boolean).join(' ');

  const plannedMin = run ? run.work : work;
  const doneTotalMin = run ? Math.max(1, run.overSec ? Math.round((run.total + run.overSec) / 60) : workedMinutes(run, nowMs)) : plannedMin;
  let statusLabel = 'Sẵn sàng';
  if (ended) statusLabel = isBreak ? 'Hết giờ nghỉ' : `Xong ${fmtDuration(doneTotalMin)}!`;
  else if (inGrace) statusLabel = `Xong ${fmtDuration(plannedMin)}`;
  else if (overtime) statusLabel = paused ? 'Tạm dừng flow' : 'Đang flow · làm thêm';
  else if (run && paused) statusLabel = 'Đang tạm dừng';
  else if (run) statusLabel = isBreak ? 'Đang nghỉ ngơi' : 'Đang tập trung';

  const timerTxt = overtime ? `+${fmtTimer(overSec)}` : fmtTimer(secsLeft);
  const subTxt = inGrace
    ? `Nghỉ ${run!.brk}p tự bắt đầu sau ${graceLeft}s`
    : overtime
      ? overSec >= FLOW_PING_SEC
        ? `Làm thêm ${fmtDuration(Math.max(1, Math.floor(overSec / 60)))} · Nghỉ chút nhé?`
        : `Đã xong ${fmtDuration(plannedMin)}, đang tính thêm`
      : `Nhịp ${run ? run.work : work}p làm · ${run ? run.brk : brk}p nghỉ`;

  return (
    <>
      <header className="m-topbar" style={{ opacity: zen ? 0.35 : 1, transition: 'opacity 0.25s' }}>
        <h1 className="m-topbar-title">Tập trung</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="m-btn m-num"
            aria-label={`Hôm nay đã tập trung ${fmtDuration(todayStats.total)} trên mục tiêu ${fmtDuration(goalMin)}, xem các phiên`}
            onClick={() => setSheet('log')}
          >
            Hôm nay {fmtDurationShort(todayStats.total)}/{fmtDurationShort(goalMin)}
          </button>
          <button
            type="button"
            className="m-icon-btn"
            style={zen ? { background: '#fff', color: '#13221A' } : undefined}
            onClick={() => setZen((z) => !z)}
            aria-label="Không gian yên tĩnh"
          >
            <MIcon name="zen" size={17} />
          </button>
        </div>
      </header>

      <div className={stageCls}>
        <div className="m-fc-aura" aria-hidden="true" style={auraStyle} />

        <button
          type="button"
          onClick={() => setSheet('pick')}
          disabled={Boolean(run && !ended)}
          style={{
            width: '100%',
            height: 44,
            padding: '0 16px',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.09)',
            border: '1px solid rgba(255,255,255,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            opacity: zen ? 0.45 : 1,
            zIndex: 2,
          }}
        >
          <span style={{ width: 9, height: 9, borderRadius: 999, background: displayColor, flexShrink: 0 }} />
          <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.72)', flexShrink: 0 }}>Việc:</span>
          <span className="m-trunc" style={{ flex: 1, textAlign: 'left', fontSize: 13.5, fontWeight: 700 }}>
            {displayTitle}
          </span>
          <MIcon name="chevD" size={15} style={{ color: 'rgba(255,255,255,0.6)' }} />
        </button>

        {/* Center Dial, Orbit & Capsule Session Pips */}
        <div className="m-fc-center">
          <div className="m-focus-dial-wrap">
            <div className="m-fc-orbit" aria-hidden="true">
              <svg viewBox="0 0 332 332" fill="none">
                <circle cx="166" cy="166" r="160" stroke="rgba(255,255,255,0.09)" strokeWidth="1" strokeDasharray="3 9" />
                <circle cx="166" cy="6" r="2.2" fill="rgba(255,232,176,0.75)" />
                <circle cx="166" cy="326" r="1.6" fill="rgba(158,194,255,0.55)" />
              </svg>
            </div>
            <Dial frac={frac} brk={isBreak && Boolean(run)} running={running} paused={paused} />
            {burstOn && <FocusBurst brk={isBreak} />}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 24px', pointerEvents: 'none' }}>
              <span className={'m-fc-phase' + (isBreak && run ? ' brk' : overtime ? ' over' : '')}>
                <span className="m-fc-pdot" aria-hidden="true" />
                {statusLabel}
              </span>
              <span className="m-num m-display m-focus-time" role="timer" aria-live="off">
                {timerTxt}
              </span>
              <span className={'m-num' + (inGrace ? ' m-fc-grace-note' : '')} style={{ fontSize: 12, color: inGrace ? '#FFE4A6' : 'rgba(226,234,248,0.78)' }}>
                {subTxt}
              </span>
              {inGrace && (
                <div className="m-fc-grace-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, graceLeft / GRACE_SEC))})` }} />
                </div>
              )}
            </div>
          </div>

          <button type="button" className="m-btn m-glass" style={{ padding: '0 14px', opacity: zen ? 0.4 : 1 }} onClick={() => setSheet('log')}>
            <span className="m-fc-pips" style={{ gridTemplateColumns: `repeat(${Math.min(6, dots.count)}, 1fr)` }} aria-hidden="true">
              {Array.from({ length: Math.min(6, dots.count) }, (_, i) => (
                <i key={i} className={'m-fc-pip' + (i < dots.filled ? ' on' : i === activePip ? ' now' : '')} />
              ))}
            </span>
            <span className="m-num" style={{ color: 'rgba(226,234,248,0.84)', fontSize: 12 }}>
              {dots.filled}/{dots.count} phiên
            </span>
          </button>
        </div>

        {/* Bottom Controls */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10, zIndex: 2 }}>
          {!run && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, padding: 4, borderRadius: 999, background: 'rgba(255,255,255,0.09)', border: '1px solid rgba(255,255,255,0.1)' }}>
                {PRESETS.map((p) => (
                  <button
                    key={p.work}
                    type="button"
                    onClick={() => applyPreset(p.work, p.brk)}
                    style={{ height: 44, borderRadius: 999, fontSize: 12, fontWeight: 700, background: work === p.work ? '#fff' : 'transparent', color: work === p.work ? '#13221A' : 'rgba(255,255,255,0.8)' }}
                  >
                    {p.work}p
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setCustomMin(work);
                    setSheet('custom');
                  }}
                  style={{ height: 44, borderRadius: 999, fontSize: 12, fontWeight: 700, background: isCustom ? '#fff' : 'transparent', color: isCustom ? '#13221A' : 'rgba(255,255,255,0.8)' }}
                >
                  {isCustom ? `${work}p` : 'Tùy chỉnh'}
                </button>
              </div>
              <div className="m-fc-autorow">
                <button type="button" role="switch" aria-checked={autoBreak} className={'m-fc-autotog' + (autoBreak ? ' is-on' : '')} onClick={toggleAutoBreak}>
                  <span className="sw" aria-hidden="true">
                    <i />
                  </span>
                  <span>Tự động nghỉ sau 10s</span>
                </button>
                <button type="button" className="m-fc-info" aria-label="Giải thích: Tự động nghỉ sau 10s" aria-expanded={tipOpen} onClick={() => setTipOpen((o) => !o)}>
                  !
                </button>
                {tipOpen && (
                  <div className="m-fc-tip" role="status">
                    Bật: hết giờ làm, đếm 10s rồi tự vào giờ nghỉ. Tắt: đồng hồ tự đếm thêm khi bạn đang flow, đến khi bạn bấm nghỉ.
                  </div>
                )}
              </div>
            </>
          )}

          {!run ? (
            <button type="button" className="m-btn m-btn--primary m-btn--tall" style={{ borderRadius: 999, fontSize: 15, boxShadow: '0 14px 28px rgba(0,0,0,0.4)' }} onClick={() => beginWork()}>
              <MIcon name="play" size={14} /> Bắt đầu phiên
            </button>
          ) : ended ? (
            <div style={{ display: 'grid', gridTemplateColumns: isBreak || run.brk > 0 ? '1fr 1fr' : '1fr', gap: 8 }}>
              {(isBreak || run.brk > 0) && (
                <button type="button" className="m-btn m-btn--mint m-btn--tall" style={{ borderRadius: 999 }} onClick={isBreak ? () => beginWork(run.work, run.brk) : beginBreak}>
                  {isBreak ? `Làm tiếp ${run.work}p` : `Nghỉ ${run.brk}p`}
                </button>
              )}
              <button
                type="button"
                className="m-btn m-btn--tall m-glass"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  setSound('');
                  saveRun(null);
                  setRun(null);
                }}
              >
                Xong
              </button>
            </div>
          ) : inGrace ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 8 }}>
                <button type="button" className="m-btn m-btn--mint m-btn--tall" style={{ borderRadius: 999 }} onClick={beginBreak}>
                  Nghỉ ngay ({run.brk}p)
                </button>
                <button type="button" className="m-btn m-fc-flow m-btn--tall" style={{ borderRadius: 999 }} onClick={stayInFlow}>
                  Đang flow, làm tiếp
                </button>
              </div>
              <button
                type="button"
                className="m-btn m-btn--stop-calm"
                style={{ borderRadius: 999, height: 38, fontSize: 12.5 }}
                onClick={() => {
                  setSound('');
                  stopRun(run, Date.now());
                  setRun(null);
                }}
              >
                Kết thúc phiên
              </button>
            </div>
          ) : overtime ? (
            <div style={{ display: 'grid', gridTemplateColumns: run.brk > 0 ? '1fr 1fr 1fr' : '1.2fr 1fr', gap: 8 }}>
              {run.brk > 0 && (
                <button type="button" className="m-btn m-btn--mint m-btn--tall" style={{ borderRadius: 999 }} onClick={beginBreak}>
                  Nghỉ {run.brk}p
                </button>
              )}
              <button
                type="button"
                className="m-btn m-btn--primary m-btn--tall"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  const next = paused ? resumeRun(run, Date.now()) : pauseRun(run, Date.now());
                  saveRun(next);
                  setRun(next);
                }}
              >
                <MIcon name={paused ? 'play' : 'pause'} size={14} /> {paused ? 'Tiếp tục' : 'Tạm dừng'}
              </button>
              <button
                type="button"
                className="m-btn m-btn--stop-calm m-btn--tall"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  setSound('');
                  stopRun(run, Date.now());
                  setRun(null);
                }}
              >
                Kết thúc
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="m-btn m-btn--primary m-btn--tall"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  const next = paused ? resumeRun(run, Date.now()) : pauseRun(run, Date.now());
                  saveRun(next);
                  setRun(next);
                }}
              >
                <MIcon name={paused ? 'play' : 'pause'} size={14} /> {paused ? 'Tiếp tục' : 'Tạm dừng'}
              </button>
              <button
                type="button"
                className="m-btn m-btn--tall m-glass"
                style={{ borderRadius: 999 }}
                disabled={!canExtend(run)}
                onClick={() => {
                  const next = extendRun(run, 5);
                  saveRun(next);
                  setRun(next);
                }}
              >
                +5 phút
              </button>
              <button
                type="button"
                className="m-btn m-btn--stop-calm m-btn--tall"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  setSound('');
                  stopRun(run, Date.now());
                  setRun(null);
                }}
              >
                Kết thúc
              </button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, opacity: zen ? 0.35 : 1 }}>
            <button type="button" className={'m-btn m-glass m-fc-snd' + (playing ? ' is-on' : '')} style={{ borderRadius: 16 }} onClick={() => setSheet('sound')}>
              {playing ? (
                <span className="fc-eq" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <MIcon name="music" size={15} />
              )}
              <span>Âm nền: {SOUNDS.find((s) => s.id === sound)?.label ?? 'Tắt'}</span>
            </button>
            <button type="button" className="m-btn m-glass" style={{ borderRadius: 16 }} aria-label="Ghi nhanh việc khác" onClick={() => setSheet('capture')}>
              <MIcon name="inbox" size={15} />
              <span>Ghi nhanh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Task Picker Sheet */}
      <BottomSheet open={sheet === 'pick'} onClose={() => setSheet(null)} label="Chọn việc để tập trung">
        <div className="m-sheet-body" style={{ maxHeight: '62dvh' }}>
          <div className="m-sheet-head">
            <h3>Chọn việc để tập trung</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          {[...choices.today, ...choices.inbox].length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.65)' }}>Chưa có việc nào, bạn có thể tập trung tự do.</p>
          ) : (
            [...choices.today, ...choices.inbox].map((t) => (
              <button
                key={t.id}
                type="button"
                className="m-card"
                style={{ minHeight: 48, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}
                onClick={() => {
                  setTaskTitle(t.title);
                  setTaskLabelId(t.labelId);
                  setSheet(null);
                }}
              >
                <i style={{ width: 10, height: 10, borderRadius: 999, background: labelsById.get(t.labelId)?.color ?? '#FF9AC6', flexShrink: 0 }} />
                <span className="m-trunc" style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>
                  {t.title}
                </span>
                <span className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>
                  {fmtDuration(t.duration)}
                </span>
              </button>
            ))
          )}
        </div>
      </BottomSheet>

      {/* Custom Minutes Sheet */}
      <BottomSheet open={sheet === 'custom'} onClose={() => setSheet(null)} label="Thời lượng tùy chỉnh">
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Thời lượng tập trung tùy chỉnh</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, padding: '8px 0' }}>
            <button type="button" className="m-icon-btn m-glass" style={{ width: 48, height: 48, fontSize: 20, fontWeight: 800 }} onClick={() => setCustomMin((m) => Math.max(10, m - 5))}>
              -
            </button>
            <span className="m-num" style={{ fontSize: 38, fontWeight: 800, minWidth: 100, textAlign: 'center' }}>
              {customMin}p
            </span>
            <button type="button" className="m-icon-btn m-glass" style={{ width: 48, height: 48, fontSize: 20, fontWeight: 800 }} onClick={() => setCustomMin((m) => Math.min(120, m + 5))}>
              +
            </button>
          </div>
          <button
            type="button"
            className="m-btn m-btn--primary"
            onClick={() => {
              applyPreset(customMin, suggestBreak(customMin));
              setSheet(null);
            }}
          >
            Áp dụng {customMin} phút
          </button>
        </div>
      </BottomSheet>

      {/* Sound Sheet */}
      <BottomSheet open={sheet === 'sound'} onClose={() => setSheet(null)} label="Âm thanh nền">
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Âm thanh nền</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {SOUNDS.map((s) => (
              <button
                key={s.id || 'off'}
                type="button"
                className={`m-btn${sound === s.id ? ' m-btn--primary' : ' m-glass'}`}
                style={{ borderRadius: 16 }}
                onClick={() => pickSound(s.id)}
              >
                {s.long}
              </button>
            ))}
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'rgba(255,255,255,0.7)', marginBottom: 6 }}>
              <span>Âm lượng</span>
              <span className="m-num">{Math.round(vol * 100)}%</span>
            </div>
            <input type="range" min={10} max={100} value={Math.round(vol * 100)} onChange={(e) => changeVol(+e.target.value / 100)} style={{ width: '100%', accentColor: '#FFD27A' }} aria-label="Âm lượng" />
          </div>
        </div>
      </BottomSheet>

      {/* Today Focus Log Sheet */}
      <BottomSheet open={sheet === 'log'} onClose={() => setSheet(null)} label="Phiên hôm nay">
        <div className="m-sheet-body" style={{ maxHeight: '62dvh' }}>
          <div className="m-sheet-head">
            <h3>Hôm nay · {fmtDuration(todayStats.total)}</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="m-fc-pips" style={{ gridTemplateColumns: `repeat(${dots.count}, 1fr)`, flex: '0 0 110px' }}>
              {Array.from({ length: dots.count }, (_, i) => (
                <i key={i} className={'m-fc-pip' + (i < dots.filled ? ' on' : i === activePip ? ' now' : '')} />
              ))}
            </span>
            <span style={{ fontSize: 12, color: 'rgba(226,234,248,0.78)' }}>
              {todayStats.total >= goalMin ? 'Đã đạt mục tiêu hôm nay!' : `Còn ${fmtDuration(goalMin - todayStats.total)} chạm mục tiêu`}
            </span>
          </div>
          {todayStats.list.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.64)' }}>Chưa có phiên nào hôm nay.</p>
          ) : (
            todayStats.list.map((s) => (
              <div key={s.id} className="m-card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                <span className="m-trunc" style={{ flex: 1, marginRight: 8 }}>
                  {s.title} <small style={{ color: 'rgba(255,255,255,0.5)' }}>· {fmtClock(s.start)}</small>
                </span>
                <b className="m-num">{fmtDuration(s.minutes)}</b>
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      {/* Distraction Capture Sheet */}
      <BottomSheet open={sheet === 'capture'} onClose={() => setSheet(null)} label="Ghi nhanh vào Hộp việc" initialFocus={captureInput}>
        <div className="m-sheet-body">
          <div className="m-sheet-head">
            <h3>Ghi nhanh việc khác</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng">
              <MIcon name="x" size={17} />
            </button>
          </div>
          <input
            ref={captureInput}
            className="m-input"
            value={captureDraft}
            onChange={(e) => setCaptureDraft(e.target.value)}
            placeholder="Ghi ra để quay lại tập trung tiếp..."
            aria-label="Việc thoáng qua"
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setSheet(null)}>
              Đóng
            </button>
            <button
              type="button"
              className="m-btn m-btn--primary"
              style={{ flex: 2 }}
              disabled={!captureDraft.trim()}
              onClick={() => {
                if (captureTask(captureDraft)) {
                  setCaptureDraft('');
                  setSheet(null);
                }
              }}
            >
              Gửi vào Hộp việc
            </button>
          </div>
        </div>
      </BottomSheet>
    </>
  );
}
