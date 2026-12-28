import { useEffect, useRef, useState, type FormEvent } from 'react';
import { appBadgeSupported } from '../lib/appBadge';
import { laApp } from '../lib/laApp';
import { datKinChung, useKin, xinKin } from '../lib/nhacKin';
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
  notificationText,
  notifyOf,
  reminderIconFor,
  taskReminderBody,
  validDigestMinutes,
  type Reminder,
} from '../lib/reminders';
import { fmtClock, fmtDurationShort, parseClockLoose, today } from '../lib/time';
import { useAuth } from '../store/auth';
import { extendRepeatingTasks } from '../store/repeat';
import { useStore } from '../store/store';
import { Icon } from './Icon';
import { DIGEST_TIMES, NOTIFY_LEADS, type NotifySettings as NotifyValue } from '../store/types';
import { dismissInstall } from '../lib/install';
import { InstallGuide, InstallGuideSheet } from './InstallPrompt';
import { PresetBarWithCustom } from './PresetBarWithCustom';
import { NutGio, useCham } from '../ui/GioXoay';

const fmtLead = (m: number) => (m === 0 ? 'Đúng giờ' : m % 60 === 0 ? `${m / 60} giờ` : `${m} phút`);
const APP_CHAN = 'Điện thoại đang chặn thông báo của Nhịp. Vào Cài đặt › Ứng dụng › Nhịp › Thông báo để cho phép.';
const PREVIEW_TASK_TITLE = 'Viết báo cáo';
const PREVIEW_DIGEST = { title: 'Hôm nay · 2 việc', body: '08:30 Họp nhóm\n14:00 Viết báo cáo' };

const fmtLeadShort = (min: number) => (min === 0 ? 'Đúng giờ' : fmtDurationShort(min));

const LEAD_OPTIONS = NOTIFY_LEADS.map((m) => ({ value: m, label: fmtLeadShort(m), ariaLabel: fmtLead(m) }));
const DIGEST_OPTIONS = DIGEST_TIMES.map((m) => ({ value: m, label: fmtClock(m) }));

function parseClockInput(hhmm: string): number | null {
  // gõ tay kiểu 24 giờ: "07:30", "730", "7h30"
  return parseClockLoose(hhmm);
}

