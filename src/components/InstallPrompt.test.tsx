import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useInstall, useInstallPref } from '../lib/install';
import { useAuth } from '../store/auth';
import { InstallHelpSheet } from './InstallPrompt';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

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

describe('bảng hướng dẫn', () => {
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
