import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readInstallPref, useInstall, useInstallPref, type BeforeInstallPromptEvent } from '../lib/install';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { BangCai, CHO_HEN_MS, CHO_MO_MS, MoiCai, NutCaiDau, NutCaiRail } from './MoiCai';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

function may(ua: string, mobile: boolean) {
  vi.stubGlobal('navigator', { ...navigator, userAgent: ua, maxTouchPoints: mobile ? 5 : 0 });
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: mobile && q.includes('max-width: 900px'), media: q, addEventListener() {}, removeEventListener() {} }));
}
const cho = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const hop = () => screen.queryByRole('region', { name: 'Mời cài Nhịp' });
const hen = () => ({ ten: 'Nộp báo cáo', ngay: today(), gio: 1080, nhac: 1070 });
const choCai = () => {
  const prompt = vi.fn(() => Promise.resolve());
  const e = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'accepted' as const }) });
  useInstall.setState({ deferred: e as BeforeInstallPromptEvent, tung: true });
  return prompt;
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('nhip-welcomed', '1');
  localStorage.setItem('nhip-start', 'off');
  localStorage.setItem('nhip.install.firstSeen', '2020-01-01');
  useStore.setState({ toast: null });
  useInstall.setState({ deferred: null, installed: false, tung: false, hen: null, huong: null });
  useInstallPref.setState({ pref: {} });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MoiCai', () => {
  it('iPhone: vừa hẹn giờ một việc thì mời ngay, nói đúng giờ nhắc, rồi mở ba bước', async () => {
    may(IPHONE, true);
    localStorage.setItem('nhip.install.firstSeen', today());
    render(<><MoiCai noi="lam" /><BangCai /></>);
    await cho(CHO_MO_MS + 100);
    expect(hop()).toBeNull();
    act(() => useInstall.setState({ hen: hen() }));
    await cho(CHO_HEN_MS + 50);
    expect(hop()).toHaveTextContent('Muốn Nhịp nhắc bạn lúc 17:50?');
    expect(hop()).toHaveTextContent('Nộp báo cáo');
    fireEvent.click(screen.getByRole('button', { name: 'Xem cách cài' }));
    expect(screen.getByRole('dialog', { name: 'Cài Nhịp lên điện thoại' })).toHaveTextContent('Chạm nút Chia sẻ');
  });

  it('Android: cho xem widget; Để sau thì ẩn và nút đầu trang thu về chữ', async () => {
    may(ANDROID, true);
    render(<><NutCaiDau /><MoiCai noi="nay" /></>);
    expect(screen.getByRole('button', { name: 'Cài app' })).not.toHaveClass('nho');
    await cho(CHO_MO_MS + 100);
    expect(screen.getByRole('img', { name: /Widget/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(hop()).toBeNull();
    expect(readInstallPref().snoozedUntil).toBeGreaterThan(Date.now());
    expect(screen.getByRole('button', { name: 'Cài app' })).toHaveClass('nho');
  });

  it('trong Threads: nhắc mở bằng Safari ngay lần đầu, không có nút Cài app', async () => {
    may(`${IPHONE} Barcelona 330.0.0`, true);
    localStorage.setItem('nhip.install.firstSeen', today());
    render(<><NutCaiDau /><MoiCai noi="nay" /></>);
    await cho(CHO_MO_MS + 100);
    expect(hop()).toHaveTextContent('Mở Nhịp bằng Safari nhé');
    expect(screen.queryByRole('button', { name: 'Cài app' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(hop()).toBeNull();
  });

  it('đang có hộp khác thì chờ, hộp đó đóng mới hiện', async () => {
    may(IPHONE, true);
    const khac = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'at-moi' }));
    render(<MoiCai noi="nay" />);
    await cho(CHO_MO_MS + 100);
    expect(hop()).toBeNull();
    khac.remove();
    await cho(20);
    expect(hop()).not.toBeNull();
  });

  it('mẹo nhỏ chặn lời mời thường, nhưng nhường lời mời ngay sau khi hẹn giờ', async () => {
    may(IPHONE, true);
    const meo = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'meo-nho' }));
    render(<MoiCai noi="nay" />);
    await cho(CHO_MO_MS + 100);
    expect(hop()).toBeNull();
    act(() => useInstall.setState({ hen: hen() }));
    await cho(CHO_HEN_MS + 50);
    expect(hop()).not.toBeNull();
    meo.remove();
  });

  it('máy tính: từ ngày thứ hai, bấm Cài Nhịp là gọi hộp cài của trình duyệt', async () => {
    may(WIN, false);
    const prompt = choCai();
    render(<MoiCai noi="nay" />);
    await cho(CHO_MO_MS + 100);
    fireEvent.click(screen.getByRole('button', { name: 'Cài Nhịp' }));
    expect(prompt).toHaveBeenCalledOnce();
    await cho(20);
    expect(readInstallPref().cai).toBe(true);
    expect(hop()).toBeNull();
  });

  it('Safari trên Mac: chỉ chỗ Thêm vào Dock', async () => {
    may(MAC, false);
    render(<MoiCai noi="nay" />);
    await cho(CHO_MO_MS + 100);
    expect(hop()).toHaveTextContent('Chọn Thêm vào Dock');
  });
});

describe('NutCaiRail', () => {
  it('có khi cài được, mất khi đã cài', () => {
    may(WIN, false);
    const { rerender } = render(<NutCaiRail gon={false} />);
    expect(screen.queryByRole('button', { name: 'Cài app' })).toBeNull();
    act(() => void choCai());
    expect(screen.getByRole('button', { name: 'Cài app' })).toBeInTheDocument();
    act(() => useInstallPref.setState({ pref: { cai: true } }));
    rerender(<NutCaiRail gon={false} />);
    expect(screen.queryByRole('button', { name: 'Cài app' })).toBeNull();
  });
});
