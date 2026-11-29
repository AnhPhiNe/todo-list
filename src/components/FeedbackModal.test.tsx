import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../store/auth';
import type { User } from '@supabase/supabase-js';
import { FeedbackModal } from './FeedbackModal';

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ feedbackModalOpen: true, feedbackPurpose: 'general', user: null, profile: null });
});

describe('FeedbackModal', () => {
  it('cho chọn loại, cảm nhận, nhập nội dung và gửi góp ý cục bộ thành công', async () => {
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <FeedbackModal />
      </MemoryRouter>,
    );

    expect(screen.getByRole('dialog', { name: 'Góp ý cho Nhịp' })).toBeInTheDocument();
    expect(screen.getByText(/\/lich/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Báo lỗi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tuyệt' }));

    const submit = screen.getByRole('button', { name: 'Gửi góp ý' });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nội dung góp ý'), {
      target: { value: 'Giao diện rất mượt, mong sớm có thông báo nhắc lịch.' },
    });
    fireEvent.change(screen.getByLabelText('Liên hệ (không bắt buộc)'), {
      target: { value: '@tester' },
    });

    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem('nhip-local-feedback') || '[]') as Array<{
      kind: string;
      mood: number;
      page: string;
      contact: string;
    }>;
    expect(saved).toHaveLength(1);
    expect(saved[0].kind).toBe('bug');
    expect(saved[0].mood).toBe(4);
    expect(saved[0].page).toBe('/lich');
    expect(saved[0].contact).toBe('@tester');
  });

  it('ghi nhận ý định dùng bản trả phí dưới dạng góp ý', async () => {
    useAuth.setState({ user: { id: 'beta-user' } as User, feedbackPurpose: 'plan-interest' });
    render(<MemoryRouter><FeedbackModal /></MemoryRouter>);
    expect(screen.getByRole('dialog', { name: 'Góp ý cách xếp lại lịch' })).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Gửi góp ý' });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cần dùng thêm' }));
    fireEvent.change(screen.getByRole('textbox', { name: /Lợi ích đáng trả phí/ }), { target: { value: 'Bớt phải xếp lịch lại.' } });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    const saved = JSON.parse(localStorage.getItem('nhip-local-feedback') || '[]');
    expect(saved).toMatchObject([{ kind: 'idea', user_id: 'beta-user', message: 'Ý định trả phí cho xếp lại lịch: Cần dùng thêm\nBớt phải xếp lịch lại.' }]);
  });

  const free = { displayName: null, avatarUrl: null, plan: 'free' as const, aiCredits: 10, aiUsed: 1 };

  it('mời nhận 5 lượt cho góp ý đầu tiên và nói rõ thông tin liên hệ được lưu', () => {
    useAuth.setState({ user: { id: 'beta-user' } as User, profile: free });
    render(<MemoryRouter><FeedbackModal /></MemoryRouter>);
    expect(screen.getByText('Góp ý đầu tiên (từ 20 ký tự) được tặng thêm 5 lượt Trợ lý.')).toBeInTheDocument();
    expect(screen.getByText(/Nhịp lưu thông tin này cùng góp ý/)).toBeInTheDocument();
  });

  it('ẩn lời mời khi đã nhận lượt tặng', () => {
    useAuth.setState({ user: { id: 'beta-user' } as User, profile: { ...free, feedbackBonusGranted: true } });
    render(<MemoryRouter><FeedbackModal /></MemoryRouter>);
    expect(screen.queryByText(/được tặng thêm 5 lượt/)).not.toBeInTheDocument();
  });

  it('đọc lại hồ sơ sau khi gửi và báo lượt vừa được tặng', async () => {
    const original = useAuth.getState().refreshProfile;
    const refresh = vi.fn(async () => useAuth.getState().setQuota({ credits: 15 }));
    useAuth.setState({ user: { id: 'beta-user' } as User, profile: free, refreshProfile: refresh });
    render(<MemoryRouter><FeedbackModal /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Nội dung góp ý'), { target: { value: 'Mong có nhắc lịch trước giờ học 15 phút.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi góp ý' }));
    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByText(/Bạn được tặng thêm 5 lượt Trợ lý/)).toBeInTheDocument();
    useAuth.setState({ refreshProfile: original });
  });
});
