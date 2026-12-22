import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { toggleSong, useSongOn } from '../lib/tiengSong';
import { SYNC_LABEL, remainingCredits, useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { promptInstall, useInstall } from '../lib/install';
import { useGopYHasNews } from '../lib/useFeedbackBoot';
import { Icon } from './Icon';
import type { IconName } from './icons';

/** Dòng phụ ở thẻ tài khoản: số lượt AI; trạng thái đồng bộ chỉ chen vào khi có điều cần chú ý. */
export function accountSubline(
  profile: ReturnType<typeof useAuth.getState>['profile'],
  syncState: ReturnType<typeof useAuth.getState>['syncState'],
): string {
  if (syncState === 'error' || syncState === 'conflict' || syncState === 'syncing') return SYNC_LABEL[syncState];
  // hồ sơ chưa tải xong thì chưa đoán số lượt (tránh hiện "Còn 5" với người đã mua)
  if (!profile) return SYNC_LABEL[syncState];
  if (profile.aiTrialExempt || profile.plan === 'pro') return 'Không giới hạn';
  return `Còn ${remainingCredits(profile)} lượt AI`;
}

interface Item {
  key: string;
  label: string;
  icon: IconName;
  hint?: string;
  /** chấm màu nhấn: có tin mới (bản cập nhật chưa xem, góp ý vừa có trả lời) */
  dot?: boolean;
  run: () => void;
}

/**
 * Thẻ tài khoản một hàng ở đáy thanh bên + menu nổi: Lượt Trợ lý, Cài đặt, Góp ý, Báo lỗi gấp, Đăng xuất.
 * Chưa đăng nhập: hàng "Đăng nhập" kèm nút ba chấm mở menu Cài đặt và Góp ý.
 * Menu vẽ qua portal vì thanh bên có overflow và backdrop-filter (cả hai đều nhốt hoặc cắt phần tử nổi).
 */
export function AccountMenu({ onSettings }: { onSettings: () => void }) {
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const gopyNews = useGopYHasNews();
  const profile = useAuth((s) => s.profile);
  const syncState = useAuth((s) => s.syncState);
  const openUrgentBug = useAuth((s) => s.openUrgentBug);
  const openAuth = useAuth((s) => s.openAuthModal);
  const signOut = useAuth((s) => s.signOut);
  const say = useStore((s) => s.say);
  const song = useSongOn();
  const canInstall = useInstall((s) => Boolean(s.deferred) && !s.installed);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; bottom: number; width: number } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const displayName = profile?.displayName || (user ? 'Tài khoản' : 'Bạn');
  const avatarChar = (displayName.trim()[0] || 'B').toUpperCase();
  const credits = user ? accountSubline(profile, syncState) : 'Lưu và đồng bộ';

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  // Tiếng sóng (mockup khung.js account()): bật hoặc tắt từ menu tài khoản, ở mọi trang
  const songItem: Item = {
    key: 'song',
    label: song ? 'Tắt tiếng sóng' : 'Bật tiếng sóng',
    icon: song ? 'sound' : 'mute',
    run: () => {
      void toggleSong().then((r) => {
        if (r === 'error') say('Không bật được tiếng sóng trên thiết bị này.');
      });
    },
  };

  // chỉ có khi trình duyệt cho cài (Chrome, Edge) và chưa cài: chỗ tìm lại sau khi bấm "Để sau" ở thẻ mời
  const installItem: Item[] = canInstall
    ? [{ key: 'cai', label: 'Cài Nhịp lên máy', icon: 'install', run: () => void promptInstall().then((r) => r === 'accepted' && say('Đã cài Nhịp. Lần sau mở từ Desktop hoặc thanh tác vụ nhé.')) }]
    : [];

  const items: Item[] = user
    ? [
        { key: 'goi', label: 'Lượt Trợ lý', icon: 'spark', hint: profile && !profile.aiTrialExempt && profile.plan !== 'pro' ? `${remainingCredits(profile)}` : undefined, run: () => navigate('/goi') },
        songItem,
        ...installItem,
        { key: 'cai-dat', label: 'Cài đặt', icon: 'gear', run: onSettings },
        { key: 'gop-y', label: 'Góp ý', icon: 'chat', dot: gopyNews, run: () => navigate('/gop-y') },
        { key: 'loi', label: 'Hỗ trợ, báo lỗi gấp', icon: 'flag', run: openUrgentBug },
        {
          key: 'thoat',
          label: signingOut ? 'Đang đăng xuất…' : 'Đăng xuất',
          icon: 'logout',
          run: () => {
            if (signingOut) return;
            setSigningOut(true);
            void signOut()
              .then((ok) => {
                if (!ok) say('Chưa đăng xuất được. Bạn thử lại nhé.');
              })
              .finally(() => setSigningOut(false));
          },
        },
      ]
    : [
        songItem,
        ...installItem,
        { key: 'cai-dat', label: 'Cài đặt', icon: 'gear', run: onSettings },
        { key: 'gop-y', label: 'Góp ý', icon: 'chat', dot: gopyNews, run: () => navigate('/gop-y') },
      ];

  // đặt menu ngay phía trên nút bấm, rộng bằng thẻ (tối thiểu 220px)
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = triggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(220, r.width);
      setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), bottom: window.innerHeight - r.top + 8, width });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  // vào menu thì tới mục đầu; bấm ra ngoài thì đóng (không cướp lại tiêu điểm của chỗ vừa bấm)
  useEffect(() => {
    if (!open || !pos) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open, pos]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const els = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      els[(i + 1) % els.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      els[(i - 1 + els.length) % els.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      els[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      els[els.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className="me-trigger"
      title="Cài đặt và Góp ý"
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-label={user ? `Tài khoản ${displayName}. ${credits}. Mở menu` : 'Mở menu Cài đặt và Góp ý'}
      onClick={() => setOpen((v) => !v)}
    >
      <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 18, height: 18 }}>
        <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );

  return (
    <div className={`me${open ? ' open' : ''}`}>
      {user ? (
        <button
          ref={triggerRef}
          type="button"
          className="me-main"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-label={`Tài khoản ${displayName}. ${credits}. Mở menu`}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="av">
            {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" referrerPolicy="no-referrer" /> : avatarChar}
            <i className={`sync-dot ${syncState}`} title={SYNC_LABEL[syncState]} aria-hidden="true" />
          </span>
          <span className="me-txt">
            <b>{displayName}</b>
            <small className={syncState === 'error' || syncState === 'conflict' ? 'warn' : undefined}>{credits}</small>
          </span>
          <span className="me-chev" aria-hidden="true">
            <Icon name="chevR" size={14} />
          </span>
        </button>
      ) : (
        <>
          <button type="button" className="me-main" onClick={openAuth}>
            <span className="av av--guest" aria-hidden="true">
              <Icon name="login" size={16} />
            </span>
            <span className="me-txt">
              <b>Đăng nhập</b>
              <small>{credits}</small>
            </span>
          </button>
          {trigger}
        </>
      )}
      {open &&
        pos &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className="acct-menu"
            role="menu"
            aria-label="Tài khoản"
            style={{ left: pos.left, bottom: pos.bottom, width: pos.width }}
            onKeyDown={onMenuKey}
          >
            {user && (
              <div className="acct-menu-head" role="presentation">
                <b>{displayName}</b>
                <small>{SYNC_LABEL[syncState]}</small>
              </div>
            )}
            {items.map((it, idx) => (
              <div key={it.key} role="none" style={{ display: 'contents' }}>
                {it.key === 'thoat' && idx > 0 && <hr className="acct-menu-sep" />}
                <button
                  type="button"
                  role="menuitem"
                  className="acct-menu-item"
                  disabled={it.key === 'thoat' && signingOut}
                  onClick={() => {
                    // trả tiêu điểm về nút mở menu trước, để hộp thoại sắp mở nhớ đúng chỗ quay về khi đóng
                    close();
                    it.run();
                  }}
                >
                  <Icon name={it.icon} size={16} />
                  <span>{it.label}</span>
                  {it.hint && <small className="m-num">{it.hint} lượt</small>}
                  {it.dot && <i className="acct-dot" aria-label="Có tin mới" />}
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
