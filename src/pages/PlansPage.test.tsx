import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { CreditsChip, Rail } from '../components/Rail';
import { MobilePlans } from '../mobile/MobilePlans';
import { useAuth } from '../store/auth';
import { PlansPage } from './PlansPage';

const rpc = vi.hoisted(() => vi.fn());

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { rpc },
  submitFeedback: vi.fn(),
}));

const USER = { id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' } as User;
const CODE = 'NHIP-AB12-CD34-EF56';

function profile(over: Partial<NonNullable<ReturnType<typeof useAuth.getState>['profile']>> = {}) {
  return { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 5, aiUsed: 3, aiPaidCredits: 60, ...over };
}

function setup(node = <PlansPage />) {
  return render(<MemoryRouter>{node}</MemoryRouter>);
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => (name === 'my_credit_keys' ? { data: [], error: null } : { data: null, error: null }));
  useAuth.setState({ user: USER, profile: profile(), feedbackModalOpen: false, refreshProfile: vi.fn(async () => {}) });
});

afterEach(() => {
  useAuth.setState({ user: null, profile: null });
});

describe('Trang Gói và lượt', () => {
  it('hiện số dư, hai gói, mã tài khoản và lời nhắn lượt không hết hạn', async () => {
    setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Gói và lượt' })).toBeInTheDocument();
    expect(screen.getByText('62')).toBeInTheDocument();
    expect(screen.getByText('2 lượt thử · 60 lượt đã mua')).toBeInTheDocument();
    expect(screen.getByText(/Duyệt đề xuất không tốn lượt\. Lượt mua không hết hạn\./)).toBeInTheDocument();
    expect(screen.getByText('29.000đ')).toBeInTheDocument();
    expect(screen.getByText('59.000đ')).toBeInTheDocument();
    expect(screen.getByText(/60 lượt · khoảng 2 lần\/ngày trong 1 tháng/)).toBeInTheDocument();
    expect(screen.getByText('A1B2-C3D4')).toBeInTheDocument();
    expect(screen.getByText('Lượt thử và lượt tặng')).toBeInTheDocument();
    expect(await screen.findByText('Bạn chưa nạp mã nào.')).toBeInTheDocument();
    expect(screen.queryByText(/hoàn tiền/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/cộng dồn/);
  });

  it('liên hệ mua gói mở hộp liên hệ khi chưa có liên kết Threads', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Liên hệ mua gói' }));
    expect(useAuth.getState()).toMatchObject({ feedbackModalOpen: true, feedbackPurpose: 'buy-plan' });
  });

  it('mã sai định dạng không gọi RPC và báo ngay', async () => {
    setup();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('my_credit_keys'));
    rpc.mockClear();
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: 'abc-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText(/NHIP-XXXX-XXXX-XXXX/, { selector: '.pl-result' })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('nhập mã đúng: chuẩn hóa mã, báo đã thêm lượt và đọc lại hồ sơ', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'redeem_credit_key'
        ? { data: { ok: true, credits_added: 60, label: 'Gói Nhẹ', paid_credits: 60, remaining: 62 }, error: null }
        : { data: [{ label: 'Gói Nhẹ', credits: 60, code_tail: 'EF56', redeemed_at: '2026-11-30T03:00:00Z' }], error: null },
    );
    setup();
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: ` ${CODE.toLowerCase()} ` } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Đã thêm 60 lượt')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm 60 lượt');
    expect(rpc).toHaveBeenCalledWith('redeem_credit_key', { p_code: CODE });
    expect(useAuth.getState().refreshProfile).toHaveBeenCalled();
    expect(await screen.findByText('Gói Nhẹ')).toBeInTheDocument();
    expect(screen.getByText('+60 lượt')).toBeInTheDocument();
  });

  it('mã không đúng', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'redeem_credit_key' ? { data: { ok: false, reason: 'invalid' }, error: null } : { data: [], error: null },
    );
    setup();
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Mã không đúng hoặc đã được dùng.')).toBeInTheDocument();
    expect(useAuth.getState().refreshProfile).not.toHaveBeenCalled();
  });

  it('nhập sai quá nhiều lần', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'redeem_credit_key' ? { data: { ok: false, reason: 'rate_limited' }, error: null } : { data: [], error: null },
    );
    setup();
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Bạn nhập sai nhiều lần, thử lại sau 1 giờ.')).toBeInTheDocument();
  });

  it('khách chưa đăng nhập thấy các gói và nút đăng nhập, không có số dư hay ô nhập mã', () => {
    useAuth.setState({ user: null, profile: null, authModalOpen: false });
    setup();
    expect(screen.getByText('29.000đ')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nhập mã')).toBeNull();
    expect(screen.queryByText('Lịch sử nạp')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(useAuth.getState().authModalOpen).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('bản điện thoại dùng cùng nội dung', () => {
    setup(<MobilePlans />);
    expect(screen.getByRole('heading', { level: 1, name: 'Gói và lượt' })).toBeInTheDocument();
    expect(screen.getByText('2 lượt thử · 60 lượt đã mua')).toBeInTheDocument();
  });
});

describe('Chip lượt ở thanh bên', () => {
  it('hiện số lượt còn lại, dẫn tới /goi và có nhãn đầy đủ', () => {
    setup(<CreditsChip />);
    const link = screen.getByRole('link', { name: /Còn 62 lượt Trợ lý/ });
    expect(link).toHaveAttribute('href', '/goi');
    expect(link).toHaveTextContent('✦ Còn 62 lượt');
  });

  it('ẩn khi chưa đăng nhập, hiện khi đã đăng nhập', () => {
    useAuth.setState({ user: null, profile: null });
    const { unmount } = setup(<Rail onAsk={() => {}} onSettings={() => {}} />);
    expect(screen.queryByRole('link', { name: /Gói và lượt/ })).toBeNull();
    unmount();
    useAuth.setState({ user: USER, profile: profile() });
    setup(<Rail onAsk={() => {}} onSettings={() => {}} />);
    expect(screen.getByRole('link', { name: /Còn 62 lượt Trợ lý/ })).toBeInTheDocument();
  });
});
