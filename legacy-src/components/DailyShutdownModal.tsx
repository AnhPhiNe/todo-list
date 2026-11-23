import { useEffect, useState } from 'react';
import type { AppState, DailyReflection } from '../types';
import { generateGardenCoachInsight } from '../utils/aiAndCalendar';
import { fmtDur, getTodayKey } from '../utils/dates';
import { Ic, type IconName } from './IconSprite';

export function DailyShutdownModal({
  open,
  onClose,
  state,
  onMoveUndoneToTomorrow,
  onSaveReflection,
}: {
  open: boolean;
  onClose: () => void;
  state: AppState;
  onMoveUndoneToTomorrow: () => void;
  onSaveReflection: (reflection: DailyReflection) => void;
}) {
  const tk = getTodayKey();
  const existing = state.reflections?.[tk];
  const [mood, setMood] = useState<DailyReflection['mood']>(existing?.mood || 'calm');
  const [note, setNote] = useState(existing?.note || '');
  const [coachText, setCoachText] = useState('');
  const [coachGemini, setCoachGemini] = useState(false);
  const [loadingCoach, setLoadingCoach] = useState(false);
  const [movedTomorrow, setMovedTomorrow] = useState(false);

  const todayTasks = state.tasksByDate[tk] || [];
  const doneTasks = todayTasks.filter((t) => t.done);
  const undoneTasks = todayTasks.filter((t) => !t.done);
  const habitsDone = state.habits.filter((h) => h.log[tk] || h.freezeLog?.[tk]).length;
  const focusToday = state.focusLog[tk] || 0;

  useEffect(() => {
    if (!open) return;
    setMood(existing?.mood || 'calm');
    setNote(existing?.note || '');
    setMovedTomorrow(false);
    let cancelled = false;
    setLoadingCoach(true);
    generateGardenCoachInsight(state).then((res) => {
      if (!cancelled) {
        setCoachText(res.text);
        setCoachGemini(res.usedGemini);
        setLoadingCoach(false);
      }
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  const moods: Array<{ k: DailyReflection['mood']; lbl: string; sub: string; icon: IconName; tone: string }> = [
    { k: 'sunny', lbl: 'Trọn vẹn & vui', sub: 'Năng lượng tốt', icon: 'sun', tone: 'amber' },
    { k: 'calm', lbl: 'Bình tĩnh, đều nhịp', sub: 'Ổn định, nhẹ đầu', icon: 'sprout', tone: 'emerald' },
    { k: 'tired', lbl: 'Hơi mệt, cần nghỉ', sub: 'Ngủ sớm nạp lại', icon: 'moon', tone: 'cobalt' },
  ];

  return (
    <div
      className="gdrawer-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nghi thức Khép ngày"
    >
      <div className="sd-v2-sheet" onClick={(e) => e.stopPropagation()}>
        {/* MIDNIGHT TWILIGHT HEADER WITH INTEGRATED GLASS KPI STRIP */}
        <div className="sd-v2-hero">
          <div className="sd-v2-top">
            <div>
              <span className="sd-v2-kicker">
                <Ic name="moon" /> NGHI THỨC KHÉP NGÀY · 30 GIÂY
              </span>
              <h2>Khép lại hôm nay thật nhẹ nhàng</h2>
            </div>
            <button type="button" className="sd-v2-close" onClick={onClose} aria-label="Đóng">
              <Ic name="x" />
            </button>
          </div>

          <div className="sd-v2-kpis tnum">
            <div className="sd-v2-kpi">
              <span className="sd-v2-kpi-ic emerald">
                <Ic name="check" />
              </span>
              <div>
                <b>
                  {doneTasks.length}/{todayTasks.length}
                </b>
                <span>Việc làm</span>
              </div>
            </div>
            <div className="sd-v2-kpi">
              <span className="sd-v2-kpi-ic sky">
                <Ic name="sprout" />
              </span>
              <div>
                <b>
                  {habitsDone}/{state.habits.length}
                </b>
                <span>Thói quen</span>
              </div>
            </div>
            <div className="sd-v2-kpi">
              <span className="sd-v2-kpi-ic amber">
                <Ic name="clock" />
              </span>
              <div>
                <b>{fmtDur(focusToday)}</b>
                <span>Tập trung sâu</span>
              </div>
            </div>
          </div>
        </div>

        <div className="sd-v2-body">
          {/* STUDIO COBALT AI REFLECTION */}
          <div className="sd-v2-ai">
            <span className="sd-v2-ai-ic">
              <Ic name="sparkles" />
            </span>
            <div className="sd-v2-ai-txt">
              <b>{coachGemini ? 'Nhận xét từ Gemini AI' : 'Gợi ý từ Nhịp'}</b>
              <p>{loadingCoach ? 'Đang tổng hợp nhịp độ hôm nay của bạn...' : coachText}</p>
            </div>
          </div>

          {/* COMPACT SINGLE-ROW ROLLOVER STRIP */}
          {undoneTasks.length > 0 && !movedTomorrow && (
            <div className="sd-v2-roll">
              <div className="sd-v2-roll-txt">
                <b>Còn {undoneTasks.length} việc chưa hoàn thành</b>
                <small>
                  {undoneTasks
                    .slice(0, 2)
                    .map((t) => t.text)
                    .join(' · ')}
                  {undoneTasks.length > 2 ? ` (+${undoneTasks.length - 2})` : ''}
                </small>
              </div>
              <button
                type="button"
                className="sd-v2-move-btn"
                onClick={() => {
                  onMoveUndoneToTomorrow();
                  setMovedTomorrow(true);
                }}
              >
                Dời sang mai <Ic name="arrow-r" />
              </button>
            </div>
          )}

          {movedTomorrow && (
            <div className="sd-v2-moved-ok">
              <Ic name="check" /> Đã dời gọn các việc dang dở sang lịch Ngày mai — tối nay hoàn toàn thảnh thơi!
            </div>
          )}

          {/* VISUAL 3-CARD MOOD SELECTOR + COMPACT NOTE */}
          <div className="sd-v2-reflect">
            <span className="sd-v2-lbl">Cảm giác cuối ngày của bạn</span>
            <div className="sd-v2-moods">
              {moods.map((m) => (
                <button
                  key={m.k}
                  type="button"
                  className={`sd-v2-mood ${mood === m.k ? 'on' : ''}`}
                  onClick={() => setMood(m.k)}
                >
                  <span className={`sd-v2-mood-ic ${m.tone}`}>
                    <Ic name={m.icon} />
                  </span>
                  <b>{m.lbl}</b>
                  <small>{m.sub}</small>
                </button>
              ))}
            </div>

            <textarea
              className="sd-v2-textarea"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi lại 1 điều bạn thấy hài lòng hoặc biết ơn hôm nay (tùy chọn)..."
              maxLength={220}
            />
          </div>
        </div>

        {/* CLEAN FOOTER */}
        <div className="sd-v2-foot">
          <button type="button" className="edit-cancel" onClick={onClose}>
            Để sau
          </button>
          <button
            type="button"
            className="sd-v2-submit"
            onClick={() => {
              onSaveReflection({
                mood,
                note: note.trim(),
                closedAt: new Date().toISOString(),
              });
              onClose();
            }}
          >
            <Ic name="check" /> Hoàn tất khép ngày
          </button>
        </div>
      </div>
    </div>
  );
}
