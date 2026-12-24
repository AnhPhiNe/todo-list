import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SNOOZE_DAYS,
  dismissInstall,
  initInstallPrompt,
  installOffer,
  isIosNonSafari,
  isPositiveMoment,
  promptInstall,
  readInstallPref,
  recordFirstSeen,
  shouldShowInstallCard,
  snoozeInstall,
  useInstall,
  useInstallPref,
  type BeforeInstallPromptEvent,
  type InstallEnv,
} from './install';

const BASE: InstallEnv = { standalone: false, inApp: false, ios: false, canPrompt: false, installed: false };
const DAY = 86_400_000;

function fakePrompt(outcome: 'accepted' | 'dismissed') {
  const e = new Event('beforeinstallprompt') as BeforeInstallPromptEvent;
  const prompt = vi.fn(() => Promise.resolve());
  Object.assign(e, { prompt, userChoice: Promise.resolve({ outcome }) });
  return { e, prompt };
}

beforeEach(() => {
  localStorage.clear();
  useInstall.setState({ deferred: null, installed: false });
  useInstallPref.setState({ pref: {} });
});
afterEach(() => localStorage.clear());

describe('installOffer', () => {
  it('đang chạy standalone hoặc đã cài thì không mời', () => {
    expect(installOffer({ ...BASE, standalone: true, ios: true })).toBe('none');
    expect(installOffer({ ...BASE, installed: true, canPrompt: true })).toBe('none');
  });
  it('trình duyệt nhúng ưu tiên nhắc mở bằng Safari/Chrome, kể cả trên iPhone', () => {
    expect(installOffer({ ...BASE, inApp: true, ios: true })).toBe('inapp');
    expect(installOffer({ ...BASE, inApp: true, canPrompt: true })).toBe('inapp');
  });
  it('iPhone dùng hướng dẫn, Chrome/Edge có sự kiện thì dùng prompt, còn lại không hiện', () => {
    expect(installOffer({ ...BASE, ios: true })).toBe('ios');
    expect(installOffer({ ...BASE, canPrompt: true })).toBe('prompt');
    expect(installOffer(BASE)).toBe('none');
    // Android: tải app, kể cả khi trình duyệt cho cài kiểu web; trong Threads thì vẫn nhắc mở trình duyệt trước
    expect(installOffer({ ...BASE, apk: true, canPrompt: true })).toBe('apk');
    expect(installOffer({ ...BASE, apk: true, inApp: true })).toBe('inapp');
    expect(installOffer({ ...BASE, apk: true, standalone: true })).toBe('none');
  });
});

describe('shouldShowInstallCard', () => {
  const now = Date.UTC(2026, 11, 6, 9);
  const gate = { offer: 'prompt' as const, pref: {}, now, positive: true, busy: false };

  it('chỉ hiện sau khoảnh khắc tích cực và khi không bận', () => {
    expect(shouldShowInstallCard(gate)).toBe(true);
    expect(shouldShowInstallCard({ ...gate, positive: false })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, busy: true })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, offer: 'none' })).toBe(false);
  });
  it('Để sau thì ẩn đúng 7 ngày', () => {
    const pref = { snoozedUntil: now + SNOOZE_DAYS * DAY };
    expect(shouldShowInstallCard({ ...gate, pref, now: now + 6 * DAY })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, pref, now: now + 7 * DAY })).toBe(true);
  });
  it('đã đóng hẳn hoặc đã cài thì không hiện lại', () => {
    expect(shouldShowInstallCard({ ...gate, pref: { off: true } })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, offer: 'ios', pref: { off: true } })).toBe(false);
  });
  it('nhắc trình duyệt nhúng không bị lượt Để sau của lời mời cài chặn, nhưng vẫn chờ lúc rảnh', () => {
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', pref: { off: true } })).toBe(true);
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', busy: true })).toBe(false);
    // mở từ Threads/Facebook: nhắc ngay lần đầu, không chờ khoảnh khắc tích cực
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', positive: false })).toBe(true);
  });
});

describe('khoảnh khắc tích cực', () => {
  it('xong một việc hôm nay, hoặc mở lại vào ngày khác', () => {
    const today = '2026-12-06';
    expect(isPositiveMoment([], today, today)).toBe(false);
    expect(isPositiveMoment([{ status: 'done', doneAt: '2026-12-05' }], today, today)).toBe(false);
    expect(isPositiveMoment([{ status: 'scheduled', doneAt: undefined }], today, today)).toBe(false);
    expect(isPositiveMoment([{ status: 'done', doneAt: today }], today, today)).toBe(true);
    expect(isPositiveMoment([], today, '2026-12-04')).toBe(true);
  });
  it('ghi ngày mở đầu tiên một lần', () => {
    expect(recordFirstSeen('2026-12-01')).toBe('2026-12-01');
    expect(recordFirstSeen('2026-12-06')).toBe('2026-12-01');
  });
});

describe('lưu lựa chọn', () => {
  it('Để sau ghi mốc 7 ngày, đóng hẳn ghi off, cả hai cập nhật ngay cho giao diện', () => {
    const now = 1_000_000;
    snoozeInstall(now);
    expect(readInstallPref().snoozedUntil).toBe(now + 7 * DAY);
    expect(useInstallPref.getState().pref.snoozedUntil).toBe(now + 7 * DAY);
    dismissInstall();
    expect(readInstallPref()).toMatchObject({ off: true, snoozedUntil: now + 7 * DAY });
    expect(useInstallPref.getState().pref.off).toBe(true);
  });
  it('dữ liệu hỏng thì coi như chưa chọn gì', () => {
    localStorage.setItem('nhip.install', '{hỏng');
    expect(readInstallPref()).toEqual({});
  });
});

describe('beforeinstallprompt', () => {
  it('bắt sự kiện, chặn thanh mặc định và ẩn vĩnh viễn khi appinstalled', () => {
    initInstallPrompt();
    const { e } = fakePrompt('dismissed');
    const prevent = vi.spyOn(e, 'preventDefault');
    window.dispatchEvent(e);
    expect(prevent).toHaveBeenCalled();
    expect(useInstall.getState().deferred).toBe(e);
    window.dispatchEvent(new Event('appinstalled'));
    expect(useInstall.getState()).toMatchObject({ deferred: null, installed: true });
    expect(readInstallPref().off).toBe(true);
  });
  it('đồng ý cài thì không mời lại; từ chối thì tạm ẩn 7 ngày', async () => {
    const yes = fakePrompt('accepted');
    useInstall.setState({ deferred: yes.e });
    expect(await promptInstall()).toBe('accepted');
    expect(yes.prompt).toHaveBeenCalledOnce();
    expect(useInstall.getState().deferred).toBeNull();
    expect(readInstallPref().off).toBe(true);

    localStorage.clear();
    const no = fakePrompt('dismissed');
    useInstall.setState({ deferred: no.e });
    expect(await promptInstall()).toBe('dismissed');
    expect(readInstallPref().off).toBe(false);
    expect(readInstallPref().snoozedUntil).toBeGreaterThan(Date.now() + 6 * DAY);
  });
  it('không có sự kiện thì không làm gì', async () => {
    expect(await promptInstall()).toBe('unavailable');
  });
});

it('nhận ra trình duyệt khác Safari trên iPhone', () => {
  expect(isIosNonSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) CriOS/124.0 Mobile/15E148 Safari/604.1')).toBe(true);
  expect(isIosNonSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1')).toBe(false);
});
