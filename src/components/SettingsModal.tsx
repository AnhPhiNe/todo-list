import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { today } from '../lib/time';
import { SYNC_LABEL, trialQuotaLabel, useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { appDataSchema } from '../store/types';
import { workspaceAccount } from '../store/workspace';
import { DeleteAccount, PrivacyNote } from './AccountPrivacy';
import { FocusGoalPicker, fmtGoalLong } from './FocusGoalPicker';
import { Icon } from './Icon';
import { MemorySection } from './MemorySection';
import { NotifySettings } from './NotifySettings';
import { SupportSection } from './SupportSection';
import { useDialogFocus } from './useDialogFocus';
import { SyncActions } from './SyncActions';
import { GoogleCalendarSettings } from './GoogleCalendarSettings';

/** Ô "Tên gọi": lưu khi rời ô hoặc nhấn Enter (một lần Hoàn tác cho cả lần sửa). */
function NameField({ value, onSave, className, style }: { value: string; onSave: (v: string) => void; className?: string; style?: CSSProperties }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    const trimmed = v.trim();
    if (trimmed === value) {
      if (v !== value) setV(value);
      return;
    }
    const t = trimmed.slice(0, 20);
    if (t !== value) onSave(t);
    else setV(value);
  };
  return (
    <input
      type="text"
      className={className}
      style={style}
      aria-label="Tên gọi"
      maxLength={20}
      value={v}
      placeholder="Để trống cũng được"
      autoComplete="nickname"
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const resetDemo = useStore((s) => s.resetDemoUndoable);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const syncState = useAuth((s) => s.syncState);
  const openAuth = useAuth((s) => s.openAuthModal);
  const openFeedback = useAuth((s) => s.openFeedbackModal);
  const signOut = useAuth((s) => s.signOut);
  const [signingOut, setSigningOut] = useState(false);
  const [sure, setSure] = useState(false);
  const [clearSure, setClearSure] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const dialog = useDialogFocus(open, onClose);
  useEffect(() => {
    if (!open) {
      setSure(false);
      setClearSure(false);
      setDataOpen(false);
    }
  }, [open]);
  if (!open) return <div className="nscrim" />;

  const goal = data.settings.focusGoalMinutes;

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-sao-luu-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Đã tải bản sao lưu về máy.');
  };

  const importData = async (f: File | undefined) => {
    if (!f) return;
    const account = workspaceAccount();
    try {
      const json = JSON.parse(await f.text()) as { data?: unknown };
      if (account !== workspaceAccount()) return;
      const parsed = appDataSchema.safeParse(json.data ?? json);
      if (!parsed.success) {
        say('Tệp này không phải bản sao lưu của Nhịp, nên mình chưa nhập.');
        return;
      }
      change('Đã nhập dữ liệu từ bản sao lưu. Hoàn tác được bằng Ctrl Z.', () => parsed.data);
      onClose();
    } catch {
      say('Không đọc được tệp này.');
    } finally {
      if (file.current) file.current.value = '';
    }
  };

  return (
    <div
      className="nscrim show"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialog} className="nmod" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Cài đặt">
        <div className="nmod-h">
          <h3>
            <Icon name="gear" />
            Cài đặt
          </h3>
          <button type="button" className="nx" onClick={onClose} aria-label="Đóng">
            <Icon name="x" />
          </button>
        </div>
        <div className="nmod-b" style={{ gap: 10 }}>
          <div className="nset-card">
            <div className="nset-row">
              <div>
                <b>{user ? profile?.displayName || user.email || 'Tài khoản Google' : 'Tài khoản & Đồng bộ'}</b>
                <span>
                  {user
                    ? `${SYNC_LABEL[syncState]} · ${trialQuotaLabel(profile)}`
                    : 'Đăng nhập Google để đồng bộ đa thiết bị và dùng thử Trợ lý Nhịp.'}
                </span>
              </div>
              <div className="nset-acts">
                {user ? (
                  <button
                    type="button"
                    className="b sm"
                    disabled={signingOut}
                    aria-busy={signingOut}
                    onClick={() => {
                      setSigningOut(true);
                      void signOut()
                        .then((ok) => { if (!ok) say('Chưa đăng xuất được. Bạn thử lại nhé.'); })
                        .finally(() => setSigningOut(false));
                    }}
                  >
                    <Icon name="logout" size={14} />
                    {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="b w sm"
                    onClick={() => {
                      onClose();
                      openAuth();
                    }}
                  >
                    <Icon name="login" size={14} />
                    Đăng nhập Google
                  </button>
                )}
              </div>
            </div>
            <SyncActions buttonClass="b sm" exportData={exportData} />
            <GoogleCalendarSettings buttonClass="b sm" />
          </div>

          <div className="nset-card">
            <div className="nset-row" style={{ flexWrap: 'wrap' }}>
              <div>
                <b>Tên gọi</b>
                <span>Nhịp dùng tên này khi chào bạn ở trang Hôm nay.</span>
              </div>
              <NameField value={data.settings.displayName ?? ''} onSave={(t) => change(t ? `Đã đặt tên gọi là ${t}` : 'Đã xóa tên gọi', (d) => ({ ...d, settings: { ...d.settings, displayName: t || undefined } }))} style={{ minHeight: 36, padding: '0 10px', borderRadius: 10, border: '1px solid var(--line2, rgba(255,255,255,.2))', background: 'rgba(255,255,255,.05)', color: 'inherit', font: 'inherit', width: 170 }} />
            </div>
            <div className="nset-div" />
            <div className="nset-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <div>
                <b>Mục tiêu tập trung mỗi ngày</b>
                <span>Dùng để chấm ngày đạt ở Tập trung và Thống kê.</span>
              </div>
              <FocusGoalPicker
                variant="desktop"
                value={goal}
                onChange={(m) => change(`Đã đổi mục tiêu tập trung thành ${fmtGoalLong(m)} mỗi ngày`, (d) => ({ ...d, settings: { ...d.settings, focusGoalMinutes: m } }))}
              />
            </div>
          </div>

          <div className="nset-card">
            <NotifySettings variant="desktop" />
          </div>

          <div className="nset-card">
            <MemorySection />
          </div>

          <div className="nset-card">
            <SupportSection variant="desktop" onBeforeOpen={onClose} />
          </div>

          <div className="nset-card set-disc">
            <button
              type="button"
              className="set-disc-btn"
              aria-expanded={dataOpen}
              onClick={() => {
                setDataOpen((v) => !v);
                setClearSure(false);
                setSure(false);
              }}
            >
              <div className="set-disc-copy">
                <b>Dữ liệu &amp; Quyền riêng tư</b>
                <span>Sao lưu JSON, làm mới dữ liệu, quyền riêng tư{user ? ' và xóa tài khoản' : ''}.</span>
              </div>
              <span className={`set-disc-chev${dataOpen ? ' open' : ''}`} aria-hidden="true">
                <svg className="i" viewBox="0 0 24 24" width="16" height="16">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </button>

            {dataOpen && (
              <div className="set-disc-body">
                <div className="nset-div" />
                <div className="nset-row">
                  <div>
                    <b>Sao lưu dữ liệu</b>
                    <span>Tải về tệp JSON để cất giữ hoặc mang sang máy khác.</span>
                  </div>
                  <div className="nset-acts">
                    <button type="button" className="b sm" onClick={exportData}>
                      Tải về
                    </button>
                    <button type="button" className="b sm" onClick={() => file.current?.click()}>
                      Nhập từ tệp
                    </button>
                    <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void importData(e.target.files?.[0])} />
                  </div>
                </div>
                <div className="nset-div" />
                <div className="nset-row">
                  <div>
                    <b>Làm mới dữ liệu</b>
                    <span>{user ? 'Thay đổi dữ liệu đã lưu của tài khoản sẽ đồng bộ sang các thiết bị. Có thể hoàn tác.' : 'Đưa về trang trắng hoặc dữ liệu mẫu. Có thể hoàn tác.'}</span>
                  </div>
                  <div className="nset-acts">
                    <button
                      type="button"
                      className="b sm"
                      onClick={() => {
                        if (!clearSure) {
                          setClearSure(true);
                          return;
                        }
                        setClearSure(false);
                        change('Đã xóa dữ liệu đã lưu', (d) => ({ ...emptyData(), settings: d.settings }));
                        onClose();
                      }}
                      onBlur={() => setClearSure(false)}
                    >
                      {clearSure ? 'Xác nhận xóa?' : 'Trang trắng'}
                    </button>
                    <button
                      type="button"
                      className="b sm"
                      style={{ color: '#FFB4A4' }}
                      onClick={() => {
                        if (!sure) {
                          setSure(true);
                          return;
                        }
                        setSure(false);
                        resetDemo();
                        onClose();
                      }}
                      onBlur={() => setSure(false)}
                    >
                      {sure ? 'Xác nhận đặt lại?' : 'Dữ liệu mẫu'}
                    </button>
                  </div>
                </div>
                <div className="nset-div" />
                <PrivacyNote />
                <DeleteAccount buttonClass="b sm" onDone={onClose} />
              </div>
            )}
          </div>
        </div>
        <div className="nmod-f">
          <span>{user ? 'Đồng bộ đám mây · riêng tư theo tài khoản' : 'Lưu trên trình duyệt này'}</span>
          <button
            type="button"
            className="nmod-flnk"
            onClick={() => {
              onClose();
              openFeedback();
            }}
          >
            <Icon name="chat" size={13} />
            Góp ý cho Nhịp
          </button>
        </div>
      </div>
    </div>
  );
}
