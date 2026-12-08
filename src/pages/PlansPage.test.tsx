import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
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

describe('Trang Gói và lượt', () => {
  it('hiện số dư, hai gói, giá mỗi lượt, nhãn Lợi hơn và lời nhắn lượt không hết hạn', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Gói và lượt' })).toBeInTheDocument();
    expect(screen.getByText('62')).toBeInTheDocument();
    expect(screen.getByText('2 lượt thử · 60 lượt đã mua')).toBeInTheDocument();
    expect(screen.getByText('Mỗi lượt là một lần nhờ Trợ lý, gửi kèm ảnh tính 2 lượt. Duyệt đề xuất không tốn lượt.')).toBeInTheDocument();
    expect(screen.getByText('29.000đ')).toBeInTheDocument();
    expect(screen.getByText('59.000đ')).toBeInTheDocument();
    expect(screen.getByText('30 lượt Trợ lý')).toBeInTheDocument();
    expect(screen.getByText('75 lượt Trợ lý')).toBeInTheDocument();
    expect(screen.getAllByText('Không hết hạn')).toHaveLength(2);
    expect(screen.getByText('Lợi hơn · −19%')).toBeInTheDocument();
    expect(screen.queryByText(/Tiết kiệm/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/khoảng \d lần|đ\/lượt/);
    expect(screen.getAllByText(/^Lợi hơn/)).toHaveLength(1);
    expect(screen.getByText(/^Lợi hơn/).closest('li')).toHaveTextContent('Pro');
    expect(screen.getByText('Lượt thử và lượt tặng')).toBeInTheDocument();
    expect(screen.getByText('Bạn chưa nạp mã nào.')).toBeInTheDocument();
    // lịch sử nạp và hỏi nhanh là mục bấm để mở, mặc định đóng
    const folds = Array.from(document.querySelectorAll('details.pl-fold'));
    expect(folds.map((d) => d.querySelector('summary')?.textContent)).toEqual(['Lịch sử nạp', 'Hỏi nhanh']);
    expect(folds.every((d) => !(d as HTMLDetailsElement).open)).toBe(true);
    // chính sách hoàn tiền nằm trong Hỏi nhanh, mỗi ý một dòng
    expect(screen.getByText('Hoàn tiền?')).toBeInTheDocument();
    expect(screen.getByText(/^Chưa dùng lượt nào, trong 7 ngày/)).toHaveClass('pl-line');
    expect(screen.getByText(/^Đã dùng một phần, trong 30 ngày/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/cộng dồn/);
  });

  it('liên hệ mua gói: bước 1 ở lại Nhịp và hiện lời nhắn + cách làm; bước 2 "Mở Threads" mới mở tab mới', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'Liên hệ mua gói Pro' }));
    expect(open).not.toHaveBeenCalled();
    const panel = screen.getByRole('region', { name: 'Liên hệ mua gói' });
    expect(panel).toHaveTextContent(/Mình muốn mua gói Pro \(59\.000đ, 75 lượt\)\. Mã tài khoản: A1B2-C3D4\./i);
    expect(panel).toHaveTextContent(/bấm Nhắn tin/);
    fireEvent.click(screen.getByRole('button', { name: 'Mở Threads' }));
    expect(open).toHaveBeenCalledWith('https://www.threads.com/@a.fee_1011', '_blank', 'noopener,noreferrer');
    expect(useAuth.getState().feedbackModalOpen).toBe(false);
    // bấm thẻ gói khác thì khung đóng, nút Liên hệ đổi theo gói mới
    fireEvent.click(screen.getByRole('button', { name: /^Nhẹ/ }));
    expect(screen.queryByRole('region', { name: 'Liên hệ mua gói' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Liên hệ mua gói Nhẹ' })).toBeInTheDocument();
    open.mockRestore();
  });

  it('mặc định chọn gói lợi hơn; chọn gói khác thì nút mua đổi theo và lời nhắn chép sẵn có tên gói, mã tài khoản', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    await setup();
    const picks = screen.getAllByRole('button', { pressed: true });
    expect(picks).toHaveLength(1);
    expect(picks[0]).toHaveTextContent('Pro');
    fireEvent.click(screen.getByRole('button', { name: /^Nhẹ/ }));
    expect(screen.getByRole('button', { name: /^Nhẹ/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Liên hệ mua gói Nhẹ' }));
    expect(write).toHaveBeenCalledWith(expect.stringMatching(/gói Nhẹ \(29\.000đ, 30 lượt\).*Mã tài khoản: A1B2-C3D4/));
    expect(await screen.findByText('Đã chép lời nhắn mua gói Nhẹ')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('hết lượt thì thẻ số dư báo rõ và chuyển màu', async () => {
    useAuth.setState({ profile: profile({ aiCredits: 3, aiPaidCredits: 0, aiUsed: 3 }) });
    await setup();
    expect(screen.getByText(/^Đã hết lượt\. Liên hệ mua gói/)).toBeInTheDocument();
    expect(document.querySelector('.pl-hero--out')).not.toBeNull();
  });

  it('dòng "Muốn thử thêm?" là một dòng phụ có liên kết Threads tab mới; chỉ một dòng mã tài khoản dùng chung', async () => {
    await setup();
    expect(screen.getByText('Muốn thử thêm?')).toBeInTheDocument();
    expect(screen.getByText(/Kể mình nghe bạn đã dùng Trợ lý thế nào, mình tặng thêm lượt nhé\./)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Muốn thử thêm?' })).toBeNull();
    const link = screen.getByRole('link', { name: 'Nhắn mình qua Threads' });
    expect(link).toHaveAttribute('href', 'https://www.threads.com/@a.fee_1011');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getAllByText('A1B2-C3D4')).toHaveLength(1);
    expect(screen.getAllByText(/Mã tài khoản/)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Sao chép mã tài khoản A1B2-C3D4/ })).toHaveLength(1);
  });

  it('ô nhập mã thu gọn thành dòng "Đã có mã?", bấm mới mở và đưa con trỏ vào ô', async () => {
    await setup();
    const toggle = screen.getByRole('button', { name: /Đã có mã/ });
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
    fireEvent.click(screen.getByRole('button', { name: /Đã có mã/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Đã có mã/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Đã có mã/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Đã có mã/ }));
    fireEvent.change(screen.getByLabelText('Nhập mã'), { target: { value: CODE } });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm lượt' }));
    expect(await screen.findByText('Bạn nhập sai nhiều lần, thử lại sau 1 giờ.')).toBeInTheDocument();
  });

  it('khách chưa đăng nhập thấy các gói và nút đăng nhập, không có số dư hay ô nhập mã', async () => {
    useAuth.setState({ user: null, profile: null, authModalOpen: false });
    await setup(<PlansPage />, false);
    expect(screen.getByText('29.000đ')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nhập mã')).toBeNull();
    expect(screen.queryByText(/Mã tài khoản/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Nhắn mình qua Threads' })).toBeInTheDocument();
    expect(screen.queryByText('Lịch sử nạp')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    expect(useAuth.getState().authModalOpen).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('bản điện thoại dùng cùng nội dung', async () => {
    await setup(<MobilePlans />);
    expect(screen.getByRole('heading', { level: 1, name: 'Gói và lượt' })).toBeInTheDocument();
    expect(screen.getByText('2 lượt thử · 60 lượt đã mua')).toBeInTheDocument();
  });
});