/** Mục "Thông báo" trong Cài đặt (desktop và mobile): bật/tắt rõ ràng, chọn 1 hàng kèm ô "Khác" nhập tự do, Bản tin nhịp sáng và gửi thử. */
export function NotifySettings({ variant }: { variant: 'desktop' | 'mobile' }) {
  const data = useStore((s) => s.data);
  const change = useStore((s) => s.change);
  const say = useStore((s) => s.say);
  const user = useAuth((s) => s.user);
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission);

  const notify = notifyOf(data);
  const kin = useKin();
  const doiHet = async () => {
    const bat = !kin.het;
    datKinChung({ het: bat });
    if (bat && !(await xinKin())) say('Bật “Thông báo toàn màn hình” cho Nhịp ở trang vừa mở nhé.');
  };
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
  const cham = useCham();
  const [digestInput, setDigestInput] = useState(() => fmtClock(digestMin));
  const [digestErr, setDigestErr] = useState('');
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const preview = useRef<HTMLDetailsElement>(null);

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
        ? laApp() ? APP_CHAN : 'Trình duyệt đang chặn thông báo. Bạn cho phép Nhịp trong cài đặt trang web nhé.'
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

  // mẫu nhắc việc 09:00 hôm nay, báo trước đúng số phút đang chọn: chữ giống hệt thông báo thật ("09:00 · Viết báo cáo")
  const sampleTask = (): Reminder => {
    const td = today();
    const startAt = new Date(`${td}T09:00:00`);
    return {
      key: `task:preview:${Date.now()}`,
      fire_at: new Date(startAt.getTime() - notify.leadMinutes * 60000).toISOString(),
      title: PREVIEW_TASK_TITLE,
      body: taskReminderBody(9 * 60, notify.leadMinutes),
      url: '/hom-nay',
      kind: 'task',
      icon: reminderIconFor('task', 'viec'),
      date: td,
      start: 9 * 60,
      duration: 45,
      labelId: 'viec',
      labelName: 'Công việc',
      labelColor: '#FFB45C',
    };
  };
  const sampleText = notificationText(sampleTask());
  const previewSample = (): Reminder => {
    const td = today();
    if (notify.morningDigest) {
      const withRepeats = extendRepeatingTasks(data, td, td);
      const built = buildMorningDigest(withRepeats, td) ?? PREVIEW_DIGEST;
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
        labelColor: '#FFD2A1',
      };
    }
    return sampleTask();
  };

  const sendTestNotice = async () => {
    setTesting(true);
    setTestStatus('');
    const mau = previewSample();
    const sent = await showLocalNotification({ ...noticePayloadForReminder(mau), nhac: mau });
    setTesting(false);
    setTestStatus(sent ? 'Đã gửi thông báo thử.' : 'Thiết bị chưa hiện được thông báo. Bạn có thể xem mẫu ở đây.');
    if (!sent && preview.current) preview.current.open = true;
  };

  const status =
    perm === 'unsupported'
      ? install
        ? 'Trên iPhone, hãy thêm Nhịp vào Màn hình chính rồi mở từ biểu tượng đó để bật thông báo.'
        : 'Trình duyệt này chưa hỗ trợ thông báo.'
      : perm === 'denied'
        ? laApp() ? APP_CHAN : 'Trình duyệt đang chặn thông báo của Nhịp. Hãy cho phép trong cài đặt trang web.'
        : notify.enabled && perm !== 'granted'
          ? 'Thiết bị này chưa cho phép thông báo. Bấm Cho phép để bật.'
          : '';

  const contextHint = laApp()
    ? '' // app hẹn sẵn với điện thoại, đóng app hay chưa đăng nhập vẫn nhắc
    : !user && install
      ? 'Nhắc cả khi đã đóng app cần đăng nhập; trên iPhone cần thêm Nhịp vào Màn hình chính trước.'
      : !user
        ? 'Nhắc cả khi đã đóng app cần đăng nhập.'
        : install
          ? 'Trên iPhone cần thêm Nhịp vào Màn hình chính trước để nhận thông báo đẩy.'
          : '';

  const btn = mobile ? 'm-btn' : 'b sm';
  return (
    <section className={`notify-sec notify-sec--${variant}`} aria-label="Thông báo">
      <div className="notify-row">
        <div>
          <b>Cho phép nhắc</b>
          <span>Việc có giờ, thói quen và phiên Tập trung.</span>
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

      {!notify.enabled && (
        <ul className="st-duoc" aria-label="Bật lên thì Nhịp nhắc bạn">
          {([
            ['clock', 'Trước giờ mỗi việc', 'Bạn chọn báo trước bao lâu.'],
            ['sun', 'Bản tin sáng', 'Hôm nay có việc gì, gói trong một thông báo.'],
            ['leaf', 'Thói quen có giờ nhắc', 'Đúng giờ bạn đã đặt.'],
            ['timer', 'Hết phiên tập trung', 'Để bạn biết lúc nào nên nghỉ.'],
          ] as const).map(([icon, ten, chu]) => (
            <li key={ten}>
              <Icon name={icon} size={20} />
              <span className="st-t"><b>{ten}</b><small>{chu}</small></span>
            </li>
          ))}
        </ul>
      )}

      {active && (
        <>
          <div className="notify-row notify-row--stack">
            <div>
              <b>Nhắc trước giờ bắt đầu</b>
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
              <span>Bỏ qua khi đã đánh dấu xong.</span>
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

          {kin.co && ([
            ['het', 'Sáng màn hình khi hết phiên', 'Kể cả lúc máy đang khóa. Từng việc thì bật ở dòng Nhắc khi sửa việc.', () => void doiHet()],
            ['an', 'Ẩn tên việc khi máy khóa', 'Chỉ hiện “Bạn có một việc lúc này”.', () => datKinChung({ an: !kin.an })],
          ] as const).map(([k, ten, chu, bam]) => (
            <div className="notify-row" key={k}>
              <div>
                <b>{ten}</b>
                <span>{chu}</span>
              </div>
              <button type="button" role="switch" aria-checked={kin[k]} aria-label={ten} className={`nsw${kin[k] ? ' on' : ''}`} onClick={bam}>
                <i />
              </button>
            </div>
          ))}

          <div className="notify-row">
            <div>
              <b>Bản tin nhịp sáng</b>
              <span>Tóm tắt lịch trình mỗi sáng.</span>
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
                  {cham ? <NutGio label="Giờ gửi bản tin sáng" value={digestInput} onPick={(v) => {
                    setDigestInput(v);
                    setDigestErr('');
                  }} /> : <input
                    type="text"
                    inputMode="numeric"
                    placeholder="hh:mm"
                    maxLength={5}
                    lang="vi"
                    className="nseg-time"
                    aria-label="Giờ gửi bản tin sáng tùy chỉnh"
                    value={digestInput}
                    onChange={(e) => {
                      setDigestInput(e.target.value);
                      setDigestErr('');
                    }}
                  />}
                </label>
              </PresetBarWithCustom>
            </div>
          )}

          <div className="notify-demo">
            <details ref={preview}>
              <summary>Xem mẫu</summary>
              <div className="notify-demo-copy">
                <img src="/icon-192.png?v=e2" alt="" width={32} height={32} />
                <div>
                  <b>{notify.morningDigest ? PREVIEW_DIGEST.title : sampleText.title}</b>
                  {(notify.morningDigest ? PREVIEW_DIGEST.body : sampleText.body) && <p>{notify.morningDigest ? PREVIEW_DIGEST.body : sampleText.body}</p>}
                </div>
              </div>
            </details>
            <button type="button" className={btn} disabled={testing} onClick={() => void sendTestNotice()}>
              {testing ? 'Đang gửi thử…' : 'Gửi thử thông báo'}
            </button>
          </div>
          {testStatus && <p className="notify-hint" role="status">{testStatus}</p>}
        </>
      )}

      {appBadgeSupported() && (
        <div className="notify-row">
          <div>
            <b>Số trên biểu tượng app</b>
            <span>Hiện số việc hôm nay chưa xong.</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={notify.badge !== false}
            aria-label="Hiện số việc trên biểu tượng app"
            className={`nsw${notify.badge !== false ? ' on' : ''}`}
            onClick={() =>
              patch(notify.badge !== false ? 'Đã tắt số trên biểu tượng app' : 'Đã bật số trên biểu tượng app', {
                badge: notify.badge === false,
              })
            }
          >
            <i />
          </button>
        </div>
      )}

      {contextHint && <p className="notify-hint">{contextHint}</p>}
      {install && (
        <>
          <button
            type="button"
            className="notify-install-btn"
            aria-expanded={mobile ? undefined : guideOpen}
            aria-haspopup={mobile ? 'dialog' : undefined}
            onClick={() => setGuideOpen((v) => !v)}
          >
            Xem cách thêm vào Màn hình chính
          </button>
          {mobile ? (
            <InstallGuideSheet
              open={guideOpen}
              onClose={() => setGuideOpen(false)}
              onDone={() => {
                setGuideOpen(false);
                dismissInstall();
              }}
            />
          ) : (
            guideOpen && (
              <div className="notify-install-guide">
                <InstallGuide />
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
