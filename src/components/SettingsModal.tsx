import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isRealEnter } from '../lib/keys';
import { notifyOf } from '../lib/reminders';
import { today } from '../lib/time';
import { SYNC_LABEL, trialQuotaLabel, useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { appDataSchema, type AppData } from '../store/types';
import { workspaceAccount } from '../store/workspace';
import { DeleteAccount, PrivacyNote } from './AccountPrivacy';
import { FocusGoalPicker, fmtGoalLong } from './FocusGoalPicker';
import { GoogleCalendarSettings } from './GoogleCalendarSettings';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { MemorySection } from './MemorySection';
import { NotifySettings } from './NotifySettings';
import { SupportSection } from './SupportSection';
import { SyncActions } from './SyncActions';
import { useDialogFocus } from './useDialogFocus';

function NameField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    const trimmed = v.trim();
    if (trimmed === value) {
      if (v !== value) setV(value);
      return;
    }
    const next = trimmed.slice(0, 20);
    if (next !== value) onSave(next);
    else setV(value);
  };
  return (
    <label className="settings-field">
      <b>Tên gọi</b>
      <input
        type="text"
        maxLength={20}
        value={v}
        placeholder="Để trống cũng được"
        autoComplete="nickname"
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (isRealEnter(e)) e.currentTarget.blur();
        }}
      />
    </label>
  );
}

export function SettingsHeader({ onClose }: { onClose: () => void }) {
  return (
    <header className="settings-head">
      <h2>Cài đặt</h2>
      <button type="button" className="settings-close" onClick={onClose} aria-label="Đóng">
        <Icon name="x" size={20} />
      </button>
    </header>
  );
}

export function SettingsStatus() {
  const toast = useStore((s) => s.toast);
  const undo = useStore((s) => s.undo);
  if (!toast) return null;
  return (
    <footer className="settings-status">
      <span role="status">{toast.message}</span>
      {toast.undoable && <button type="button" onClick={undo}>Hoàn tác</button>}
    </footer>
  );
}

