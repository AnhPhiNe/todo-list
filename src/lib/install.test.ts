import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SNOOZE_DAYS,
  caiMayTinh,
  ghiHenNhac,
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
  useInstall.setState({ deferred: null, installed: false, tung: false, hen: null, huong: null });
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
  it('Để sau thì ẩn đúng tới mốc đã ghi', () => {
    const pref = { snoozedUntil: now + 7 * DAY };
    expect(shouldShowInstallCard({ ...gate, pref, now: now + 6 * DAY })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, pref, now: now + 7 * DAY })).toBe(true);
  });
  it('đã cài thì không hiện lại', () => {
    expect(shouldShowInstallCard({ ...gate, pref: { cai: true } })).toBe(false);
    expect(shouldShowInstallCard({ ...gate, offer: 'ios', pref: { cai: true } })).toBe(false);
  });
  it('nhắc trình duyệt nhúng không bị lượt Để sau của lời mời cài chặn, nhưng vẫn chờ lúc rảnh', () => {
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', pref: { cai: true } })).toBe(true);
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', busy: true })).toBe(false);
    // mở từ Threads/Facebook: nhắc ngay lần đầu, không chờ khoảnh khắc tích cực
    expect(shouldShowInstallCard({ ...gate, offer: 'inapp', positive: false })).toBe(true);
  });
});

describe('lúc nên mời', () => {
  const hen = { ten: 'Nộp báo cáo', ngay: '2026-12-06', gio: 1080, nhac: 1070 };
  it('vừa hẹn giờ một việc, hoặc mở lại vào ngày khác', () => {
    const today = '2026-12-06';
    expect(isPositiveMoment(today, today, null)).toBe(false);
    expect(isPositiveMoment(today, today, hen)).toBe(true);
    expect(isPositiveMoment(today, '2026-12-04', null)).toBe(true);
  });
  it('chỉ nhớ việc còn kịp nhắc', () => {
    ghiHenNhac(hen, '2026-12-06', 1070);
    expect(useInstall.getState().hen).toBeNull();
    ghiHenNhac(hen, '2026-12-07', 0);
    expect(useInstall.getState().hen).toBeNull();
    ghiHenNhac(hen, '2026-12-06', 1000);
    expect(useInstall.getState().hen).toEqual(hen);
    snoozeInstall();
    expect(useInstall.getState().hen).toBeNull();
  });
  it('ghi ngày mở đầu tiên một lần', () => {
    expect(recordFirstSeen('2026-12-01')).toBe('2026-12-01');
    expect(recordFirstSeen('2026-12-06')).toBe('2026-12-01');
  });
});

describe('lưu lựa chọn', () => {
  it('Để sau thưa dần: 3 ngày, 2 tuần, rồi mỗi tháng, không bao giờ tắt hẳn', () => {
    const now = 1_000_000;
    for (const d of [...SNOOZE_DAYS, 30, 30]) {
      snoozeInstall(now);
      expect(useInstallPref.getState().pref.snoozedUntil).toBe(now + d * DAY);
      expect(readInstallPref().cai).toBe(false);
    }
    dismissInstall();
    expect(readInstallPref().cai).toBe(true);
  });
  it('vừa bấm Tải app thì chờ 2 tuần', () => {
    snoozeInstall(0, 2);
    expect(readInstallPref().snoozedUntil).toBe(14 * DAY);
  });
  it('bản cũ: bấm Để sau hai lần không phải là đã cài', () => {
    localStorage.setItem('nhip.install', JSON.stringify({ off: true, later: 2 }));
    expect(readInstallPref().cai).toBe(false);
    localStorage.setItem('nhip.install', JSON.stringify({ off: true, later: 1 }));
    expect(readInstallPref().cai).toBe(true);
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
    expect(readInstallPref().cai).toBe(true);
  });
  it('đồng ý cài thì không mời lại; từ chối thì như bấm Để sau', async () => {
    const yes = fakePrompt('accepted');
    useInstall.setState({ deferred: yes.e });
    expect(await promptInstall()).toBe('accepted');
    expect(yes.prompt).toHaveBeenCalledOnce();
    expect(useInstall.getState().deferred).toBeNull();
    expect(readInstallPref().cai).toBe(true);

    localStorage.clear();
    const no = fakePrompt('dismissed');
    useInstall.setState({ deferred: no.e });
    expect(await promptInstall()).toBe('dismissed');
    expect(readInstallPref().cai).toBe(false);
    expect(readInstallPref().snoozedUntil).toBeGreaterThan(Date.now() + 2 * DAY);
  });
  it('không có sự kiện thì không làm gì', async () => {
    expect(await promptInstall()).toBe('unavailable');
  });
});

it('nhận ra trình duyệt khác Safari trên iPhone', () => {
  expect(isIosNonSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) CriOS/124.0 Mobile/15E148 Safari/604.1')).toBe(true);
  expect(isIosNonSafari('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile/15E148 Safari/604.1')).toBe(false);
});

it('máy tính: mỗi trình duyệt một cách, Chrome im lặng thì coi như đã cài', () => {
  const o = { deferred: false, tung: false, ios: false, apk: false };
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
  const mac = (v: number) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v}.4 Safari/605.1.15`;
  expect(caiMayTinh(chrome, { ...o, deferred: true, tung: true })).toBe('prompt');
  expect(caiMayTinh(chrome, o)).toBeNull();
  expect(caiMayTinh(chrome, { ...o, tung: true })).toBe('chrome');
  expect(caiMayTinh(mac(17), o)).toBe('mac');
  expect(caiMayTinh(mac(16), o)).toBe('khac');
  expect(caiMayTinh('Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0', o)).toBe('khac');
  expect(caiMayTinh(mac(17), { ...o, ios: true })).toBe('ios');
});
