import { useEffect, useState } from 'react';
import { needsHomeScreenInstall, notifyPermission, requestNotifyPermission, showLocalNotification, type NotifyPermission } from '../lib/notify';
import {
  buildMorningDigest,
  DEFAULT_DIGEST_MINUTES,
  DEFAULT_NOTIFY,
  noticePayloadForReminder,
  notifyOf,
  reminderIconFor,
  validDigestMinutes,
  type Reminder,
} from '../lib/reminders';
import { fmtClock, today } from '../lib/time';
import { extendRepeatingTasks } from '../store/repeat';
import { useStore } from '../store/store';
import { DIGEST_TIMES, NOTIFY_LEADS, type NotifySettings as NotifyValue } from '../store/types';
import { useLiveReminders } from './ReminderEngine';

const fmtLead = (m: number) => (m === 0 ? 'Đúng giờ' : m % 60 === 0 ? `${m / 60} giờ` : `${m} phút`);

/** Mục "Thông báo" trong Cài đặt (desktop và mobile): bật tắt, báo trước bao lâu, nhắc thói quen, tóm tắt sáng và xem thử. */
export function NotifySettings({ variant }: { variant: 'desktop' | 'mobile' }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission);
  const mobile = variant === 'mobile';
  const notify = notifyOf(data);
  const leads = [...new Set([...NOTIFY_LEADS, notify.leadMinutes])].sort((a, b) => a - b);
  const digestMin = validDigestMinutes(notify.digestMinutes);
  const digestTimes = [...new Set([...DIGEST_TIMES, digestMin])].sort((a, b) => a - b);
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
    say(
      result === 'denied'
        ? 'Trình duyệt đang chặn thông báo. Bạn cho phép Nhịp trong cài đặt trang web nhé.'
        : result === 'unsupported'
          ? 'Trình duyệt này chưa hỗ trợ thông báo.'
          : 'Bạn chưa cho phép thông báo nên Nhịp chưa bật được.',
    );
  };

  // Công tắc theo cài đặt của tài khoản: đã bật (kể cả bật từ máy khác) thì bấm là tắt, dù máy này chưa cho phép.
  const toggle = () => {
    if (notify.enabled) patch('Đã tắt thông báo', { enabled: false });
    else void allow();
  };

  const previewSample = (): Reminder => {
    const td = today();
    if (notify.morningDigest) {
      const withRepeats = extendRepeatingTasks(data, td, td);
      const built = buildMorningDigest(withRepeats, td) ?? {
        title: 'Nhịp ngày mới · 3 việc · 2 thói quen',
        body: '08:30 Họp nhóm đầu ngày (45p)\n14:00 Hoàn thiện bản thiết kế (1g)\nMầm hôm nay: Uống nước ấm, Đọc 10 trang',
      };
      return {
        key: `digest:preview:${Date.now()}`,
        fire_at: new Date().toISOString(),
        title: built.title,
        body: built.body,
        url: '/hom-nay',
        kind: 'digest',
        icon: reminderIconFor('digest'),
        date: td,
        start: digestMin,
        labelColor: '#FFD27A',
      };
    }
    const lead = notify.leadMinutes;
    const countdown = lead === 0 ? 'đến giờ bắt đầu' : `còn ${fmtLead(lead)}`;
    return {
      key: `task:preview:${Date.now()}`,
      fire_at: new Date().toISOString(),
      title: 'Hoàn thiện bản thiết kế khu vườn',
      body: `09:00 – 09:45 · Công việc · ${countdown}`,
      url: '/hom-nay',
      kind: 'task',
      icon: reminderIconFor('task', 'viec'),
      duration: 45,
      labelId: 'viec',
      labelName: 'Công việc',
      labelColor: '#FFB45C',
    };
  };

  const sendTestNotice = async () => {
    const sample = previewSample();
    useLiveReminders.getState().push(sample);
    if (perm === 'granted') {
      await showLocalNotification(noticePayloadForReminder(sample));
    }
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
  const sampleBody =
    notify.leadMinutes === 0
      ? '09:00 – 09:45 · Công việc · đến giờ bắt đầu'
      : `09:00 – 09:45 · Công việc · còn ${fmtLead(notify.leadMinutes)}`;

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

      {status && (
        <p className="notify-status" role="status">
          {status}
        </p>
      )}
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

          <div className="notify-row">
            <div>
              <b>Bản tin nhịp sáng</b>
              <span>Gửi 1 thẻ tóm tắt lịch trình trong ngày ra màn hình khóa mỗi sáng.</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(notify.morningDigest)}
              aria-label="Bản tin nhịp sáng"
              className={`nsw${notify.morningDigest ? ' on' : ''}`}
              onClick={() => {
                const nextOn = !notify.morningDigest;
                patch(
                  nextOn ? `Đã bật Bản tin nhịp sáng lúc ${fmtClock(digestMin)}` : 'Đã tắt Bản tin nhịp sáng',
                  nextOn
                    ? { morningDigest: true, ...(notify.digestMinutes === undefined ? { digestMinutes: DEFAULT_DIGEST_MINUTES } : {}) }
                    : { morningDigest: false },
                );
              }}
            >
              <i />
            </button>
          </div>

          {notify.morningDigest && (
            <div className="notify-row">
              <div>
                <b>Giờ gửi bản tin sáng</b>
                <span>Thẻ mới tự ghi đè thẻ hôm trước, không làm đầy màn hình khóa.</span>
              </div>
              <div className={mobile ? 'notify-leads' : 'seg notify-leads-seg'} role="group" aria-label="Giờ gửi bản tin sáng">
                {digestTimes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={mobile ? `m-btn m-num${digestMin === m ? ' m-btn--primary' : ''}` : digestMin === m ? 'on' : ''}
                    aria-pressed={digestMin === m}
                    onClick={() =>
                      digestMin !== m && patch(`Đã đặt Bản tin nhịp sáng lúc ${fmtClock(m)}`, { digestMinutes: m })
                    }
                  >
                    {fmtClock(m)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Xem trước thiết kế thẻ thông báo màn hình khóa & online */}
      <div className="notify-preview" aria-label="Xem trước thông báo">
        <div className="notify-preview-art" aria-hidden="true">
          <img
            src={notify.morningDigest ? '/notify/icon-sun.png' : '/notify/icon-viec.png'}
            alt=""
            width={38}
            height={38}
            className="notify-preview-ic"
          />
          <div className="notify-preview-copy">
            <strong>
              {notify.morningDigest ? `Nhịp ngày mới · ${fmtClock(digestMin)}` : 'Hoàn thiện bản thiết kế khu vườn'}
            </strong>
            <span>
              {notify.morningDigest
                ? '08:30 Họp đầu ngày · 14:00 Viết báo cáo · Mầm hôm nay'
                : sampleBody}
            </span>
            <div className="notify-preview-pills">
              <i>{notify.morningDigest ? 'Mở Hôm nay' : '▶ Tập trung 45p'}</i>
              <i>{notify.morningDigest ? 'Xem Lịch ngày' : 'Xem Lịch'}</i>
            </div>
          </div>
        </div>
        <button type="button" className={btn} onClick={() => void sendTestNotice()}>
          Gửi thử thông báo
        </button>
      </div>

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
