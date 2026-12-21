import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { MobilePlans } from '../mobile/MobilePlans';
import { useAuth, vnToday } from '../store/auth';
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
  return {
    displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 0, aiUsed: 0, aiPaidCredits: 0,
    aiDailyLimit: 3, aiDailyDay: vnToday(), aiDailyUsed: 1, ...over,
  };
}

async function setup(node = <PlansPage />, waitHistory = true) {
  const view = render(<MemoryRouter>{node}</MemoryRouter>);
  if (waitHistory && useAuth.getState().user) {
    await screen.findByText(/Bạn chưa nạp mã nào\.|Gói Nhẹ|Chưa tải được/);
  }
  return view;
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => (name === 'my_credit_keys' ? { data: [], error: null } : { data: null, error: null }));
  useAuth.setState({ user: USER, profile: profile(), feedbackModalOpen: false, refreshProfile: vi.fn(async () => {}) });
});

afterEach(() => {
  cleanup();
  useAuth.setState({ user: null, profile: null });
});

describe('Trang Lượt Trợ lý', () => {
  it('hiện lượt còn hôm nay, lúc làm mới, lời nhắn của người làm Nhịp; không còn gói hay giá', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Lượt Trợ lý' })).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('Mỗi ngày 3 lượt miễn phí, làm mới lúc 0 giờ.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Đôi lời từ người làm Nhịp' })).toBeInTheDocument();
    expect(screen.getByText(/cần thêm lượt để trải nghiệm kỹ hơn, cứ nhắn mình qua Threads/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/29\.000đ|59\.000đ|Mua gói|mua gói|Lợi hơn/);
    expect(screen.queryByText(/lượt dự phòng/)).toBeNull();
    expect(screen.getByText('Bạn chưa nạp mã nào.')).toBeInTheDocument();
    // lịch sử nạp và hỏi nhanh là mục bấm để mở, mặc định đóng
    const folds = Array.from(document.querySelectorAll('details.pl-fold'));
    expect(folds.map((d) => d.querySelector('summary')?.textContent)).toEqual(['Lịch sử nạp', 'Hỏi nhanh']);
    expect(folds.every((d) => !(d as HTMLDetailsElement).open)).toBe(true);
    expect(screen.getByText('Lượt làm mới khi nào?')).toBeInTheDocument();
    // chưa từng mua thì không nói chuyện hoàn tiền
    expect(screen.queryByText('Hoàn tiền?')).toBeNull();
  });

  it('còn lượt dự phòng (lượt mua cũ, lượt từ mã) thì cộng vào và nói rõ; có lượt mua thì có mục hoàn tiền', async () => {
    useAuth.setState({ profile: profile({ aiCredits: 5, aiUsed: 3, aiPaidCredits: 60 }) });
    await setup(<PlansPage />, false);
    expect(screen.getByText('64')).toBeInTheDocument();
    expect(screen.getByText('Thêm 62 lượt dự phòng, không hết hạn.')).toBeInTheDocument();
    expect(screen.getByText('Lượt thử cũ và lượt tặng')).toBeInTheDocument();
    expect(screen.getByText('Hoàn tiền?')).toBeInTheDocument();
    expect(screen.getByText(/^Chưa dùng lượt nào, trong 7 ngày/)).toHaveClass('pl-line');
  });

  it('nhắn xin thêm lượt: bước 1 ở lại Nhịp, chép lời nhắn có mã tài khoản; bước 2 "Mở Threads" mới mở tab mới', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Nhắn mình qua Threads' }));
    expect(open).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith('Chào Nhịp, mình muốn xin thêm lượt Trợ lý để trải nghiệm. Mã tài khoản: A1B2-C3D4.');
    const panel = screen.getByRole('region', { name: 'Nhắn xin thêm lượt' });
    expect(panel).toHaveTextContent(/bấm Nhắn tin/);
    expect(await screen.findByText('Đã chép lời nhắn cho bạn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mở Threads' }));
    expect(open).toHaveBeenCalledWith('https://www.threads.com/@a.fee_1011', '_blank', 'noopener,noreferrer');
    expect(screen.getAllByText('A1B2-C3D4')).toHaveLength(1);
    open.mockRestore();
  });

  it('hết lượt hôm nay thì thẻ số dư báo lúc có lượt mới và chuyển màu', async () => {
    useAuth.setState({ profile: profile({ aiDailyUsed: 3 }) });
    await setup();
    expect(screen.getByText('Hôm nay bạn đã dùng hết 3 lượt. Lượt mới có lúc 0 giờ.')).toBeInTheDocument();
    expect(document.querySelector('.pl-hero--out')).not.toBeNull();
  });

  it('ô nhập mã thu gọn thành dòng "Có mã thêm lượt?", bấm mới mở và đưa con trỏ vào ô', async () => {
    await setup();
    const toggle = screen.getByRole('button', { name: /Có mã thêm lượt/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Nhập mã')).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Nhập mã')).toBeVisible();
    expect(screen.getByLabelText('Nhập mã')).toHaveFocus();
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Nhập mã')).not.toBeVisible();
  });

  it('miễn lượt thì thẻ số dư ghi Không giới hạn', async () => {
    useAuth.setState({ profile: profile({ aiTrialExempt: true }) });
    await setup();
    expect(screen.getByText('Không giới hạn')).toBeInTheDocument();
    expect(screen.getByText('Miễn lượt thử AI')).toBeInTheDocument();
  });

  it('mã sai định dạng không gọi RPC và báo ngay', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: /Có mã thêm lượt/ }));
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
    await setup();
    fireEvent.click(screen.getByRole('button', { name: /Có mã thêm lượt/ }));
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
    await setup();
    fireEvent.click(screen.getByRole('button', { name: /Có mã thêm lượt/ }));
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Mã không đúng hoặc đã được dùng.')).toBeInTheDocument();
    expect(useAuth.getState().refreshProfile).not.toHaveBeenCalled();
  });

  it('nhập sai quá nhiều lần', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'redeem_credit_key' ? { data: { ok: false, reason: 'rate_limited' }, error: null } : { data: [], error: null },
    );
    await setup();
    fireEvent.click(screen.getByRole('button', { name: /Có mã thêm lượt/ }));
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Bạn nhập sai nhiều lần, thử lại sau 1 giờ.')).toBeInTheDocument();
  });

  it('khách chưa đăng nhập thấy lời nhắn và nút đăng nhập, không có số dư hay ô nhập mã', async () => {
    useAuth.setState({ user: null, profile: null, authModalOpen: false });
    await setup(<PlansPage />, false);
    expect(screen.getByText('Đăng nhập để dùng 3 lượt Trợ lý miễn phí mỗi ngày.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nhắn mình qua Threads' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Nhập mã')).toBeNull();
    expect(screen.queryByText(/Mã tài khoản/)).toBeNull();
    expect(screen.queryByText('Lịch sử nạp')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(useAuth.getState().authModalOpen).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('bản điện thoại dùng cùng nội dung', async () => {
    await setup(<MobilePlans />);
    expect(screen.getByRole('heading', { level: 1, name: 'Lượt Trợ lý' })).toBeInTheDocument();
    expect(screen.getByText('Mỗi ngày 3 lượt miễn phí, làm mới lúc 0 giờ.')).toBeInTheDocument();
  });
});
