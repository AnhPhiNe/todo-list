import { useEffect } from 'react';
import type { AmbientSound, Task } from '../types';
import { fmtClock, fmtDur } from '../utils/dates';
import { ZenBloomSvg } from './BotanicalArt';
import { Ic } from './IconSprite';

export function ZenFocusOverlay({
  open,
  onClose,
  focusTask,
  timerMin,
  timerSec,
  timerOn,
  todayFocusMins,
  ambientSound,
  onToggleTimer,
  onSetPreset,
  onResetTimer,
  onLogNow,
  onCompleteFocusTask,
  onChangeAmbient,
}: {
  open: boolean;
  onClose: () => void;
  focusTask: Task | null;
  timerMin: number;
  timerSec: number;
  timerOn: boolean;
  todayFocusMins: number;
  ambientSound: AmbientSound;
  onToggleTimer: () => void;
  onSetPreset: (m: number) => void;
  onResetTimer: () => void;
  onLogNow: () => void;
  onCompleteFocusTask: (id: number) => void;
  onChangeAmbient: (s: AmbientSound) => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalSec = timerMin * 60;
  const elapsedSec = Math.max(0, totalSec - timerSec);
  const progress = totalSec > 0 ? Math.min(1, elapsedSec / totalSec) : 0;

  // Circular SVG Focus Halo geometry (276×276 viewBox)
  const ringR = 124;
  const ringCirc = 2 * Math.PI * ringR;
  const visualProg = progress > 0 ? Math.max(0.02, progress) : 0;
  const ringOff = ringCirc * (1 - visualProg);

  return (
    <div
      className={`zen-v2-backdrop ${timerOn ? 'running' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Phòng Tập trung Zen"
      onClick={onClose}
    >
      <div className="zen-v2-card" onClick={(e) => e.stopPropagation()}>
        {/* AMBIENT AURORA GLOW BEHIND FOCUS RING */}
        <div className={`zen-v2-aura ${timerOn ? 'on' : ''}`} aria-hidden="true" />

        {/* TOP BAR */}
        <div className="zen-v2-top">
          <div className="zen-v2-pill tnum">
            <i className={`zen-v2-dot ${timerOn ? 'live' : ''}`} />
            <span>Phòng Tập trung Zen</span>
            <em>· Hôm nay {fmtDur(todayFocusMins)}</em>
          </div>
          <button type="button" className="zen-v2-close" onClick={onClose} aria-label="Đóng Phòng Zen">
            <Ic name="x" />
          </button>
        </div>

        {/* CENTER CHAMBER */}
        <div className="zen-v2-center">
          {/* ACTIVE FOCUS TASK */}
          <div className="zen-v2-task">
            <h2>{focusTask ? focusTask.text : 'Phiên tập trung tự do — tĩnh tâm & đi sâu'}</h2>
            {focusTask?.note && <p>{focusTask.note}</p>}
          </div>

          {/* HERO FOCUS HALO RING WITH LIVING BLOOM INSIDE */}
          <div className="zen-v2-halo-wrap">
            <svg className="zen-v2-ring" viewBox="0 0 276 276" aria-hidden="true">
              <defs>
                <linearGradient id="zenHaloGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={progress >= 0.99 ? '#34d399' : '#3b82f6'} />
                  <stop offset="100%" stopColor={progress >= 0.99 ? '#10b981' : '#38bdf8'} />
                </linearGradient>
              </defs>
              {/* Subtle outer tick glow */}
              <circle
                cx="138"
                cy="138"
                r={ringR}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="7"
              />
              <circle
                className="zen-v2-ring-arc"
                cx="138"
                cy="138"
                r={ringR}
                fill="none"
                stroke="url(#zenHaloGrad)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCirc.toFixed(2)}
                strokeDashoffset={ringOff.toFixed(2)}
                transform="rotate(-90 138 138)"
              />
            </svg>

            <div className="zen-v2-halo-inner">
              <div className="zen-v2-flower">
                <ZenBloomSvg progress={progress} />
              </div>
              <div className={`zen-v2-clock tnum ${timerOn ? 'run' : ''}`}>{fmtClock(timerSec)}</div>
              <span className="zen-v2-status tnum">
                {progress >= 0.99
                  ? 'Hoa đã nở trọn vẹn!'
                  : elapsedSec > 0
                    ? `Đang nở hoa · ${Math.round(progress * 100)}%`
                    : 'Bấm Bắt đầu để nuôi hoa nở'}
              </span>
            </div>
          </div>

          {/* DURATION PRESETS */}
          <div className="zen-v2-presets">
            {[15, 25, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                className={`zen-v2-preset tnum ${timerMin === m ? 'on' : ''}`}
                onClick={() => onSetPreset(m)}
              >
                {m} phút
              </button>
            ))}
          </div>

          {/* STUDIO PRIMARY & SECONDARY CONTROLS */}
          <div className="zen-v2-acts">
            <button
              type="button"
              className={`zen-v2-main-btn ${timerOn ? 'running' : ''}`}
              onClick={onToggleTimer}
            >
              <Ic name={timerOn ? 'pause' : 'play'} />
              {timerOn ? 'Tạm dừng' : elapsedSec > 0 ? 'Tiếp tục tập trung' : 'Bắt đầu tập trung'}
            </button>

            {elapsedSec >= 60 && (
              <button type="button" className="zen-v2-ghost-btn" onClick={onLogNow}>
                + Lưu {Math.round(elapsedSec / 60)}p
              </button>
            )}

            {(elapsedSec > 0 || timerOn) && (
              <button
                type="button"
                className="zen-v2-ico-btn"
                onClick={onResetTimer}
                title="Đặt lại đồng hồ"
                aria-label="Đặt lại đồng hồ"
              >
                <Ic name="reset" />
              </button>
            )}

            {focusTask && !focusTask.done && (
              <button
                type="button"
                className="zen-v2-done-btn"
                onClick={() => {
                  onCompleteFocusTask(focusTask.id);
                  onClose();
                }}
              >
                <Ic name="check" />
                Hoàn thành việc này
              </button>
            )}
          </div>
        </div>

        {/* FROSTED SOUND DOCK FOOTER */}
        <div className="zen-v2-foot">
          <div className="zen-v2-sound">
            <span className="zen-v2-sound-lbl">
              <Ic name={ambientSound === 'off' ? 'volume-x' : 'volume'} />
              Âm thanh nền
            </span>
            <div className="zen-v2-sound-seg">
              {(
                [
                  { id: 'off', label: 'Im lặng' },
                  { id: 'rain', label: 'Mưa nhẹ' },
                  { id: 'wind', label: 'Gió đồng' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={ambientSound === opt.id ? 'on' : ''}
                  onClick={() => onChangeAmbient(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <span className="zen-v2-esc">
            <kbd>Esc</kbd> để thu gọn · đồng hồ vẫn chạy ở thanh bên
          </span>
        </div>
      </div>
    </div>
  );
}
