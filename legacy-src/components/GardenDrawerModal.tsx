import { useEffect, useRef, useState } from 'react';
import type { AmbientSound, AppState } from '../types';
import { Ic } from './IconSprite';

export type DrawerTab = 'collection' | 'settings';
type SettingsSection = 'general' | 'ai' | 'data';

export function GardenDrawerModal({
  open,
  onClose,
  state,
  onUpdateProfile,
  onToggleTheme,
  onToggleNotifications,
  onExportIcs,
  onExportJson,
  onImportJson,
  onResetDemo,
  onRevisitLanding,
  onRestartOnboarding,
}: {
  open: boolean;
  initialTab: DrawerTab;
  onClose: () => void;
  state: AppState;
  onUpdateProfile: (
    patch: Partial<
      Pick<AppState, 'name' | 'goalMins' | 'skyMode' | 'bellEnabled' | 'ambientSound' | 'geminiApiKey'>
    >
  ) => void;
  onToggleTheme: () => void;
  onToggleNotifications: () => void;
  onExportIcs: () => void;
  onExportJson: () => void;
  onImportJson: (text: string) => void;
  onResetDemo: () => void;
  onRevisitLanding: () => void;
  onRestartOnboarding: () => void;
}) {
  const [sec, setSec] = useState<SettingsSection>('general');
  const [nameDraft, setNameDraft] = useState(state.name);
  const [apiKeyDraft, setApiKeyDraft] = useState(state.geminiApiKey || '');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) setSec('general');
  }, [open]);

  useEffect(() => {
    setNameDraft(state.name);
  }, [state.name]);

  useEffect(() => {
    setApiKeyDraft(state.geminiApiKey || '');
  }, [state.geminiApiKey]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasGemini = Boolean(state.geminiApiKey && state.geminiApiKey.trim().length > 10);

  return (
    <div
      className="gdrawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt Nhịp"
      onClick={onClose}
    >
      <div className="stg-modal" onClick={(e) => e.stopPropagation()}>
        {/* LEFT MINI SETTINGS RAIL */}
        <aside className="stg-rail">
          <div className="stg-rail-title">
            <Ic name="sliders" />
            <b>Cài đặt</b>
          </div>

          <nav className="stg-nav">
            <button
              type="button"
              className={`stg-nav-btn ${sec === 'general' ? 'on' : ''}`}
              onClick={() => setSec('general')}
            >
              <span className="sb-ic sky">
                <Ic name="sun" />
              </span>
              <span>Chung &amp; Tập trung</span>
            </button>
            <button
              type="button"
              className={`stg-nav-btn ${sec === 'ai' ? 'on' : ''}`}
              onClick={() => setSec('ai')}
            >
              <span className="sb-ic indigo">
                <Ic name="sparkles" />
              </span>
              <span>Trợ lý AI</span>
              {hasGemini && <i className="stg-dot-on" title="Đã kết nối Gemini" />}
            </button>
            <button
              type="button"
              className={`stg-nav-btn ${sec === 'data' ? 'on' : ''}`}
              onClick={() => setSec('data')}
            >
              <span className="sb-ic emerald">
                <Ic name="download" />
              </span>
              <span>Dữ liệu &amp; Lịch</span>
            </button>
          </nav>

          <div className="stg-rail-foot">
            <span>Nhịp · Local-first PWA</span>
            <small>Dữ liệu lưu riêng tư trên máy bạn</small>
          </div>
        </aside>

        {/* RIGHT SETTINGS CONTENT PANE */}
        <div className="stg-pane">
          <div className="stg-pane-head">
            <h3>
              {sec === 'general'
                ? 'Chung & Tập trung'
                : sec === 'ai'
                  ? 'Trợ lý AI (Gemini BYOK)'
                  : 'Dữ liệu & Lịch ngoài'}
            </h3>
            <button type="button" className="drawer-close" onClick={onClose} aria-label="Đóng cài đặt">
              <Ic name="x" />
            </button>
          </div>

          <div className="stg-pane-body">
            {sec === 'general' && (
              <>
                {/* VISUAL THEME CARDS */}
                <div className="stg-block">
                  <label className="stg-lbl">Giao diện hiển thị</label>
                  <div className="stg-theme-grid">
                    <button
                      type="button"
                      className={`stg-theme-card ${state.theme === 'light' ? 'on' : ''}`}
                      onClick={() => state.theme !== 'light' && onToggleTheme()}
                    >
                      <div className="stg-th-prev light">
                        <span className="p-rail" />
                        <span className="p-main">
                          <i className="p-bar" />
                          <i className="p-line" />
                          <i className="p-line short" />
                        </span>
                      </div>
                      <div className="stg-th-meta">
                        <b>Studio Sáng</b>
                        {state.theme === 'light' && <Ic name="check" />}
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`stg-theme-card ${state.theme === 'dark' ? 'on' : ''}`}
                      onClick={() => state.theme !== 'dark' && onToggleTheme()}
                    >
                      <div className="stg-th-prev dark">
                        <span className="p-rail" />
                        <span className="p-main">
                          <i className="p-bar" />
                          <i className="p-line" />
                          <i className="p-line short" />
                        </span>
                      </div>
                      <div className="stg-th-meta">
                        <b>Đêm Obsidian</b>
                        {state.theme === 'dark' && <Ic name="check" />}
                      </div>
                    </button>
                  </div>
                </div>

                {/* NAME + GOAL */}
                <div className="stg-row">
                  <div className="stg-row-info">
                    <b>Tên hiển thị</b>
                    <span>Hiển thị ở góc trên Sidebar</span>
                  </div>
                  <form
                    className="stg-inline-inp"
                    onSubmit={(e) => {
                      e.preventDefault();
                      onUpdateProfile({ name: nameDraft.trim() || 'bạn' });
                    }}
                  >
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      maxLength={24}
                      placeholder="Tên của bạn..."
                    />
                    <button type="submit">Lưu</button>
                  </form>
                </div>

                <div className="stg-row">
                  <div className="stg-row-info">
                    <b>Mục tiêu tập trung mỗi ngày</b>
                    <span>Ngưỡng để cột Tuần này nở hoa</span>
                  </div>
                  <div className="stg-seg tnum">
                    {[45, 60, 90].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={state.goalMins === m ? 'on' : ''}
                        onClick={() => onUpdateProfile({ goalMins: m })}
                      >
                        {m}p
                      </button>
                    ))}
                  </div>
                </div>

                <div className="stg-row">
                  <div className="stg-row-info">
                    <b>Âm thanh nền Phòng Zen</b>
                    <span>Phát nhẹ khi chạy đồng hồ Pomodoro</span>
                  </div>
                  <div className="stg-seg">
                    {(
                      [
                        ['off', 'Im lặng'],
                        ['rain', 'Mưa rơi'],
                        ['wind', 'Gió đồng'],
                      ] as Array<[AmbientSound, string]>
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        className={state.ambientSound === val ? 'on' : ''}
                        onClick={() => onUpdateProfile({ ambientSound: val })}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* TOGGLE SWITCHES */}
                <div className="stg-row">
                  <div className="stg-row-info">
                    <b>Chuông báo hết phiên Pomodoro</b>
                    <span>Tiếng chuông nhẹ khi hoàn tất phiên tập trung</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={state.bellEnabled}
                    className={`stg-switch ${state.bellEnabled ? 'on' : ''}`}
                    onClick={() => onUpdateProfile({ bellEnabled: !state.bellEnabled })}
                  >
                    <i />
                  </button>
                </div>

                <div className="stg-row">
                  <div className="stg-row-info">
                    <b>Thông báo trình duyệt</b>
                    <span>Nhắc trước giờ làm 5 phút &amp; khi xong Pomodoro</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(state.notificationsEnabled)}
                    className={`stg-switch ${state.notificationsEnabled ? 'on' : ''}`}
                    onClick={onToggleNotifications}
                  >
                    <i />
                  </button>
                </div>
              </>
            )}

            {sec === 'ai' && (
              <>
                <div className={`stg-ai-status ${hasGemini ? 'connected' : ''}`}>
                  <span className="stg-ai-ic">
                    <Ic name="sparkles" />
                  </span>
                  <div>
                    <b>{hasGemini ? 'Đã kết nối Gemini 2.5 Flash' : 'Đang dùng AI cục bộ miễn phí (Offline)'}</b>
                    <p>
                      {hasGemini
                        ? 'Các tính năng chia nhỏ công việc & nhận xét Khép ngày đang dùng trực tiếp Gemini API Key cá nhân của bạn.'
                        : 'Mọi tính năng thông minh hoạt động 100% không cần key. Dán Gemini API Key cá nhân nếu bạn muốn câu trả lời sâu hơn.'}
                    </p>
                  </div>
                </div>

                <div className="stg-block">
                  <label className="stg-lbl" htmlFor="gemini-key-inp">
                    Gemini API Key cá nhân (lưu cục bộ trên trình duyệt)
                  </label>
                  <form
                    className="stg-key-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      onUpdateProfile({ geminiApiKey: apiKeyDraft.trim() });
                    }}
                  >
                    <input
                      id="gemini-key-inp"
                      type="password"
                      value={apiKeyDraft}
                      onChange={(e) => setApiKeyDraft(e.target.value)}
                      placeholder="AIzaSy... (bỏ trống để dùng chế độ cục bộ)"
                      autoComplete="off"
                    />
                    <button type="submit" className="qa-submit">
                      Lưu Key
                    </button>
                    {hasGemini && (
                      <button
                        type="button"
                        className="qa-cancel"
                        onClick={() => {
                          setApiKeyDraft('');
                          onUpdateProfile({ geminiApiKey: '' });
                        }}
                      >
                        Gỡ
                      </button>
                    )}
                  </form>
                </div>

                <div className="stg-ai-feats">
                  <div className="stg-af-item">
                    <span className="sb-ic indigo">
                      <Ic name="list" />
                    </span>
                    <div>
                      <b>Chia nhỏ bước con</b>
                      <small>Tách 1 việc lớn thành 3–4 bước hành động ngay trong Chi tiết việc</small>
                    </div>
                  </div>
                  <div className="stg-af-item">
                    <span className="sb-ic sky">
                      <Ic name="cal" />
                    </span>
                    <div>
                      <b>Xếp lịch thông minh (Ctrl+K)</b>
                      <small>Tự dàn đều giờ làm ưu tiên &amp; đẩy Hộp việc vào giờ trống</small>
                    </div>
                  </div>
                  <div className="stg-af-item">
                    <span className="sb-ic rose">
                      <Ic name="moon" />
                    </span>
                    <div>
                      <b>Nhận xét Khép ngày</b>
                      <small>Đọc dữ liệu tập trung &amp; thói quen để gợi ý nhịp độ ngày mai</small>
                    </div>
                  </div>
                </div>
              </>
            )}

            {sec === 'data' && (
              <>
                <div className="stg-data-grid">
                  <button type="button" className="stg-data-tile" onClick={onExportIcs}>
                    <span className="sb-ic sky">
                      <Ic name="cal" />
                    </span>
                    <b>Xuất lịch Google (.ics)</b>
                    <small>Mở trực tiếp trên Google / Apple Calendar</small>
                  </button>

                  <button type="button" className="stg-data-tile" onClick={onExportJson}>
                    <span className="sb-ic emerald">
                      <Ic name="download" />
                    </span>
                    <b>Tải bản sao lưu (.json)</b>
                    <small>Lưu toàn bộ việc, thói quen &amp; nhật ký</small>
                  </button>

                  <button type="button" className="stg-data-tile" onClick={() => fileRef.current?.click()}>
                    <span className="sb-ic amber">
                      <Ic name="upload" />
                    </span>
                    <b>Khôi phục từ JSON</b>
                    <small>Nhập lại dữ liệu từ thiết bị khác</small>
                  </button>

                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/json,.json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') onImportJson(reader.result);
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="stg-links-list">
                  <button
                    type="button"
                    className="stg-link-row"
                    onClick={() => {
                      onClose();
                      onRevisitLanding();
                    }}
                  >
                    <span>Xem lại Trang giới thiệu Nhịp</span>
                    <Ic name="r" />
                  </button>
                  <button
                    type="button"
                    className="stg-link-row"
                    onClick={() => {
                      onClose();
                      onRestartOnboarding();
                    }}
                  >
                    <span>Chạy lại hướng dẫn thiết lập ban đầu</span>
                    <Ic name="r" />
                  </button>
                  <button type="button" className="stg-link-row danger" onClick={onResetDemo}>
                    <span>Khôi phục dữ liệu mẫu mặc định</span>
                    <Ic name="reset" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
