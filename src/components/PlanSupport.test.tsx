import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { accountCode, fmtVnd, PLANS } from '../lib/plans';
import { useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { FeedbackModal } from './FeedbackModal';
import { NotifySettings } from './NotifySettings';
import { PlanOffer } from './agent/PlanOffer';
import { SupportSection } from './SupportSection';

const USER = { id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' } as User;

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ feedbackModalOpen: false, feedbackPurpose: 'general', user: USER, profile: null });
  useStore.setState({ data: emptyData(), history: [] });
});

it('định dạng giá và mã tài khoản', () => {
  expect(fmtVnd(29000)).toBe('29.000đ');
  expect(fmtVnd(1250000)).toBe('1.250.000đ');
  expect(accountCode(USER.id)).toBe('A1B2-C3D4');
  expect(accountCode(null)).toBe('');
  expect(PLANS.map((p) => p.id)).toEqual(['nhe', 'pro']);
});

describe('PlanOffer khi hết lượt', () => {
  it('hiện hai gói, quy tắc lượt, mã tài khoản và mở hộp liên hệ khi chưa có liên kết Threads', () => {
    render(<PlanOffer variant="desktop" />);
    expect(screen.getByText('Nhẹ')).toBeInTheDocument();
    expect(screen.getByText('Pro')).toBeInTheDocument();
    expect(screen.getByText('29.000đ')).toBeInTheDocument();
    expect(screen.getByText('59.000đ')).toBeInTheDocument();
    expect(screen.getByText(/Duyệt đề xuất không tốn lượt/)).toBeInTheDocument();
    expect(screen.getByText(/không cộng dồn sang tháng sau/)).toBeInTheDocument();
    expect(screen.getByText('A1B2-C3D4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Liên hệ mua gói' }));
    expect(useAuth.getState()).toMatchObject({ feedbackModalOpen: true, feedbackPurpose: 'buy-plan' });
  });

  it('sao chép mã tài khoản', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<PlanOffer variant="mobile" />);
    fireEvent.click(screen.getByRole('button', { name: /Sao chép mã tài khoản/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('A1B2-C3D4'));
    expect(await screen.findByText('Đã chép')).toBeInTheDocument();
  });
});

describe('Hộp góp ý theo mục đích', () => {
  const saved = () => JSON.parse(localStorage.getItem('nhip-local-feedback') || '[]') as Array<{ kind: string; message: string; contact: string | null; page: string }>;

  it('báo lỗi gấp: loại lỗi, tiền tố [Khẩn], kèm trang và mã tài khoản', async () => {
    useAuth.setState({ feedbackModalOpen: true, feedbackPurpose: 'urgent-bug' });
    render(<MemoryRouter initialEntries={['/lich']}><FeedbackModal /></MemoryRouter>);
    expect(screen.getByRole('dialog', { name: 'Báo lỗi gấp' })).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Gửi báo lỗi' });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Mô tả lỗi gấp'), { target: { value: 'Không kéo được việc sang ngày khác.' } });
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    const [row] = saved();
    expect(row.kind).toBe('bug');
    expect(row.message.startsWith('[Khẩn] Không kéo được việc sang ngày khác.')).toBe(true);
    expect(row.message).toContain('Mã tài khoản: A1B2-C3D4');
    expect(row.message).toContain('/lich');
    expect(row.page).toBe('/lich');
  });

  it('liên hệ mua gói: cần chọn gói và cách liên hệ, ghi lại gói cùng mã tài khoản', async () => {
    useAuth.setState({ feedbackModalOpen: true, feedbackPurpose: 'buy-plan' });
    render(<MemoryRouter><FeedbackModal /></MemoryRouter>);
    expect(screen.getByRole('dialog', { name: 'Liên hệ mua gói' })).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Gửi yêu cầu' });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Pro · 59\.000đ/ }));
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Cách để mình nhắn lại'), { target: { value: '@tester' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(screen.getByText('Cảm ơn bạn nhiều!')).toBeInTheDocument());
    const [row] = saved();
    expect(row.kind).toBe('idea');
    expect(row.message).toBe('[Mua gói] Gói Pro (59.000đ/tháng, 150 lượt). Mã tài khoản: A1B2-C3D4');
    expect(row.contact).toBe('@tester');
  });
});

it('mục Hỗ trợ: có câu cam kết, mở báo lỗi gấp, ẩn Threads khi chưa có liên kết', () => {
  const before = vi.fn();
  render(<SupportSection variant="desktop" onBeforeOpen={before} />);
  expect(screen.getByText('Nhịp do một bạn sinh viên làm. Mình thường trả lời trong 24 giờ.')).toBeInTheDocument();
  expect(screen.queryByText('Nhắn qua Threads')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Báo lỗi gấp' }));
  expect(before).toHaveBeenCalled();
  expect(useAuth.getState().feedbackPurpose).toBe('urgent-bug');
});

describe('Cài đặt thông báo', () => {
  it('bật xin quyền rồi lưu cài đặt; đổi số phút và tắt nhắc thói quen', async () => {
    const requestPermission = vi.fn().mockImplementation(async () => {
      Object.defineProperty(Notification, 'permission', { value: 'granted', configurable: true });
      return 'granted';
    });
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default', requestPermission }));
    render(<NotifySettings variant="desktop" />);
    expect(screen.getByText(/cần đăng nhập/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
    await waitFor(() => expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 10, habits: true }));
    expect(requestPermission).toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('button', { name: '30 phút' }));
    expect(useStore.getState().data.settings.notify?.leadMinutes).toBe(30);
    fireEvent.click(screen.getByRole('switch', { name: 'Nhắc thói quen' }));
    expect(useStore.getState().data.settings.notify?.habits).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
    expect(useStore.getState().data.settings.notify?.enabled).toBe(false);
    vi.unstubAllGlobals();
  });

  it('trình duyệt chặn thông báo thì không bật được và giải thích', async () => {
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'denied', requestPermission: vi.fn() }));
    render(<NotifySettings variant="mobile" />);
    expect(screen.getByRole('switch', { name: 'Bật thông báo' })).toBeDisabled();
    expect(screen.getByText(/đang chặn thông báo/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