interface SettingsGroupProps {
  title: string;
  summary?: string;
  icon: IconName;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

function SettingsGroup({ title, summary, icon, open, onToggle, children }: SettingsGroupProps) {
  const id = useId();
  return (
    <section className="settings-group">
      <h3>
        <button
          type="button"
          className="settings-group-toggle"
          aria-labelledby={`${id}-title`}
          aria-describedby={summary ? `${id}-summary` : undefined}
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
        >
          <Icon name={icon} size={19} />
          <span className="settings-group-title">
            <b id={`${id}-title`}>{title}</b>
            {summary && <span id={`${id}-summary`}>{summary}</span>}
          </span>
          <Icon name="chevR" size={16} />
        </button>
      </h3>
      <div className="settings-panel" id={id} hidden={!open}>
        {open && children}
      </div>
    </section>
  );
}

type Panel = 'account' | 'personal' | 'notifications' | 'memory' | 'data' | 'support';

interface BackupPreview {
  account: string | null;
  name: string;
  data: AppData;
}

export function SettingsContent({
  variant,
  onClose,
  plans,
}: {
  variant: 'desktop' | 'mobile';
  onClose: () => void;
  plans?: ReactNode;
}) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const resetDemo = useStore((s) => s.resetDemoUndoable);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const syncState = useAuth((s) => s.syncState);
  const openAuth = useAuth((s) => s.openAuthModal);
  const signOut = useAuth((s) => s.signOut);
  const [panel, setPanel] = useState<Panel | null>(() => syncState === 'conflict' || syncState === 'error' ? 'account' : null);
  const [signingOut, setSigningOut] = useState(false);
  const [confirm, setConfirm] = useState<'clear' | 'reset' | null>(null);
  const [backup, setBackup] = useState<BackupPreview | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const importRequest = useRef(0);
  const backupHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => { importRequest.current += 1; }, []);
  useEffect(() => {
    if (backup) backupHeading.current?.focus();
  }, [backup]);
  const mobile = variant === 'mobile';
  const btn = mobile ? 'm-btn' : 'b sm';
  const primary = mobile ? 'm-btn m-btn--primary' : 'b sm w';
  const goal = data.settings.focusGoalMinutes;
  const notify = notifyOf(data);
  const accountName = user ? profile?.displayName || user.email || 'Tài khoản Google' : undefined;

  const cancelImport = () => {
    importRequest.current += 1;
    setBackup(null);
  };

  const group = (key: Panel) => ({
    open: panel === key,
    onToggle: () => {
      setConfirm(null);
      cancelImport();
      setPanel((current) => current === key ? null : key);
    },
  });

  const exportSnapshot = (snapshot: AppData, suffix = '') => {
    const blob = new Blob([JSON.stringify({ app: 'nhip', version: 1, data: snapshot }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nhip-sao-luu${suffix}-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    say('Đã tải bản sao lưu về máy.');
  };
  const exportData = () => exportSnapshot(data);

  const inspectBackup = async (f: File | undefined) => {
    if (!f) return;
    const request = ++importRequest.current;
    setBackup(null);
    const account = workspaceAccount();
    try {
      const json = JSON.parse(await f.text()) as { data?: unknown };
      if (account !== workspaceAccount() || request !== importRequest.current) return;
      const parsed = appDataSchema.safeParse(json.data ?? json);
      if (!parsed.success) {
        say('Tệp này không phải bản sao lưu của Nhịp.');
        return;
      }
      setBackup({ account, name: f.name, data: parsed.data });
    } catch {
      if (account === workspaceAccount() && request === importRequest.current) say('Không đọc được tệp này.');
    }
  };

  const restoreBackup = (preview: BackupPreview) => {
    if (preview.account !== workspaceAccount()) {
      cancelImport();
      say('Tài khoản đã thay đổi. Hãy chọn lại tệp sao lưu.');
      return;
    }
    change('Đã nhập dữ liệu từ bản sao lưu', () => preview.data);
    onClose();
  };

  const reset = (mode: 'clear' | 'reset') => {
    if (confirm !== mode) {
      setConfirm(mode);
      return;
    }
    if (mode === 'clear') change('Đã xóa dữ liệu đã lưu', (d) => ({ ...emptyData(), settings: d.settings }));
    else resetDemo();
    onClose();
  };

  return (
    <div className={`settings-body settings-body--${variant}`}>
      <SettingsGroup
        title="Tài khoản & đồng bộ"
        summary={accountName ? `${accountName} · ${SYNC_LABEL[syncState]}` : 'Đang dùng trên trình duyệt này'}
        icon="cloud"
        {...group('account')}
      >
        {user ? (
          <>
            <div className="settings-account">
              <p>{trialQuotaLabel(profile)}</p>
              <button type="button" className={btn} disabled={signingOut} aria-busy={signingOut} onClick={async () => {
                setSigningOut(true);
                try {
                  if (!(await signOut())) say('Chưa đăng xuất được. Bạn thử lại nhé.');
                } finally {
                  setSigningOut(false);
                }
              }}>
                {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
              </button>
            </div>
            {plans}
          </>
        ) : (
          <div className="settings-account">
            <p>Đăng nhập để đồng bộ trên các thiết bị.</p>
            <button type="button" className={primary} onClick={() => { onClose(); openAuth(); }}>
              Đăng nhập Google
            </button>
          </div>
        )}
        <SyncActions buttonClass={btn} exportData={exportData} exportRemote={(snapshot) => exportSnapshot(snapshot, '-dong-bo')} />
        <GoogleCalendarSettings buttonClass={btn} />
      </SettingsGroup>

      <SettingsGroup title="Cá nhân" summary={`Tập trung ${fmtGoalLong(goal)} mỗi ngày`} icon="leaf" {...group('personal')}>
        <NameField value={data.settings.displayName ?? ''} onSave={(name) =>
          change(name ? `Đã đặt tên gọi là ${name}` : 'Đã xóa tên gọi', (d) => ({ ...d, settings: { ...d.settings, displayName: name || undefined } }))
        } />
        <div className="settings-field">
          <b>Mục tiêu tập trung mỗi ngày</b>
          <FocusGoalPicker variant={variant} value={goal} onChange={(minutes) =>
            change(`Đã đổi mục tiêu tập trung thành ${fmtGoalLong(minutes)} mỗi ngày`, (d) => ({
              ...d, settings: { ...d.settings, focusGoalMinutes: minutes },
            }))
          } />
        </div>
      </SettingsGroup>

      <SettingsGroup title="Thông báo" summary={notify.enabled ? 'Đang bật' : 'Đang tắt'} icon="bell" {...group('notifications')}>
        <NotifySettings variant={variant} />
      </SettingsGroup>

      <SettingsGroup
        title="Nhịp nhớ gì về bạn"
        summary={data.memories.length ? `${data.memories.length} điều đã nhớ` : 'Chưa có điều đã nhớ'}
        icon="spark"
        {...group('memory')}
      >
        <MemorySection showTitle={false} />
      </SettingsGroup>

      <SettingsGroup title="Dữ liệu & Quyền riêng tư" summary="Sao lưu, nhập tệp và đặt lại" icon="inbox" {...group('data')}>
        <div className="settings-field">
          <b>Sao lưu</b>
          <p>Tải tệp JSON hoặc dùng bản sao lưu để thay dữ liệu hiện tại.</p>
          <div className="settings-actions">
            <button type="button" className={btn} onClick={exportData}>Tải bản sao</button>
            <button type="button" className={btn} onClick={() => file.current?.click()}>Nhập từ tệp</button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => {
              const selected = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              void inspectBackup(selected);
            }} />
          </div>
          {backup && (
            <section className="settings-import-preview" aria-label="Xem trước bản sao lưu">
              <h4 tabIndex={-1} ref={backupHeading}>Xem trước bản sao lưu</h4>
              <p className="settings-import-name">{backup.name}</p>
              <p>{user
                ? 'Tệp này sẽ thay dữ liệu đang lưu của tài khoản. Thay đổi sẽ cập nhật trên các thiết bị khi đồng bộ.'
                : 'Tệp này sẽ thay dữ liệu hiện tại trong trình duyệt này.'}</p>
              <table>
                <thead><tr><th scope="col">Dữ liệu</th><th scope="col">Hiện tại</th><th scope="col">Trong tệp</th></tr></thead>
                <tbody>
                  {([
                    ['Việc', data.tasks.length, backup.data.tasks.length],
                    ['Chuỗi lặp', data.taskSeries?.length ?? 0, backup.data.taskSeries?.length ?? 0],
                    ['Thói quen', data.habits.length, backup.data.habits.length],
                    ['Mục tiêu', data.goals.length, backup.data.goals.length],
                    ['Trang nhật ký', data.journal.length, backup.data.journal.length],
                    ['Phiên tập trung', data.focus.length, backup.data.focus.length],
                    ['Nhãn', data.labels.length, backup.data.labels.length],
                    ['Trí nhớ', data.memories.length, backup.data.memories.length],
                  ] as const).map(([label, current, incoming]) => (
                    <tr key={label}><th scope="row">{label}</th><td>{current}</td><td>{incoming}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="settings-actions">
                <button type="button" className={btn} onClick={cancelImport}>Hủy nhập</button>
                <button type="button" className={primary} onClick={() => restoreBackup(backup)}>Thay dữ liệu</button>
              </div>
            </section>
          )}
        </div>
        <div className="settings-field">
          <b>Làm mới dữ liệu</b>
          <p>{user ? 'Thay đổi đồng bộ sang các thiết bị. Có thể hoàn tác.' : 'Có thể hoàn tác sau khi làm mới.'}</p>
          {confirm ? (
            <>
              <p role="status">{confirm === 'clear' ? 'Xóa dữ liệu để bắt đầu lại?' : 'Thay dữ liệu hiện tại bằng dữ liệu mẫu?'}</p>
              <div className="settings-actions">
                <button type="button" className={btn} autoFocus onClick={() => setConfirm(null)}>Hủy</button>
                <button type="button" className={btn} onClick={() => reset(confirm)}>
                  {confirm === 'clear' ? 'Xóa dữ liệu' : 'Thay bằng dữ liệu mẫu'}
                </button>
              </div>
            </>
          ) : (
            <div className="settings-actions">
              <button type="button" className={btn} onClick={() => reset('clear')}>Trang trắng</button>
              <button type="button" className={btn} onClick={() => reset('reset')}>Đặt lại mẫu</button>
            </div>
          )}
        </div>
        <PrivacyNote />
        <DeleteAccount buttonClass={btn} onDone={onClose} />
      </SettingsGroup>

      <SettingsGroup title="Hỗ trợ" icon="chat" {...group('support')}>
        <SupportSection variant={variant} showHeading={false} showFeedback onBeforeOpen={onClose} />
      </SettingsGroup>
    </div>
  );
}

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useDialogFocus(open, onClose);
  if (!open) return null;
  return (
    <div className="nscrim show" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialog} className="nmod settings-shell" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Cài đặt">
        <SettingsHeader onClose={onClose} />
        <SettingsContent variant="desktop" onClose={onClose} />
        <SettingsStatus />
      </div>
    </div>
  );
}
