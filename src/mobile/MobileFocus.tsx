import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PRESETS,
  canExtend,
  dayStats,
  extendRun,
  fmtTimer,
  focusChoices,
  fractionLeft,
  goalDots,
  isPaused,
  labelOfTitle,
  leftSeconds,
  parseFocusParams,
  pauseRun,
  resumeRun,
  startRun,
  suggestBreak,
  type FocusRun,
} from '../lib/focus';
import { useJustChanged } from '../lib/feedback';
import { fmtClock, fmtDuration, fmtDurationShort } from '../lib/time';
import { useClock } from '../lib/useClock';
import { Dial } from '../pages/focus/Dial';
import { SOUNDS, setVolume, startSound, stopAllAudio, stopSound, type Sound } from '../pages/focus/audio';
import { RUN_EVENT, captureTask, loadPrefs, loadRun, savePrefs, saveRun, stopRun } from '../store/focus';
import { useStore } from '../store/store';
import { BottomSheet } from './BottomSheet';
import { MIcon } from './MobileIcons';


export function MobileFocus() {
  const [sp] = useSearchParams();
  const { today } = useClock();

  const data = useStore((s) => s.data);
  const labelsById = new Map(data.labels.map((l) => [l.id, l]));

  const initialPrefs = loadPrefs();
  const [work, setWork] = useState(initialPrefs.work);
  const [brk, setBrk] = useState(initialPrefs.brk);
  const [customMin, setCustomMin] = useState(35);

  const [run, setRun] = useState<FocusRun | null>(() => loadRun());
  const [, setTick] = useState(0);

  const [taskTitle, setTaskTitle] = useState(() => parseFocusParams(sp).title || '');
  const [taskLabelId, setTaskLabelId] = useState(() => parseFocusParams(sp).labelId || data.labels[0]?.id || 'canhan');

  const [sound, setSound] = useState<Sound>('');
  const [vol, setVol] = useState(0.65);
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

  // Chỉ vẽ lại khi đang đếm ngược. Hết giờ (ghi phiên, chuông) do useFocusWatcher ở khung chung xử lý,
  // trang chỉ theo trạng thái đã lưu qua RUN_EVENT, giống FocusPage.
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

  useEffect(() => {
    return () => stopAllAudio();
  }, []);

  const pickSound = (next: Sound) => {
    setSound(next);
    if (next) startSound(next, vol);
    else stopSound();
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
  // hết giờ một phiên làm việc đủ thời lượng: vòng sáng tỏa một lần
  const burstOn = useJustChanged(Boolean(run?.ended) && !isBreak, 800) && Boolean(run?.ended) && !isBreak;
  const secsLeft = run ? leftSeconds(run, nowMs) : work * 60;
  const frac = run ? (run.ended ? 0 : fractionLeft(run, nowMs)) : 1;
  const paused = run ? isPaused(run) : false;

  const beginWork = (minutes = work, breakMin = brk) => {
    const next = startRun({ phase: 'work', minutes, title: displayTitle, labelId: displayLabelId, work: minutes, brk: breakMin }, Date.now());
    saveRun(next);
    setRun(next);
  };

  const beginBreak = () => {
    if (!run) return;
    const bMin = Math.max(1, run.brk || suggestBreak(run.work));
    const next = startRun({ phase: 'break', minutes: bMin, title: run.title, labelId: run.labelId, work: run.work, brk: bMin }, Date.now());
    saveRun(next);
    setRun(next);
  };

  const applyPreset = (w: number, b: number) => {
    setWork(w);
    setBrk(b);
    savePrefs({ work: w, brk: b });
  };

  const activeWork = run ? run.work : work;
  const isCustom = !PRESETS.some((p) => p.work === activeWork);

  let statusLabel = 'Sẵn sàng';
  if (run?.ended) statusLabel = isBreak ? 'Hết giờ nghỉ' : 'Xong phiên!';
  else if (run && paused) statusLabel = 'Đang tạm dừng';
  else if (run) statusLabel = isBreak ? 'Đang nghỉ ngơi' : 'Đang tập trung';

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

      <div className="m-no-sb" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehaviorY: 'contain', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '4px 16px calc(max(10px, env(safe-area-inset-bottom)) + 78px)' }}>
        <button
          type="button"
          onClick={() => setSheet('pick')}
          disabled={Boolean(run && !run.ended)}
          style={{ width: '100%', height: 44, padding: '0 16px', borderRadius: 999, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', gap: 10, opacity: zen ? 0.45 : 1 }}
        >
          <span style={{ width: 10, height: 10, borderRadius: 999, background: displayColor, flexShrink: 0 }} />
          <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.72)', flexShrink: 0 }}>Việc:</span>
          <span className="m-trunc" style={{ flex: 1, textAlign: 'left', fontSize: 13.5, fontWeight: 700 }}>{displayTitle}</span>
          <MIcon name="chevD" size={15} style={{ color: 'rgba(255,255,255,0.6)' }} />
        </button>

        {/* Center Dial & Session Dots */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div className="m-focus-dial-wrap">
            <Dial frac={frac} brk={isBreak} />
            {burstOn && <i className="m-ring-burst" aria-hidden="true" />}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 24px' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: isBreak ? '#9BF0C6' : '#FFE4A6' }}>
                {statusLabel}
              </span>
              <span className="m-num m-display m-focus-time" role="timer" aria-live="off">
                {fmtTimer(secsLeft)}
              </span>
              <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>
                Nhịp {run ? run.work : work}p làm · {run ? run.brk : brk}p nghỉ
              </span>
            </div>
          </div>

          <button type="button" className="m-btn m-glass" style={{ padding: '0 16px', opacity: zen ? 0.4 : 1 }} onClick={() => setSheet('log')}>
            <span style={{ display: 'inline-flex', gap: 5 }}>
              {Array.from({ length: Math.min(6, dots.count) }, (_, i) => (
                <i key={i} style={{ width: 9, height: 9, borderRadius: 999, background: i < dots.filled ? '#FFD27A' : 'rgba(255,255,255,0.2)' }} />
              ))}
            </span>
            <span className="m-num" style={{ color: 'rgba(255,255,255,0.82)', fontSize: 12 }}>
              {dots.filled}/{dots.count} phiên hôm nay
            </span>
          </button>
        </div>

        {/* Bottom Controls */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!run && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, padding: 4, borderRadius: 999, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.1)' }}>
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
          )}

          {!run ? (
            <button type="button" className="m-btn m-btn--primary m-btn--tall" style={{ borderRadius: 999, fontSize: 15, boxShadow: '0 14px 28px rgba(0,0,0,0.4)' }} onClick={() => beginWork()}>
              <MIcon name="play" size={14} /> Bắt đầu phiên
            </button>
          ) : run.ended ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button type="button" className="m-btn m-btn--mint m-btn--tall" style={{ borderRadius: 999 }} onClick={isBreak ? () => beginWork(run.work, run.brk) : beginBreak}>
                {isBreak ? `Làm tiếp ${run.work}p` : `Nghỉ ${run.brk}p`}
              </button>
              <button type="button" className="m-btn m-btn--tall m-glass" style={{ borderRadius: 999 }} onClick={() => { saveRun(null); setRun(null); }}>
                Xong
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 8 }}>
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
                className="m-btn m-btn--coral m-btn--tall"
                style={{ borderRadius: 999 }}
                onClick={() => {
                  stopRun(run, Date.now());
                  setRun(null);
                }}
              >
                Kết thúc
              </button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, opacity: zen ? 0.35 : 1 }}>
            <button type="button" className="m-btn m-glass" style={{ borderRadius: 16 }} onClick={() => setSheet('sound')}>
              <MIcon name="music" size={15} />
              <span>Âm nền: {SOUNDS.find((s) => s.id === sound)?.label ?? 'Tắt'}</span>
            </button>
            <button type="button" className="m-btn m-glass" style={{ borderRadius: 16 }} onClick={() => setSheet('capture')}>
              <MIcon name="inbox" size={15} />
              <span>Ghi nhanh việc khác</span>
            </button>
          </div>
        </div>
      </div>

      {/* Task Picker Sheet */}
      <BottomSheet open={sheet === 'pick'} onClose={() => setSheet(null)} label="Chọn việc để tập trung">
        <div className="m-sheet-body" style={{ maxHeight: '62dvh' }}>
          <div className="m-sheet-head">
            <h3>Chọn việc để tập trung</h3>
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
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
                <span className="m-trunc" style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>{t.title}</span>
                <span className="m-num" style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)' }}>{fmtDuration(t.duration)}</span>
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
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, padding: '8px 0' }}>
            <button type="button" className="m-icon-btn m-glass" style={{ width: 48, height: 48, fontSize: 20, fontWeight: 800 }} onClick={() => setCustomMin((m) => Math.max(10, m - 5))}>-</button>
            <span className="m-num" style={{ fontSize: 38, fontWeight: 800, minWidth: 100, textAlign: 'center' }}>{customMin}p</span>
            <button type="button" className="m-icon-btn m-glass" style={{ width: 48, height: 48, fontSize: 20, fontWeight: 800 }} onClick={() => setCustomMin((m) => Math.min(120, m + 5))}>+</button>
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
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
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
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {Array.from({ length: dots.count }, (_, i) => (
              <span key={i} style={{ width: 11, height: 11, borderRadius: 999, background: i < dots.filled ? '#FFD27A' : 'rgba(255,255,255,0.16)' }} />
            ))}
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.68)', marginLeft: 4 }}>
              {todayStats.total >= goalMin ? 'Đã đạt mục tiêu hôm nay!' : `Còn ${fmtDuration(goalMin - todayStats.total)} chạm mục tiêu`}
            </span>
          </div>
          {todayStats.list.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>Chưa có phiên nào hôm nay.</p>
          ) : (
            todayStats.list.map((s) => (
              <div key={s.id} className="m-card" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                <span className="m-trunc" style={{ flex: 1, marginRight: 8 }}>{s.title} <small style={{ color: 'rgba(255,255,255,0.5)' }}>· {fmtClock(s.start)}</small></span>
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
            <button type="button" className="m-icon-btn" onClick={() => setSheet(null)} aria-label="Đóng"><MIcon name="x" size={17} /></button>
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
            <button type="button" className="m-btn" style={{ flex: 1 }} onClick={() => setSheet(null)}>Đóng</button>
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
