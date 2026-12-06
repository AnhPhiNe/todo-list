import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../store/auth';
import { FeedbackModal } from './FeedbackModal';

const { submit } = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock('../lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/supabase')>()),
  submitFeedback: submit,
}));

const renderAt = (path = '/lich') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <FeedbackModal />
    </MemoryRouter>,
  );

beforeEach(() => {
  submit.mockReset();
  submit.mockResolvedValue({ ok: true });
  // bản live: đã gắn Supabase nhưng khách chưa đăng nhập
  useAuth.setState({ configured: true, feedbackModalOpen: true, feedbackPurpose: 'general', user: null, profile: null });
});
afterAll(() => useAuth.setState({ configured: false, feedbackModalOpen: false }));

describe('FeedbackModal cho khách chưa đăng nhập', () => {
  it('gửi được góp ý, kèm trang và loại thiết bị, không gắn tài khoản', async () => {
    renderAt('/lich');
    expect(screen.queryByRole('button', { name: /Đăng nhập Google/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Không cần đăng nhập/)).toBeInTheDocument();
    const box = screen.getByLabelText('Nội dung góp ý');
    expect(box).toHaveAttribute('maxLength', '1500');
    fireEvent.change(box, { target: { value: 'Mong có chế độ tối dịu hơn.' } });
    const send = screen.getByRole('button', { name: 'Gửi góp ý' });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    expect(submit).toHaveBeenCalledOnce();
    expect(submit.mock.calls[0][0]).toMatchObject({
      kind: 'idea',
      message: 'Mong có chế độ tối dịu hơn.',
      page: '/lich',
      viewport: expect.stringMatching(/^(desktop|mobile)$/),
      userId: null,
    });
  });

  it('báo lỗi gấp của khách kèm trang, thiết bị và ghi rõ chưa đăng nhập', async () => {
    useAuth.setState({ feedbackPurpose: 'urgent-bug' });
    renderAt('/hom-nay');
    const box = screen.getByLabelText('Mô tả lỗi gấp');
    expect(Number(box.getAttribute('maxLength'))).toBeLessThanOrEqual(1300);
    fireEvent.change(box, { target: { value: 'Bấm lưu thì trắng màn hình.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo lỗi' }));
    await waitFor(() => expect(submit).toHaveBeenCalledOnce());
    const sent = submit.mock.calls[0][0] as { kind: string; message: string; userId: unknown };
    expect(sent.kind).toBe('bug');
    expect(sent.userId).toBeNull();
    expect(sent.message).toMatch(/^\[Khẩn\] Bấm lưu thì trắng màn hình\.\nTrang: \/hom-nay · Thiết bị: (desktop|mobile) · Mã tài khoản: chưa đăng nhập$/);
  });

  it('hiện lỗi máy chủ trả về (ví dụ gửi quá nhanh) và cho thử lại', async () => {
    submit.mockResolvedValueOnce({ ok: false, error: 'Bạn vừa gửi góp ý gần đây. Hãy thử lại sau ít phút nhé.' });
    renderAt();
    fireEvent.change(screen.getByLabelText('Nội dung góp ý'), { target: { value: 'Góp ý thứ hai liền tay.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi góp ý' }));
    await waitFor(() => expect(screen.getByText(/Bạn vừa gửi góp ý gần đây/)).toBeInTheDocument());
    expect(screen.queryByText('Cảm ơn bạn nhiều!')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gửi góp ý' })).toBeEnabled();
  });

  it('mua gói vẫn cần đăng nhập để biết cộng lượt cho ai', () => {
    useAuth.setState({ feedbackPurpose: 'buy-plan' });
    renderAt();
    fireEvent.click(screen.getByRole('button', { name: /^Nhẹ/ }));
    fireEvent.change(screen.getByLabelText('Cách để mình nhắn lại'), { target: { value: '@khach' } });
    expect(screen.getByRole('button', { name: 'Gửi yêu cầu' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đăng nhập Google để gửi' })).toBeInTheDocument();
  });

  it('câu hỏi ý định trả phí vẫn cần đăng nhập', () => {
    useAuth.setState({ feedbackPurpose: 'plan-interest' });
    renderAt();
    fireEvent.click(screen.getByRole('button', { name: 'Cần dùng thêm' }));
    expect(screen.getByRole('button', { name: 'Gửi góp ý' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Đăng nhập Google để gửi' })).toBeInTheDocument();
  });
});
