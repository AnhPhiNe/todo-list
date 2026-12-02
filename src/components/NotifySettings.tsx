import { useEffect, useState, type FormEvent } from 'react';
import {
  needsHomeScreenInstall,
  notifyPermission,
  requestNotifyPermission,
  showLocalNotification,
  type NotifyPermission,
} from '../lib/notify';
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
import { useAuth } from '../store/auth';
import { extendRepeatingTasks } from '../store/repeat';
import { useStore } from '../store/store';
import { DIGEST_TIMES, NOTIFY_LEADS, type NotifySettings as NotifyValue } from '../store/types';
import { PresetBarWithCustom } from './PresetBarWithCustom';
import { useLiveReminders } from './ReminderEngine';

const fmtLead = (m: number) => (m === 0 ? 'Đúng giờ' : m % 60 === 0 ? `${m / 60} giờ` : `${m} phút`);

const fmtLeadShort = (min: number) => {
  if (min === 0) return 'Đúng giờ';
  if (min < 60) return `${min}p`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h}g${String(r).padStart(2, '0')}` : `${h}g`;
};

const LEAD_OPTIONS = NOTIFY_LEADS.map((m) => ({ value: m, label: fmtLeadShort(m), ariaLabel: fmtLead(m) }));
const DIGEST_OPTIONS = DIGEST_TIMES.map((m) => ({ value: m, label: fmtClock(m) }));

function parseClockInput(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** Mục "Thông báo" trong Cài đặt (desktop và mobile): bật/tắt rõ ràng, chọn 1 hàng kèm ô "Khác" nhập tự do, Bản tin nhịp sáng và gửi thử. */
export function NotifySettings({ variant }: { variant: 'desktop' | 'mobile' }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const user = useAuth((s) => s.user);
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission);

  const notify = notifyOf(data);
  const isCustomLead = !(NOTIFY_LEADS as readonly number[]).includes(notify.leadMinutes);
  const digestMin = validDigestMinutes(notify.digestMinutes);
  const isCustomDigest = !(DIGEST_TIMES as readonly number[]).includes(digestMin);
  const mobile = variant === 'mobile';
  const active = notify.enabled && perm === 'granted';
  const install = needsHomeScreenInstall();

  const [leadCustomOpen, setLeadCustomOpen] = useState(false);
  const [leadInput, setLeadInput] = useState(() => String(notify.leadMinutes));
  const [leadErr, setLeadErr] = useState('');

  const [digestCustomOpen, setDigestCustomOpen] = useState(false);
  const [digestInput, setDigestInput] = useState(() => fmtClock(digestMin));
  const [digestErr, setDigestErr] = useState('');

  useEffect(() => {
    const refresh = () => setPerm(notifyPermission());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  const patch = (message: string, next: Partial<NotifyValue>) =>
    change(message, (d) => ({ ...d, settings: { ...d.settings, notify: { ...DEFAULT_NOTIFY, ...d.settings.notify, ...next } } }));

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
    if (notify.enabled) {
      setLeadCustomOpen(false);
      setDigestCustomOpen(false);
      patch('Đã tắt thông báo', { enabled: false });
    } else {
      void allow();
    }
  };

  const applyCustomLead = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = leadInput.trim();
    const val = trimmed === '' ? NaN : Number(trimmed);
    if (!Number.isInteger(val) || val < 0 || val > 1440) {
      setLeadErr('Nhập số phút từ 0 (đúng giờ) đến 1440.');
      return;
    }
    setLeadErr('');
    setLeadCustomOpen(false);
    if (val !== notify.leadMinutes) {
      patch(val === 0 ? 'Đã đổi sang báo đúng giờ' : `Đã đổi thời gian báo trước thành ${fmtLead(val)}`, {
        leadMinutes: val,
      });
    }
  };

  const applyCustomDigest = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseClockInput(digestInput);
    if (parsed === null) {
      setDigestErr('Chọn giờ hợp lệ (00:00 – 23:59).');
      return;
    }
    setDigestErr('');
    setDigestCustomOpen(false);
    if (parsed !== digestMin) {
      patch(`Đã đặt Bản tin nhịp sáng lúc ${fmtClock(parsed)}`, { digestMinutes: parsed });
    }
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

  const contextHint =
    !user && install
      ? 'Nhắc cả khi đã đóng app cần đăng nhập; trên iPhone cần thêm Nhịp vào Màn hình chính trước.'
      : !user
        ? 'Nhắc cả khi đã đóng app cần đăng nhập.'
        : install
          ? 'Trên iPhone cần thêm Nhịp vào Màn hình chính trước để nhận thông báo đẩy.'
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
          <span>Nhắc việc có giờ, thói quen và khi hết phiên Tập trung.</span>
        </div>
        <div className="nsw-wrap">
          <span className={`nsw-state${notify.enabled ? ' on' : ''}`} aria-hidden="true">
            {notify.enabled ? 'Đang bật' : 'Đang tắt'}
          </span>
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
          <div className="notify-row notify-row--stack">
            <div>
              <b>Báo trước</b>
              <span>Áp dụng cho việc đã xếp giờ.</span>
            </div>
            <PresetBarWithCustom
              variant={variant}
              ariaLabel="Báo trước bao nhiêu phút"
              options={LEAD_OPTIONS}
              value={notify.leadMinutes}
              customValueLabel={fmtLeadShort(notify.leadMinutes)}
              customAriaLabel={isCustomLead ? fmtLead(notify.leadMinutes) : 'Khác (nhập số phút báo trước)'}
              customOpen={leadCustomOpen}
              error={leadErr}
              onSelectPreset={(m) => {
                setLeadCustomOpen(false);
                setLeadErr('');
                if (notify.leadMinutes !== m) patch(`Đã đổi thời gian báo trước thành ${fmtLead(m)}`, { leadMinutes: m });
              }}
              onToggleCustom={() =>
                setLeadCustomOpen((v) => {
                  const next = !v;
                  if (next) {
                    setLeadInput(String(notify.leadMinutes));
                    setLeadErr('');
                  }
                  return next;
                })
              }
              onSubmitCustom={applyCustomLead}
            >
              <label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1440}
                  className="nseg-num"
                  aria-label="Số phút báo trước tùy chỉnh"
                  value={leadInput}
                  onChange={(e) => {
                    setLeadInput(e.target.value);
                    setLeadErr('');
                  }}
                />
                <span>phút trước (0 = đúng giờ)</span>
              </label>
            </PresetBarWithCustom>
          </div>

          <div className="notify-row">
            <div>
              <b>Nhắc thói quen</b>
              <span>Báo đúng giờ nhắc, tự bỏ qua ngày đã đánh dấu xong.</span>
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
              <span>Gửi 1 thẻ tóm tắt lịch trình trong ngày mỗi sáng.</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(notify.morningDigest)}
              aria-label="Bản tin nhịp sáng"
              className={`nsw${notify.morningDigest ? ' on' : ''}`}
              onClick={() => {
                const nextOn = !notify.morningDigest;
                if (!nextOn) setDigestCustomOpen(false);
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
            <div className="notify-row notify-row--stack">
              <div>
                <b>Giờ gửi bản tin sáng</b>
                <span>Tự ghi đè thẻ hôm trước, không làm đầy màn hình khóa.</span>
              </div>
              <PresetBarWithCustom
                variant={variant}
                ariaLabel="Giờ gửi bản tin sáng"
                options={DIGEST_OPTIONS}
                value={digestMin}
                customValueLabel={fmtClock(digestMin)}
                customAriaLabel={isCustomDigest ? fmtClock(digestMin) : 'Khác (chọn giờ gửi bản tin sáng)'}
                customOpen={digestCustomOpen}
                error={digestErr}
                onSelectPreset={(m) => {
                  setDigestCustomOpen(false);
                  setDigestErr('');
                  if (digestMin !== m) patch(`Đã đặt Bản tin nhịp sáng lúc ${fmtClock(m)}`, { digestMinutes: m });
                }}
                onToggleCustom={() =>
                  setDigestCustomOpen((v) => {
                    const next = !v;
                    if (next) {
                      setDigestInput(fmtClock(digestMin));
                      setDigestErr('');
                    }
                    return next;
                  })
                }
                onSubmitCustom={applyCustomDigest}
              >
                <label>
                  <span>Gửi lúc</span>
                  <input
                    type="time"
                    className="nseg-time"
                    aria-label="Giờ gửi bản tin sáng tùy chỉnh"
                    value={digestInput}
                    onChange={(e) => {
                      setDigestInput(e.target.value);
                      setDigestErr('');
                    }}
                  />
                </label>
              </PresetBarWithCustom>
            </div>
          )}

          {/* Xem trước thiết kế thẻ thông báo màn hình khóa & online (chỉ hiện khi Thông báo đang bật) */}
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
        </>
      )}

      {contextHint && <p className="notify-hint">{contextHint}</p>}
      {install && (
        <p className="notify-install">
          Cách thêm: mở Nhịp bằng Safari, chạm biểu tượng Chia sẻ, chọn “Thêm vào Màn hình chính”, rồi mở Nhịp từ biểu tượng mới.
        </p>
      )}
    </section>
  );
}
