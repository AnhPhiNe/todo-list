import { useState } from 'react';
import type { Task } from '../types';
import {
  addDays,
  dateKey,
  fmtDur,
  getTodayDate,
  PRIO_ORD,
  WD_FULL,
} from '../utils/dates';
import { Ic } from '../components/IconSprite';

export function UpcomingView({
  tasksByDate,
  onToggleTaskOnDate,
  onAddTaskOnDate,
  onMoveTaskToNextDay,
  onOpenDayInTasks,
}: {
  tasksByDate: Record<string, Task[]>;
  onToggleTaskOnDate: (dk: string, taskId: number) => void;
  onAddTaskOnDate: (dk: string, text: string) => void;
  onMoveTaskToNextDay: (fromDk: string, toDk: string, taskId: number) => void;
  onOpenDayInTasks: (offset: number) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const td = getTodayDate();

  const days = [0, 1, 2, 3, 4, 5, 6].map((off) => {
    const d = addDays(td, off);
    const dk = dateKey(d);
    const nextDk = dateKey(addDays(td, off + 1));
    const list = [...(tasksByDate[dk] || [])].sort(
      (a, b) => a.time.localeCompare(b.time) || PRIO_ORD[a.prio] - PRIO_ORD[b.prio]
    );
    const done = list.filter((t) => t.done).length;
    const totalMins = list.reduce((sum, t) => sum + (t.duration || 30), 0);
    const title = off === 0 ? 'Hôm nay' : off === 1 ? 'Ngày mai' : WD_FULL[d.getDay()];
    return {
      off,
      dk,
      nextDk,
      title,
      dayNum: d.getDate(),
      monthNum: d.getMonth() + 1,
      list,
      done,
      totalMins,
    };
  });

  const todayCol = days[0];
  const nextSixDays = days.slice(1);
  const totalUpcomingTasks = days.reduce((s, d) => s + d.list.filter((t) => !t.done).length, 0);
  const busiestDay = [...days].sort((a, b) => b.totalMins - a.totalMins)[0];

  const renderDayCard = (day: (typeof days)[number], isHero = false) => {
    const loadState = day.totalMins >= 210 ? 'heavy' : day.totalMins >= 90 ? 'balanced' : 'light';
    const loadPct = Math.min(100, Math.round((day.totalMins / 270) * 100));
    const maxVisible = isHero ? 8 : 4;
    const isExp = Boolean(expandedDays[day.dk]);
    const visibleTasks = isExp ? day.list : day.list.slice(0, maxVisible);
    const hiddenCount = day.list.length - visibleTasks.length;

    return (
      <div key={day.dk} className={`upc-col upc-v2 ${isHero ? 'is-today-hero' : ''}`}>
        {/* VISUAL CALENDAR-STYLE HEADER WITH BIG DATE NUMBER + CAPACITY BAR */}
        <div className="upc-col-head">
          <div className="upc-cal-date">
            <span className="upc-big-num tnum">{day.dayNum}</span>
            <div className="upc-cal-txt">
              <div className="upc-day-title">
                {isHero && <span className="upc-today-dot" aria-hidden="true" />}
                <b>{day.title}</b>
                <small className="tnum">Thg {day.monthNum}</small>
              </div>
              <div className="upc-day-meta tnum">
                <span>
                  {day.done}/{day.list.length} việc
                </span>
                {day.totalMins > 0 && <span>· {fmtDur(day.totalMins)}</span>}
              </div>
            </div>
          </div>

          {day.off <= 3 && (
            <button
              type="button"
              className="upc-open-btn"
              onClick={() => onOpenDayInTasks(day.off)}
              title={`Mở chi tiết lịch ${day.title}`}
            >
              <Ic name="r" />
            </button>
          )}
        </div>

        {/* VISUAL WORKLOAD CAPACITY HAIRLINE (INSTANT SCANNABILITY) */}
        <div className="upc-cap-track" title={`Mật độ công việc: ${fmtDur(day.totalMins)}`}>
          <i className={`upc-cap-fill ${loadState}`} style={{ width: `${day.list.length ? Math.max(12, loadPct) : 0}%` }} />
        </div>

        {/* COMPACT SINGLE-LINE TIME-CHIP TASKS (NO WALL OF WRAPPED TEXT OR UGLY SCROLLBARS) */}
        <div className="upc-col-list upc-list-clean">
          {visibleTasks.length > 0 ? (
            <>
              {visibleTasks.map((t) => (
                <div
                  key={t.id}
                  className={`upc-chip-row ${t.done ? 'done' : ''} ${t.prio === 'high' && !t.done ? 'hi' : ''}`}
                  title={`${t.time} (${t.duration || 30}p) · ${t.text}`}
                >
                  <button
                    type="button"
                    className="upc-chk"
                    onClick={() => onToggleTaskOnDate(day.dk, t.id)}
                    aria-label={t.done ? 'Mở lại việc' : 'Đánh dấu hoàn thành'}
                  >
                    {t.done && <Ic name="check" />}
                  </button>
                  <span className="upc-chip-time tnum">{t.time}</span>
                  <span className="upc-chip-txt">{t.text}</span>
                  {!t.done && day.off < 6 && (
                    <button
                      type="button"
                      className="upc-push-btn"
                      onClick={() => onMoveTaskToNextDay(day.dk, day.nextDk, t.id)}
                      title="Dời việc này sang ngày kế tiếp"
                      aria-label="Dời sang ngày kế tiếp"
                    >
                      <Ic name="arrow-r" />
                    </button>
                  )}
                </div>
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="upc-more-btn tnum"
                  onClick={() => setExpandedDays((prev) => ({ ...prev, [day.dk]: true }))}
                >
                  +{hiddenCount} việc khác
                </button>
              )}
              {isExp && day.list.length > maxVisible && (
                <button
                  type="button"
                  className="upc-more-btn"
                  onClick={() => setExpandedDays((prev) => ({ ...prev, [day.dk]: false }))}
                >
                  Thu gọn
                </button>
              )}
            </>
          ) : (
            <div className="upc-empty-calm">
              <span className="upc-empty-dot" />
              <span>Trống lịch</span>
            </div>
          )}
        </div>

        <form
          className="upc-col-add"
          onSubmit={(e) => {
            e.preventDefault();
            const val = (drafts[day.dk] || '').trim();
            if (!val) return;
            onAddTaskOnDate(day.dk, val);
            setDrafts((prev) => ({ ...prev, [day.dk]: '' }));
          }}
        >
          <Ic name="plus" />
          <input
            type="text"
            value={drafts[day.dk] || ''}
            onChange={(e) => setDrafts((prev) => ({ ...prev, [day.dk]: e.target.value }))}
            placeholder="Thêm nhanh..."
            maxLength={90}
          />
        </form>
      </div>
    );
  };

  return (
    <section className="sec-view fade-in" aria-label="Lịch 7 ngày tới">
      <div className="sec-h">
        <div>
          <h2>Lịch 7 ngày tới</h2>
          <p>Nhìn nhanh mật độ từng ngày qua thanh tải lượng — bấm vào việc để tick hoặc dời sang ngày kế tiếp</p>
        </div>

        <div className="upc-summary-pills tnum">
          <span className="upc-sum-pill">
            <Ic name="cal" /> <b>{totalUpcomingTasks}</b> việc tuần tới
          </span>
          {busiestDay && busiestDay.totalMins > 0 && (
            <span className="upc-sum-pill">
              Đông nhất: <b>{busiestDay.title}</b> · {fmtDur(busiestDay.totalMins)}
            </span>
          )}
        </div>
      </div>

      <div className="upc-focus-layout">
        <div className="upc-today-wrap">{renderDayCard(todayCol, true)}</div>
        <div className="upc-six-grid">{nextSixDays.map((day) => renderDayCard(day, false))}</div>
      </div>
    </section>
  );
}
