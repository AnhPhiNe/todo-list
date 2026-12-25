import { TanDi } from '../ui/tanDi';
import { hangBat } from '../lib/hang';
import { batHang } from '../store/focus';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { CANH_LIST, isCanh } from '../lib/canh';
import { toggleSong, useSongOn } from '../lib/tiengSong';
import { downloadBackup } from '../lib/backup';
import { isRealEnter } from '../lib/keys';
import { laApp } from '../lib/laApp';
import { notifyOf } from '../lib/reminders';
import { SYNC_LABEL, trialQuotaLabel, FREE_DAILY_TURNS, useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { goi } from '../store/phong';
import { useStore } from '../store/store';
import { appDataSchema, type AppData } from '../store/types';
import { workspaceAccount } from '../store/workspace';
import { DeleteAccount, PrivacyNote } from './AccountPrivacy';
import { FocusGoalPicker, fmtGoalLong } from './FocusGoalPicker';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { MemorySection } from './MemorySection';
import { NotifySettings } from './NotifySettings';
import { CONTACT_THREADS_URL } from '../lib/plans';
import { SyncActions } from './SyncActions';
import { dong } from './task-form/moi';
import { useDialogFocus } from './useDialogFocus';
import './settings-v2.css';

const BanApp = lazy(() => import('./BanApp'));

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

type Panel = 'account' | 'personal' | 'scene' | 'notifications' | 'memory' | 'data' | 'support';

const NAV: ReadonlyArray<{ key: Panel; label: string; icon: IconName }> = [
  { key: 'account', label: 'Tài khoản', icon: 'cloud' },
  { key: 'personal', label: 'Cá nhân', icon: 'leaf' },
  { key: 'scene', label: 'Cảnh & âm thanh', icon: 'sun' },
  { key: 'notifications', label: 'Thông báo', icon: 'bell' },
  { key: 'memory', label: 'Nhịp nhớ gì', icon: 'spark' },
  { key: 'data', label: 'Dữ liệu', icon: 'inbox' },
  { key: 'support', label: 'Hỗ trợ', icon: 'chat' },
];
/** Điện thoại (23/12): tài khoản là thẻ đầu trang (gộp cả Dữ liệu), cảnh và tiếng sóng chỉnh ngay tại chỗ; Hỗ trợ đã có ở tab Tất cả. */
const MOBILE_NAV: typeof NAV = [
  { key: 'notifications', label: 'Thông báo', icon: 'bell' },
  { key: 'personal', label: 'Tên gọi và mục tiêu', icon: 'leaf' },
  { key: 'memory', label: 'Nhịp nhớ gì', icon: 'spark' },
];

/** Công tắc bật/tắt theo chuẩn form (role="switch"). */
function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`st-sw${on ? ' on' : ''}`} onClick={onChange}><i /></button>;
}

/** Ô Góp ý trong Hỗ trợ: mở trang Góp ý (chỉ khi nằm trong router, như ở app thật). */
function GopYTile({ onBeforeOpen }: { onBeforeOpen: () => void }) {
  const navigate = useNavigate();
  return (
    <button type="button" className="st-tile" onClick={() => { onBeforeOpen(); navigate('/gop-y'); }}>
      <Icon name="chat" size={19} /><span>Góp ý<small>Xem lại góp ý đã gửi</small></span>
    </button>
  );
}

