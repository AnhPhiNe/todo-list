import type { ReactNode } from 'react';
import type { ThemeMode, ToastState, WorkspaceSection } from '../types';
import { fmtClock, fmtDur } from '../utils/dates';
import type { DrawerTab } from './GardenDrawerModal';
import { Ic } from './IconSprite';

export function AppShell({
  activeSection,
  onSelectSection,
  onOpenDrawer,
  onOpenCmdK,
  onOpenShutdown,
  userName,
  todayPct,
  todayFocusMins,
  inboxCount,
  upcomingCount,
  journalCount,
  tasksDone,
  tasksTotal,
  habitsDone,
  habitsTotal,
  theme,
  onToggleTheme,
  timerSec,
  timerOn,
  onOpenZen,
  toast,
  onUndo,
  children,
}: {
  activeSection: WorkspaceSection;
  onSelectSection: (sectionId: WorkspaceSection) => void;
  onOpenDrawer: (tab: DrawerTab) => void;
  onOpenCmdK: () => void;
  onOpenShutdown: () => void;
  userName: string;
  todayPct: number;
  todayFocusMins: number;
  inboxCount: number;
  upcomingCount: number;
  journalCount: number;
  tasksDone: number;
  tasksTotal: number;
  habitsDone: number;
  habitsTotal: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  timerSec: number;
  timerOn: boolean;
  onOpenZen: () => void;
  toast: ToastState;
  onUndo: () => void;
  children: ReactNode;
}) {
  const ringR = 17;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOff = (ringCirc * (1 - todayPct / 100)).toFixed(1);

  return (
    <div className="app-shell">
      {/* STUDIO ALABASTER & MULTI-ACCENT SIDEBAR (THINGS 3 × AMIE × LINEAR CRAFT) */}
      <aside className="app-sidebar studio-sidebar" aria-label="Thanh điều hướng chính">
        {/* TOP BRAND + THEME TOGGLE */}
        <div className="sb-top">
          <button
            type="button"
            className="sb-brand"
            onClick={() => onSelectSection('sec-tasks')}
            title="Về Việc hôm nay"
          >
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="16" fill="#059669" />
              <path d="M16 26V15" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M16 16c0-4-3-6-8-6 0 4 3 6 8 6zM16 18c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#fde047" />
            </svg>
            <div className="sb-brand-txt">
              <b>Nhịp</b>
              <span>Bàn làm việc của {userName || 'bạn'}</span>
            </div>
          </button>

          <button
            type="button"
            className="sb-icon-btn"
            onClick={onToggleTheme}
            aria-label="Đổi giao diện Sáng / Tối"
            title={theme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
          >
            <Ic name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>

        {/* QUICK SEARCH & AI COMMAND PALETTE TRIGGER */}
        <button
          type="button"
          className="sb-search-btn"
          onClick={onOpenCmdK}
          title="Tìm việc, tưới thói quen & lệnh thông minh AI (Ctrl + K)"
        >
          <Ic name="search" />
          <span>Tìm nhanh, lệnh AI...</span>
          <kbd>Ctrl K</kbd>
        </button>

        {/* GROUP 1: TASK MANAGEMENT */}
        <div className="sb-group-lbl">Công việc</div>
        <nav className="sb-nav" aria-label="Quản lý công việc">
          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-inbox' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-inbox')}
          >
            <span className="sb-ic sky">
              <Ic name="inbox" />
            </span>
            <span className="sb-nav-lbl">Hộp việc</span>
            {inboxCount > 0 && <em className="sb-nav-cnt tnum">{inboxCount}</em>}
          </button>

          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-tasks' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-tasks')}
          >
            <span className="sb-ic coral">
              <Ic name="list" />
            </span>
            <span className="sb-nav-lbl">Việc hôm nay</span>
            <em className="sb-nav-cnt tnum">
              {tasksDone}/{tasksTotal}
            </em>
          </button>

          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-upcoming' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-upcoming')}
          >
            <span className="sb-ic indigo">
              <Ic name="cal" />
            </span>
            <span className="sb-nav-lbl">Lịch 7 ngày</span>
            {upcomingCount > 0 && <em className="sb-nav-cnt tnum">{upcomingCount}</em>}
          </button>
        </nav>

        {/* GROUP 2: HABITS, INSIGHTS & JOURNAL */}
        <div className="sb-group-lbl">Thói quen &amp; Tổng kết</div>
        <nav className="sb-nav" aria-label="Thói quen và tổng kết">
          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-habits' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-habits')}
          >
            <span className="sb-ic emerald">
              <Ic name="sprout" />
            </span>
            <span className="sb-nav-lbl">Nhà kính</span>
            <em className="sb-nav-cnt tnum">
              {habitsDone}/{habitsTotal}
            </em>
          </button>

          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-week' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-week')}
          >
            <span className="sb-ic amber">
              <Ic name="chart" />
            </span>
            <span className="sb-nav-lbl">Tuần này</span>
          </button>

          <button
            type="button"
            className={`sb-nav-item ${activeSection === 'sec-journal' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-journal')}
          >
            <span className="sb-ic rose">
              <Ic name="book" />
            </span>
            <span className="sb-nav-lbl">Nhật ký &amp; Hoa</span>
            {journalCount > 0 && <em className="sb-nav-cnt tnum">{journalCount}</em>}
          </button>
        </nav>

        {/* GROUP 3: FOCUS & RITUALS */}
        <div className="sb-group-lbl">Tập trung</div>
        <div className="sb-quick-acts">
          <button
            type="button"
            className={`sb-zen-btn ${timerOn ? 'running' : ''}`}
            onClick={onOpenZen}
            title="Mở phòng tập trung Zen toàn màn hình"
          >
            <span className="sb-ic indigo">
              <Ic name={timerOn ? 'pause' : 'play'} />
            </span>
            <div className="sb-zen-txt">
              <b>Phòng Zen</b>
              <small className="tnum">
                {timerOn ? `Đang chạy · ${fmtClock(timerSec)}` : `Sẵn sàng · ${fmtClock(timerSec)}`}
              </small>
            </div>
            <Ic name="maximize" className="sb-zen-ext" />
          </button>

          <button
            type="button"
            className="sb-shutdown-btn"
            onClick={onOpenShutdown}
            title="Tổng kết ngày, lời khuyên AI & dời việc dang dở sang ngày mai"
          >
            <span className="sb-ic violet">
              <Ic name="moon" />
            </span>
            <span>Khép ngày &amp; Gợi ý AI</span>
          </button>
        </div>

        {/* COMPACT LIVE DAILY PULSE + SETTINGS FOOTER */}
        <div className="sb-bottom-stack">
          <button
            type="button"
            className="sb-pulse-card"
            onClick={() => onSelectSection('sec-week')}
            title="Xem chi tiết thống kê tuần"
          >
            <div className="sb-pulse-ring">
              <svg viewBox="0 0 42 42" aria-hidden="true">
                <circle cx="21" cy="21" r={ringR} fill="none" stroke="var(--line2)" strokeWidth="3.8" />
                <circle
                  cx="21"
                  cy="21"
                  r={ringR}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc.toFixed(1)}
                  strokeDashoffset={ringOff}
                />
              </svg>
              <b className="tnum">{todayPct}%</b>
            </div>
            <div className="sb-pulse-txt tnum">
              <strong>Nhịp hôm nay</strong>
              <span>Tập trung {fmtDur(todayFocusMins)}</span>
            </div>
          </button>

          <button
            type="button"
            className="sb-settings-row"
            onClick={() => onOpenDrawer('settings')}
            title="Cài đặt cá nhân, Thông báo, Gemini AI, Xuất .ics & Sao lưu JSON"
          >
            <Ic name="sliders" />
            <span>Cài đặt, AI &amp; Sao lưu</span>
          </button>
        </div>
      </aside>

      {/* MOBILE COMPACT TOP BAR (SHOWN ONLY ON <= 860px) */}
      <header className="mobile-top-bar">
        <button type="button" className="brand" onClick={() => onSelectSection('sec-tasks')}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="16" fill="#2fa865" />
            <path d="M16 26V15" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M16 16c0-4-3-6-8-6 0 4 3 6 8 6zM16 18c0-3 2-5 8-5 0 3-2 5-8 5z" fill="#ffc233" />
          </svg>
          <span>Nhịp</span>
        </button>

        <div className="mtb-acts">
          <button type="button" className="rbtn" onClick={onOpenCmdK} aria-label="Tìm kiếm">
            <Ic name="search" />
          </button>
          <button
            type="button"
            className={`ws-zen-pill ${timerOn ? 'running' : ''}`}
            onClick={onOpenZen}
            aria-label="Phòng tập trung Zen"
          >
            <Ic name="maximize" />
            <span className="tnum">{fmtClock(timerSec)}</span>
          </button>
          <button
            type="button"
            className={`rbtn ${activeSection === 'sec-journal' ? 'on' : ''}`}
            onClick={() => onSelectSection('sec-journal')}
            aria-label="Nhật ký và Thành tựu"
          >
            <Ic name="book" />
          </button>
          <button type="button" className="rbtn" onClick={() => onOpenDrawer('settings')} aria-label="Cài đặt">
            <Ic name="sliders" />
          </button>
          <button type="button" className="rbtn" onClick={onToggleTheme} aria-label="Sáng / Tối">
            <Ic name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>

      {/* MAIN SINGLE-VIEW WORKSPACE CANVAS */}
      <main className="app-main">
        <div className="app-main-inner">{children}</div>
      </main>

      {/* MOBILE BOTTOM NAVIGATION BAR (<= 860px) — 5 PRIMARY VIEWS */}
      <nav className="mobile-bottom-nav nav-5" aria-label="Điều hướng điện thoại">
        <button
          type="button"
          className={activeSection === 'sec-inbox' ? 'on' : ''}
          onClick={() => onSelectSection('sec-inbox')}
        >
          <Ic name="inbox" />
          <span>Hộp{inboxCount > 0 ? ` (${inboxCount})` : ''}</span>
        </button>
        <button
          type="button"
          className={activeSection === 'sec-tasks' ? 'on' : ''}
          onClick={() => onSelectSection('sec-tasks')}
        >
          <Ic name="list" />
          <span>Việc</span>
        </button>
        <button
          type="button"
          className={activeSection === 'sec-upcoming' ? 'on' : ''}
          onClick={() => onSelectSection('sec-upcoming')}
        >
          <Ic name="cal" />
          <span>7 ngày</span>
        </button>
        <button
          type="button"
          className={activeSection === 'sec-habits' ? 'on' : ''}
          onClick={() => onSelectSection('sec-habits')}
        >
          <Ic name="sprout" />
          <span>Nhà kính</span>
        </button>
        <button
          type="button"
          className={activeSection === 'sec-week' ? 'on' : ''}
          onClick={() => onSelectSection('sec-week')}
        >
          <Ic name="chart" />
          <span>Tuần</span>
        </button>
      </nav>

      {/* TOAST + HOÀN TÁC */}
      <div className={`toast ${toast.visible ? 'show' : ''}`} role="status" aria-live="polite">
        <Ic name="sprout" />
        <span>{toast.msg}</span>
        {toast.canUndo && (
          <button type="button" className="t-undo" onClick={onUndo}>
            Hoàn tác
          </button>
        )}
      </div>
    </div>
  );
}
