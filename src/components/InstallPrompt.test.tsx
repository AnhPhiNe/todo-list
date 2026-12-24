import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readInstallPref, snoozeInstall, useInstall, useInstallPref, type BeforeInstallPromptEvent } from '../lib/install';
import { useAuth } from '../store/auth';
import { InstallHelpSheet, MobileInstallCard, RailInstallCard } from './InstallPrompt';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
/** Chrome trên máy không phải Android: vẫn cài kiểu trình duyệt */
const CHROMEOS = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const THREADS = `${IPHONE} Barcelona 330.0.0`;

function useUa(ua: string) {
  vi.stubGlobal('navigator', { ...navigator, userAgent: ua, maxTouchPoints: 5 });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // đã mở Nhịp từ hôm trước: tính là khoảnh khắc tích cực
  localStorage.setItem('nhip.install.firstSeen', '2020-01-01');
  useInstall.setState({ deferred: null, installed: false });
  useInstallPref.setState({ pref: {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('MobileInstallCard', () => {
  it('iPhone Safari: mời xem cách thêm, mở bảng 3 bước', () => {
    useUa(IPHONE);
    render(<MobileInstallCard busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Xem cách cài' }));
    expect(screen.getByRole('dialog', { name: 'Cài Nhịp lên điện thoại' })).toBeInTheDocument();
    expect(screen.getByText('Chạm nút Chia sẻ')).toBeInTheDocument();
    expect(screen.getByText('Mở Nhịp từ biểu tượng mới')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mình đã thêm rồi' }));
    expect(readInstallPref().off).toBe(true);
  });

  it('Chrome có sự kiện cài: nút Cài Nhịp gọi prompt()', () => {
    useUa(CHROMEOS);
    const prompt = vi.fn(() => Promise.resolve());
    const e = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'dismissed' as const }) });
    useInstall.setState({ deferred: e as BeforeInstallPromptEvent });
    render(<MobileInstallCard busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cài Nhịp' }));
    expect(prompt).toHaveBeenCalledOnce();
  });

  it('Android: nút Tải app mở hướng dẫn, không gọi hộp cài của trình duyệt', () => {
    useUa(CHROME);
    render(<MobileInstallCard busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tải app' }));
    expect(screen.getByRole('link', { name: 'Tải app' })).toBeTruthy();
  });

  it('Chrome chưa có sự kiện cài thì không hiện gì', () => {
    useUa(CHROMEOS);
    const { container } = render(<MobileInstallCard busy={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('Để sau thì ẩn ngay; đang bận thì chưa hiện', () => {
    useUa(IPHONE);
    const { rerender } = render(<MobileInstallCard busy />);
    expect(screen.queryByRole('region', { name: 'Cài Nhịp lên điện thoại' })).toBeNull();
    rerender(<MobileInstallCard busy={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(screen.queryByRole('region', { name: 'Cài Nhịp lên điện thoại' })).toBeNull();
    expect(readInstallPref().snoozedUntil).toBeGreaterThan(Date.now());
    // lần đầu còn mời lại sau 7 ngày, lần thứ hai thì thôi hẳn
    expect(readInstallPref().off).toBe(false);
    snoozeInstall();
    expect(readInstallPref().off).toBe(true);
  });

  it('iPhone chưa đăng nhập: nhắc đăng nhập trước vì app trên Màn hình chính có bộ nhớ riêng', () => {
    useUa(IPHONE);
    useAuth.setState({ configured: true, user: null });
    const { rerender } = render(<InstallHelpSheet kind="ios" onClose={() => {}} />);
    expect(screen.getByRole('note')).toHaveTextContent('Bạn nên đăng nhập trước');
    act(() => useAuth.setState({ user: { id: 'u1' } as never }));
    rerender(<InstallHelpSheet kind="ios" onClose={() => {}} />);
    expect(screen.queryByRole('note')).toBeNull();
    useAuth.setState({ configured: false, user: null });
  });

  it('trong Threads: không mời cài mà nhắc mở bằng Safari/Chrome', () => {
    useUa(THREADS);
    render(<MobileInstallCard busy={false} />);
    expect(screen.getByRole('note')).toHaveTextContent('Mở bằng Safari / Chrome');
    expect(screen.queryByRole('button', { name: /Cài Nhịp|Xem cách cài/ })).toBeNull();
  });

  it('mở từ Threads lần đầu (chưa làm gì): nhắc mở bằng Safari/Chrome ngay', () => {
    localStorage.removeItem('nhip.install.firstSeen');
    useUa(THREADS);
    render(<MobileInstallCard busy={false} />);
    expect(screen.getByRole('note')).toHaveTextContent('Mở bằng Safari / Chrome');
  });

  it('chưa có khoảnh khắc tích cực thì chưa mời', () => {
    localStorage.removeItem('nhip.install.firstSeen');
    useUa(IPHONE);
    const { container } = render(<MobileInstallCard busy={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('RailInstallCard', () => {
  it('máy tính chỉ hiện khi có sự kiện cài', () => {
    useUa('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36');
    const { container, rerender } = render(<RailInstallCard busy={false} />);
    expect(container).toBeEmptyDOMElement();
    const e = Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'accepted' as const }) });
    useInstall.setState({ deferred: e as unknown as BeforeInstallPromptEvent });
    rerender(<RailInstallCard busy={false} />);
    expect(screen.getByRole('button', { name: 'Cài Nhịp lên máy' })).toBeInTheDocument();
  });
});

describe('InstallHelpSheet (Menu > Cài Nhịp)', () => {
  it('iPhone hiện 3 bước Chia sẻ; trong Threads nhắc mở bằng Safari/Chrome và có nút Sao chép link', () => {
    useUa(IPHONE);
    const { rerender } = render(<InstallHelpSheet kind="ios" onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Cài Nhịp lên điện thoại' })).toHaveTextContent('Chạm nút Chia sẻ');
    rerender(<InstallHelpSheet kind="inapp" onClose={() => {}} />);
    const sheet = screen.getByRole('dialog', { name: 'Cài Nhịp lên điện thoại' });
    expect(sheet).toHaveTextContent('Mở Nhịp bằng Safari hoặc Chrome');
    expect(within(sheet).getByRole('button', { name: 'Sao chép link' })).toBeInTheDocument();
  });
});

describe('tải app Android', () => {
  it('có link tải và ba bước', () => {
    render(<InstallHelpSheet kind="apk" onClose={() => {}} />);
    expect(screen.getAllByRole('link', { name: 'Tải app' })[0]).toHaveAttribute('href', 'https://nhip.io.vn/tai/Nhip.apk');
    expect(screen.getAllByText('Mở tệp vừa tải').length).toBeGreaterThan(0);
  });
});