/** Điện thoại: mỗi trang con cao vừa nội dung của nó, bảng co giãn êm khi qua lại thay vì nhảy bậc hay để trống cả mảng. */
function useCaoTrang(trong: RefObject<HTMLElement | null>, trang: string | null) {
  const cao = useRef({ trang, h: 0 });
  useLayoutEffect(() => {
    const bang = trong.current?.closest<HTMLElement>('.m-sheet-surface');
    if (!bang) return;
    const h = bang.offsetHeight;
    if (cao.current.trang !== trang && cao.current.h && Math.abs(cao.current.h - h) > 3) dong(bang, [{ height: `${cao.current.h}px` }, { height: `${h}px` }], { duration: 240 });
    cao.current = { trang, h };
  });
}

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
  const [panel, setPanel] = useState<Panel | null>(() => syncState === 'conflict' || syncState === 'error' || variant === 'desktop' ? 'account' : null);
  const inRouter = useInRouterContext();
  const song = useSongOn();
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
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

  const go = (key: Panel | null) => {
    setConfirm(null);
    cancelImport();
    setPanel(key);
  };
  const canhChon = data.settings.canh ?? 'auto';
  const pickCanh = (v: typeof canhChon) => {
    if (v === canhChon) return;
    change(v === 'auto' ? 'Cảnh nền theo giờ' : `Đổi cảnh: ${CANH_LIST.find((c) => c.key === v)?.ten ?? ''}`, (d) => ({ ...d, settings: { ...d.settings, canh: v } }));
  };
  const flipSong = () => {
    void toggleSong().then((r) => {
      if (r === 'error') say('Không bật được tiếng sóng trên thiết bị này.');
    });
  };
  const summary: Record<Panel, string> = {
    account: accountName ? `${accountName} · ${SYNC_LABEL[syncState]}` : 'Chưa đăng nhập, dữ liệu ở máy này',
    personal: `Tập trung ${fmtGoalLong(goal)} mỗi ngày`,
    scene: `${isCanh(canhChon) ? CANH_LIST.find((c) => c.key === canhChon)?.ten : 'Tự đổi theo giờ'} · Tiếng sóng ${song ? 'bật' : 'tắt'}`,
    notifications: notify.enabled ? 'Đang bật' : 'Đang tắt',
    memory: data.memories.length ? `Đang nhớ ${data.memories.length} điều` : 'Dặn một lần, Nhịp tự xếp đúng ý',
    data: 'Sao lưu, nhập tệp, làm mới',
    support: 'Góp ý, báo lỗi gấp',
  };

  const exportSnapshot = (snapshot: AppData, suffix = '') => {
    downloadBackup(snapshot, suffix);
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

  const signOutNow = async () => {
    setSigningOut(true);
    try {
      if (!(await signOut())) say('Chưa đăng xuất được. Bạn thử lại nhé.');
    } finally {
      setSigningOut(false);
    }
  };

  const sections: Record<Panel, ReactNode> = {
    account: (
      <>
        {user ? (
          <div className="st-me">
            <span className="st-av" aria-hidden="true">
              {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : (accountName || '?').trim().charAt(0).toUpperCase()}
            </span>
            <div className="st-t">
              <b>{accountName}</b>
              {user.email && user.email !== accountName && <small>{user.email}</small>}
              <span className={`st-sync st-sync--${syncState}`}>{SYNC_LABEL[syncState]}</span>
            </div>
          </div>
        ) : (
          <div className="st-me st-me--guest">
            <div className="st-t">
              <b>Chưa đăng nhập</b>
              <small>Đăng nhập để đồng bộ trên các thiết bị.</small>
            </div>
            <button type="button" className="u-btn u-btn--primary" onClick={() => { onClose(); openAuth(); }}>Đăng nhập Google</button>
          </div>
        )}
        {!user && (
          <ul className="st-duoc" aria-label="Đăng nhập rồi bạn có">
            {([
              ['repeat', 'Mở máy nào cũng thấy', 'Việc, lịch, thói quen giống nhau trên điện thoại và máy tính.'],
              ['cloud', 'Đổi máy không mất', 'Bây giờ dữ liệu chỉ nằm trong trình duyệt này.'],
              ['spark', 'Dùng Trợ lý', `Miễn phí ${FREE_DAILY_TURNS} lượt mỗi ngày.`],
              ['user', 'Học cùng bạn và xếp hạng', 'Vào phòng học chung, xem ai chăm nhất tuần.'],
            ] as const).map(([icon, ten, chu]) => (
              <li key={ten}>
                <Icon name={icon} size={20} />
                <span className="st-t"><b>{ten}</b><small>{chu}</small></span>
              </li>
            ))}
          </ul>
        )}
        {user && (
          <div className="st-row">
            <div className="st-t"><b>Trợ lý</b><small>{trialQuotaLabel(profile)}</small></div>
          </div>
        )}
        {plans}
        <SyncActions buttonClass={btn} exportData={exportData} exportRemote={(snapshot) => exportSnapshot(snapshot, '-dong-bo')} />
        {user && (
          <div className="st-tiles st-tiles--top">
            <button type="button" className="st-tile" disabled={signingOut} aria-busy={signingOut} onClick={() => void signOutNow()}>
              <Icon name="logout" size={19} /><span>{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
            </button>
          </div>
        )}
      </>
    ),
    personal: (
      <>
        <NameField value={data.settings.displayName ?? ''} onSave={(name) =>
          change(name ? `Đã đặt tên gọi là ${name}` : 'Đã xóa tên gọi', (d) => ({ ...d, settings: { ...d.settings, displayName: name || undefined } }))
        } />
        <div className="st-grp">
          <h4>Mục tiêu tập trung mỗi ngày</h4>
          <FocusGoalPicker variant={variant} value={goal} onChange={(minutes) =>
            change(`Đã đổi mục tiêu tập trung thành ${fmtGoalLong(minutes)} mỗi ngày`, (d) => ({
              ...d, settings: { ...d.settings, focusGoalMinutes: minutes },
            }))
          } />
          <p className="st-note">Vòng tiến độ ở Tập trung và Nhìn lại tính theo mục tiêu này.</p>
        </div>
        <div className="st-row">
          <div className="st-t"><b>Hiện hạng tập trung</b><small>Huy hiệu và sao ở trang Tập trung, tính từ số giờ bạn đã tập trung.</small></div>
          <Switch on={hangBat(data)} label="Hiện hạng tập trung" onChange={() => batHang(!hangBat(data))} />
        </div>
        {user && <AnhVoiMoiNguoi />}
      </>
    ),
    scene: (
      <>
        <h4 className="st-h4">Cảnh bên hồ</h4>
        <div className="st-scenes" role="group" aria-label="Chọn cảnh">
          {CANH_LIST.map((c) => (
            <button key={c.key} type="button" className="st-scene" aria-pressed={canhChon === c.key} onClick={() => pickCanh(c.key)}>
              <img src={`/ho/${c.key}-900.webp`} alt="" loading="lazy" width={160} height={90} />
              <span>{c.ten}</span>
            </button>
          ))}
        </div>
        <div className="st-row st-row--box">
          <Icon name="clock" size={18} />
          <div className="st-t"><b>Tự đổi theo giờ trong ngày</b></div>
          <Switch on={canhChon === 'auto'} label="Tự đổi cảnh theo giờ" onChange={() => pickCanh(canhChon === 'auto' ? CANH_LIST[0].key : 'auto')} />
        </div>
        <div className="st-grp">
          <h4>Âm thanh</h4>
          <div className="st-row">
            <div className="st-t"><b>Tiếng sóng</b><small>Tiếng nước nhỏ, phát ở mọi trang</small></div>
            <Switch on={song} label="Tiếng sóng" onChange={flipSong} />
          </div>
        </div>
      </>
    ),
    notifications: <NotifySettings variant={variant} />,
    memory: <MemorySection onMo={onClose} />,
    data: (
      <>
        <h4 className="st-h4">Sao lưu</h4>
        <div className="st-tiles">
          <button type="button" className="st-tile" onClick={exportData}><Icon name="download" size={19} /><span>Tải bản sao<small>Tệp JSON về máy</small></span></button>
          <button type="button" className="st-tile" onClick={() => file.current?.click()}><Icon name="upload" size={19} /><span>Nhập từ tệp<small>Xem trước rồi mới thay</small></span></button>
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
              : 'Tệp này sẽ thay dữ liệu hiện tại trong máy này.'}</p>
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
        <div className="st-grp">
          <h4>Làm mới</h4>
          {confirm ? (
            <div className="st-confirm">
              <p role="status">{confirm === 'clear' ? 'Xóa dữ liệu để bắt đầu lại?' : 'Thay dữ liệu hiện tại bằng dữ liệu mẫu?'}</p>
              <div className="st-tiles">
                <button type="button" className="st-tile" autoFocus onClick={() => setConfirm(null)}>Hủy</button>
                <button type="button" className="st-tile st-tile--warn" onClick={() => reset(confirm)}>
                  {confirm === 'clear' ? 'Xóa dữ liệu' : 'Thay bằng dữ liệu mẫu'}
                </button>
              </div>
            </div>
          ) : (
            <div className="st-tiles">
              <button type="button" className="st-tile" onClick={() => reset('clear')}><Icon name="trash" size={19} /><span>Xóa hết để bắt đầu lại<small>Việc, thói quen, mục tiêu, nhật ký</small></span></button>
              <button type="button" className="st-tile" onClick={() => reset('reset')}><Icon name="undo" size={19} /><span>Dùng dữ liệu mẫu<small>Thay dữ liệu hiện tại bằng ví dụ</small></span></button>
            </div>
          )}
          <p className="st-note">{user ? 'Thay đổi đồng bộ sang các thiết bị. Có thể hoàn tác.' : 'Có thể hoàn tác ngay sau khi làm mới.'}</p>
        </div>
        <div className="st-grp">
          <h4>Quyền riêng tư</h4>
          <details className="st-more">
            <summary>Dữ liệu của bạn được lưu thế nào</summary>
            <PrivacyNote className="st-privacy" />
          </details>
          <DeleteAccount buttonClass={`${btn} st-danger`} onDone={onClose} />
        </div>
      </>
    ),
    support: (
      <>
        <div className="st-tiles">
          {inRouter && <GopYTile onBeforeOpen={onClose} />}
          <button type="button" className="st-tile" onClick={() => { onClose(); openUrgentBug(); }}>
            <Icon name="flag" size={19} /><span>Báo lỗi gấp<small>Nhịp xem trong ngày</small></span>
          </button>
          {CONTACT_THREADS_URL && (
            <a className="st-tile" href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">
              <Icon name="link" size={19} /><span>Nhắn qua Threads<small>Trò chuyện trực tiếp</small></span>
            </a>
          )}
        </div>
        {laApp() && <Suspense fallback={null}><BanApp btn={btn} /></Suspense>}
        <ChanTrang />
      </>
    ),
  };

  const current = NAV.find((n) => n.key === panel);
  const than = useRef<HTMLDivElement>(null);
  useCaoTrang(than, panel);

  if (mobile) {
    const mCurrent = current?.key === 'account' ? { ...current, label: 'Tài khoản & dữ liệu' } : (MOBILE_NAV.find((n) => n.key === panel) ?? current);
    const body = (k: Panel) =>
      k === 'account' ? (
        <>
          {sections.account}
          <div className="st-merge" aria-label="Dữ liệu" role="group">{sections.data}</div>
          {laApp() && <Suspense fallback={null}><BanApp btn={btn} /></Suspense>}
        <ChanTrang />
        </>
      ) : (
        sections[k]
      );
    return (
      <div className="st st--mobile" ref={than}>
        <header className="st-mhead">
          {current && (
            <button type="button" className="st-icon" aria-label="Quay lại" onClick={() => go(null)}>
              <Icon name="chevL" size={20} />
            </button>
          )}
          <h2>{mCurrent ? mCurrent.label : 'Cài đặt'}</h2>
          <button type="button" className="st-icon" aria-label="Đóng" onClick={onClose}>
            <Icon name="x" size={20} />
          </button>
        </header>
        <div className="st-mbody" key={panel ?? 'chinh'}>
          {current ? (
            <section className="st-sec" aria-label={mCurrent?.label ?? current.label}>{body(current.key)}</section>
          ) : (
            <>
              <button type="button" className="st-the st-ho" onClick={() => go('account')}>
                <span className="st-av" aria-hidden="true">
                  {user ? profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : (accountName || '?').trim().charAt(0).toUpperCase() : <Icon name="cloud" size={22} />}
                </span>
                <span className="st-t">
                  <b>{accountName ?? 'Chưa đăng nhập'}</b>
                  {user ? <span className={`st-sync st-sync--${syncState}`}>{SYNC_LABEL[syncState]}</span> : <small>Dữ liệu đang nằm trên máy này</small>}
                  <small>Tài khoản và sao lưu</small>
                </span>
                <Icon name="chevR" size={16} />
              </button>
              {!user && <button type="button" className="u-btn u-btn--primary st-vao" onClick={() => { onClose(); openAuth(); }}>Đăng nhập Google</button>}

              <h4 className="st-h4">Cảnh bên hồ</h4>
              <div className="st-canh" role="group" aria-label="Chọn cảnh">
                <button type="button" aria-pressed={canhChon === 'auto'} onClick={() => pickCanh('auto')}>
                  <i className="nua"><img src="/ho/day-900.webp" alt="" width={160} height={90} /><img src="/ho/night-900.webp" alt="" width={160} height={90} /></i>
                  <span>Theo giờ</span>
                </button>
                {CANH_LIST.map((c) => (
                  <button key={c.key} type="button" aria-pressed={canhChon === c.key} onClick={() => pickCanh(c.key)}>
                    <i><img src={`/ho/${c.key}-900.webp`} alt="" width={160} height={90} /></i>
                    <span>{c.ten}</span>
                  </button>
                ))}
              </div>
              <div className="st-the st-song">
                <Icon name="sound" size={20} />
                <span className="st-t"><b>Tiếng sóng</b></span>
                <Switch on={song} label="Tiếng sóng" onChange={flipSong} />
              </div>

              <h4 className="st-h4">Theo ý bạn</h4>
              <nav className="st-list" aria-label="Mục cài đặt">
                {MOBILE_NAV.map((n) => (
                  <button key={n.key} type="button" className="st-li" onClick={() => go(n.key)}>
                    <Icon name={n.icon} size={20} />
                    <span className="st-t"><b>{n.label}</b><small>{summary[n.key]}</small></span>
                    <Icon name="chevR" size={16} />
                  </button>
                ))}
              </nav>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="st st--desktop">
      <nav className="st-nav" aria-label="Mục cài đặt">
        <h2>Cài đặt</h2>
        {NAV.map((n) => (
          <button key={n.key} type="button" className="st-nb" aria-current={panel === n.key ? 'page' : undefined} onClick={() => go(n.key)}>
            <Icon name={n.icon} size={18} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      <div className="st-pane">
        <button type="button" className="st-icon st-close" aria-label="Đóng" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
        {current && (
          <section className="st-sec" aria-label={current.label}>
            <h3>{current.label}</h3>
            {sections[current.key]}
          </section>
        )}
        <SettingsStatus />
      </div>
    </div>
  );
}

/** Dòng nhỏ cuối Cài đặt: ai làm app và hai trang quy định. */
function ChanTrang() {
  return (
    <p className="st-note st-legal">
      <span className="st-tg">Nhịp do <a href={CONTACT_THREADS_URL} target="_blank" rel="noopener noreferrer">A Fee</a> làm</span> · <a href="/dieu-khoan">Điều khoản</a> · <a href="/chinh-sach-rieng-tu">Riêng tư</a>
    </p>
  );
}

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useDialogFocus(open, onClose);
  if (!open) return null;
  return (
    <div className="nscrim show" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <TanDi />
      <div ref={dialog} className="nmod settings-shell st-dlg" role="dialog" tabIndex={-1} aria-modal="true" aria-label="Cài đặt">
        <SettingsContent variant="desktop" onClose={onClose} />
      </div>
    </div>
  );
}

/** Ảnh Google ở phòng học và bảng xếp hạng. Lưu ở máy chủ nên áp cho mọi thiết bị; máy chủ chưa có thì ẩn hàng này. */
function AnhVoiMoiNguoi() {
  const [bat, setBat] = useState<boolean | null>(null);
  const say = useStore((s) => s.say);
  useEffect(() => {
    let bo = false;
    void goi('photo_shown').then(({ data }) => !bo && typeof data === 'boolean' && setBat(data));
    return () => {
      bo = true;
    };
  }, []);
  if (bat === null) return null;
  const doi = async () => {
    setBat(!bat);
    if ((await goi('set_photo_shown', { p_shown: !bat })).data === 'ok') return;
    setBat(bat);
    say('Chưa lưu được. Bạn kiểm tra mạng rồi thử lại nhé.');
  };
  return (
    <div className="st-row">
      <div className="st-t"><b>Hiện ảnh của tôi với mọi người</b><small>Ảnh Google ở phòng học và bảng xếp hạng. Tắt thì chỉ còn huy hiệu hoặc chữ cái.</small></div>
      <Switch on={bat} label="Hiện ảnh của tôi với mọi người" onChange={() => void doi()} />
    </div>
  );
}
