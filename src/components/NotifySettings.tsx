import { useEffect, useState } from 'react';
import { needsHomeScreenInstall, notifyPermission, requestNotifyPermission, type NotifyPermission } from '../lib/notify';
import { DEFAULT_NOTIFY, notifyOf } from '../lib/reminders';
import { useStore } from '../store/store';
import { NOTIFY_LEADS, type NotifySettings as NotifyValue } from '../store/types';

const fmtLead = (m: number) => (m === 0 ? 'Đúng giờ' : m % 60 === 0 ? `${m / 60} giờ` : `${m} phút`);

/** Mục "Thông báo" trong Cài đặt (desktop và mobile): bật tắt, báo trước bao lâu, nhắc cả thói quen. */
export function NotifySettings({ variant }: { variant: 'desktop' | 'mobile' }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission);
  const mobile = variant === 'mobile';
  const notify = notifyOf(data);
  const leads = [...new Set([...NOTIFY_LEADS, notify.leadMinutes])].sort((a, b) => a - b);
  const install = needsHomeScreenInstall();
  const active = notify.enabled && perm === 'granted';

  useEffect(() => {
    const refresh = () => setPerm(notifyPermission());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  const patch = (message: string, next: Partial<NotifyValue>) =>
    change(message, (d) => ({ ...d, settings: { ...d.settings, notify: { ...DEFAULT_NOTIFY, ...d.settings.notify, ...next } } }));

  /** Xin quyền của trình duyệt trên máy này rồi bật nhắc (nếu chưa bật). */
  const allow = async () => {
    const result = await requestNotifyPermission();
    setPerm(result);
    if (result === 'granted') {
      if (!notify.enabled) patch('Đã bật thông báo nhắc việc', { enabled: true });
      return;
    }
    say(result === 'denied' ? 'Trình duyệt đang chặn thông báo. Bạn cho phép Nhịp trong cài đặt trang web nhé.' : result === 'unsupported' ? 'Trình duyệt này chưa hỗ trợ thông báo.' : 'Bạn chưa cho phép thông báo nên Nhịp chưa bật được.');
  };

  // Công tắc theo cài đặt của tài khoản: đã bật (kể cả bật từ máy khác) thì bấm là tắt, dù máy này chưa cho phép.
  const toggle = () => {
    if (notify.enabled) patch('Đã tắt thông báo', { enabled: false });
    else void allow();
  };

  const status =
    perm === 'unsupported'
      ? install
        ? 'Trên iPhone, hãy thêm Nhịp vào Màn hình chính rồi mở từ biểu tượng đó để bật thông báo.'
        : 'Trình duyệt này chưa hỗ trợ thông báo.'
      : perm === 'denied'
        ? 'Trình duyệt đang chặn thông báo của Nhịp. Hãy cho phép trong cài đặt trang web.'
        : notify.enabled && perm !== 'granted'
          ? 'Thiết bị này chưa cho phép thông báo. Bấm Cho phép để bật.'
          : '';

  const btn = mobile ? 'm-btn' : 'b sm';
  return (
    <section className={`notify-sec notify-sec--${variant}`} aria-label="Thông báo">
      <div className="notify-row">
        <div>
          <b>Thông báo</b>
          <span>Nhắc trước giờ bắt đầu việc, thói quen có giờ và khi hết phiên Tập trung.</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={notify.enabled}
          aria-label="Bật thông báo"
          className={`nsw${notify.enabled ? ' on' : ''}`}
          disabled={!notify.enabled && (perm === 'unsupported' || perm === 'denied')}
          onClick={toggle}
        >
          <i />
        </button>
      </div>

      {status && <p className="notify-status" role="status">{status}</p>}
      {notify.enabled && perm === 'default' && (
        <button type="button" className={btn} onClick={() => void allow()}>
          Cho phép
        </button>
      )}

      {active && (
        <>
          <div className="notify-row">
            <div>
              <b>Báo trước</b>
              <span>Áp dụng cho việc đã xếp giờ.</span>
            </div>
            <div className={mobile ? 'notify-leads' : 'seg notify-leads-seg'} role="group" aria-label="Báo trước bao nhiêu phút">
              {leads.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={mobile ? `m-btn m-num${notify.leadMinutes === m ? ' m-btn--primary' : ''}` : notify.leadMinutes === m ? 'on' : ''}
                  aria-pressed={notify.leadMinutes === m}
                  onClick={() =>
                    notify.leadMinutes !== m &&
                    patch(m === 0 ? 'Đã đổi sang báo đúng giờ' : `Đã đổi thời gian báo trước thành ${fmtLead(m)}`, { leadMinutes: m })
                  }
                >
                  {fmtLead(m)}
                </button>
              ))}
            </div>
          </div>
          <div className="notify-row">
            <div>
              <b>Nhắc thói quen</b>
              <span>Báo đúng giờ nhắc của thói quen, bỏ ngày bạn đã đánh dấu xong.</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notify.habits}
              aria-label="Nhắc thói quen"
              className={`nsw${notify.habits ? ' on' : ''}`}
              onClick={() => patch(notify.habits ? 'Đã tắt nhắc thói quen' : 'Đã bật nhắc thói quen', { habits: !notify.habits })}
            >
              <i />
            </button>
          </div>
        </>
      )}

      <p className="notify-hint">
        Nhắc cả khi đã đóng app cần đăng nhập; trên iPhone cần thêm Nhịp vào Màn hình chính trước.
      </p>
      {install && (
        <p className="notify-install">
          Cách thêm: mở Nhịp bằng Safari, chạm biểu tượng Chia sẻ, chọn “Thêm vào Màn hình chính”, rồi mở Nhịp từ biểu tượng mới.
        </p>
      )}
    </section>
  );
}
