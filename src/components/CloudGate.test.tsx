import { act, render, screen } from '@testing-library/react';
import type { Session, User } from '@supabase/supabase-js';
import { CLOUD_WAIT_MS, CloudGate } from './CloudGate';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

const user = { id: 'u1', email: 'a@b.c', user_metadata: {} } as unknown as User;
const session = { user, access_token: 't' } as unknown as Session;

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ cloudVersion: null });
  useAuth.setState({ session: null, user: null, profile: null, syncState: 'idle', lastSyncedAt: null });
});
afterEach(() => vi.useRealTimers());

const gate = () => render(<CloudGate><p>Việc của bạn</p></CloudGate>);

describe('Khung chờ dữ liệu đám mây', () => {
  it('khách chưa đăng nhập thấy dữ liệu ngay', () => {
    gate();
    expect(screen.getByText('Việc của bạn')).toBeInTheDocument();
    expect(screen.queryByTestId('cloud-gate')).toBeNull();
  });

  it('đã đăng nhập, máy chưa kéo dữ liệu lần đầu: hiện khung xám dạng danh sách, rồi dữ liệu khi đồng bộ xong', () => {
    useAuth.setState({ session, user, syncState: 'syncing' });
    gate();
    const skel = screen.getByTestId('cloud-gate');
    expect(skel.querySelectorAll('.skel-row').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByRole('status', { name: /Đang tải dữ liệu/ })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Việc của bạn')).toBeNull();
    act(() => useAuth.getState().setSyncState('synced'));
    expect(screen.getByText('Việc của bạn')).toBeInTheDocument();
    expect(screen.queryByTestId('cloud-gate')).toBeNull();
  });

  it('máy đã từng đồng bộ (có phiên bản cục bộ) thì hiện dữ liệu trên máy ngay, không nháy khung xám', () => {
    useAuth.setState({ session, user, syncState: 'syncing' });
    useStore.setState({ cloudVersion: 4 });
    gate();
    expect(screen.getByText('Việc của bạn')).toBeInTheDocument();
  });

  it('lỗi mạng thì thôi chờ và hiện dữ liệu trên máy', () => {
    useAuth.setState({ session, user, syncState: 'syncing' });
    gate();
    expect(screen.getByTestId('cloud-gate')).toBeInTheDocument();
    act(() => useAuth.getState().setSyncState('error'));
    expect(screen.getByText('Việc của bạn')).toBeInTheDocument();
  });

  it('chờ quá lâu thì hiện dữ liệu trên máy', () => {
    vi.useFakeTimers();
    useAuth.setState({ session, user, syncState: 'idle' });
    gate();
    expect(screen.getByTestId('cloud-gate')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(CLOUD_WAIT_MS + 50);
    });
    expect(screen.getByText('Việc của bạn')).toBeInTheDocument();
  });
});
