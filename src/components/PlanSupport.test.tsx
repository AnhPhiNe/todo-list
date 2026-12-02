import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { accountCode, CONTACT_THREADS_URL, fmtVnd, PLANS, planLine } from '../lib/plans';
import { useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { FeedbackModal } from './FeedbackModal';
import { NotifySettings } from './NotifySettings';
import { LiveReminderStack, useLiveReminders } from './ReminderEngine';
import { SettingsModal } from './SettingsModal';
import { SupportSection } from './SupportSection';

const USER = { id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' } as User;

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ feedbackModalOpen: false, feedbackPurpose: 'general', user: USER, profile: null });
  useStore.setState({ data: emptyData(), history: [] });
});

it('đường liên hệ chính là Threads của chủ dự án (không có ?hl)', () => {
  expect(CONTACT_THREADS_URL).toBe('https://www.threads.com/@a.fee_1011');
});

it('định dạng giá và mã tài khoản', () => {
  expect(fmtVnd(29000)).toBe('29.000đ');
  expect(fmtVnd(1250000)).toBe('1.250.000đ');
  expect(accountCode(USER.id)).toBe('A1B2-C3D4');
  expect(accountCode(null)).toBe('');
  expect(PLANS.map((p) => p.id)).toEqual(['nhe', 'pro']);
  expect(planLine(PLANS[0]!)).toBe('29.000đ · 60 lượt · khoảng 2 lần/ngày trong 1 tháng');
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
    expect(row.message).toBe('[Mua gói] Gói Pro (59.000đ, 150 lượt). Mã tài khoản: A1B2-C3D4');
    expect(row.contact).toBe('@tester');
  });
});

it('mục Hỗ trợ: có câu cam kết, mở báo lỗi gấp, hiện Nhắn qua Threads (mở tab mới) vì đã có liên kết', () => {
  const before = vi.fn();
  render(<SupportSection variant="desktop" onBeforeOpen={before} />);
  expect(screen.getByText('Nhịp do một bạn sinh viên làm. Mình thường trả lời trong 24 giờ.')).toBeInTheDocument();
  const threads = screen.getByRole('link', { name: 'Nhắn qua Threads' });
  expect(threads).toHaveAttribute('href', 'https://www.threads.com/@a.fee_1011');
  expect(threads).toHaveAttribute('target', '_blank');
  expect(threads.getAttribute('rel')).toContain('noopener');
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

  it('giữ nguyên leadMinutes=60 và trường lạ khi mở hoặc đổi công tắc; bấm 30 phút đổi được từ 60 sang 30', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'granted', requestPermission }));
    const notifyWithExtra = { enabled: true, leadMinutes: 60, habits: true, extraNotify: 'v2-flag' };
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, notify: notifyWithExtra },
      },
    });

    try {
      render(<NotifySettings variant="desktop" />);
      // Mở không ghi đè dữ liệu đã lưu
      expect(useStore.getState().data.settings.notify).toEqual(notifyWithExtra);
      expect(screen.getByRole('button', { name: '1 giờ' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: '30 phút' })).toHaveAttribute('aria-pressed', 'false');

      // Bật/tắt Nhắc thói quen giữ nguyên leadMinutes=60 và trường lạ
      fireEvent.click(screen.getByRole('switch', { name: 'Nhắc thói quen' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 60, habits: false, extraNotify: 'v2-flag' });

      // Tắt rồi bật lại Bật thông báo giữ nguyên leadMinutes=60 và trường lạ
      fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: false, leadMinutes: 60, habits: false, extraNotify: 'v2-flag' });
      fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
      await waitFor(() =>
        expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 60, habits: false, extraNotify: 'v2-flag' }),
      );

      // Bấm 30 phút đổi được từ 60 -> 30 và vẫn giữ trường lạ
      fireEvent.click(screen.getByRole('button', { name: '30 phút' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 30, habits: false, extraNotify: 'v2-flag' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('giữ nguyên leadMinutes=0 (Đúng giờ) và trường lạ khi đổi công tắc; bấm 30 phút đổi được sang 30', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'granted', requestPermission }));
    const notifyWithExtra = { enabled: true, leadMinutes: 0, habits: true, extraNotify: 'v2-zero' };
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, notify: notifyWithExtra },
      },
    });

    try {
      render(<NotifySettings variant="mobile" />);
      expect(useStore.getState().data.settings.notify).toEqual(notifyWithExtra);
      expect(screen.getByRole('button', { name: 'Đúng giờ' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: '30 phút' })).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(screen.getByRole('switch', { name: 'Nhắc thói quen' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 0, habits: false, extraNotify: 'v2-zero' });

      fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: false, leadMinutes: 0, habits: false, extraNotify: 'v2-zero' });
      fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
      await waitFor(() =>
        expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 0, habits: false, extraNotify: 'v2-zero' }),
      );

      fireEvent.click(screen.getByRole('button', { name: '30 phút' }));
      expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 30, habits: false, extraNotify: 'v2-zero' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('bật Bản tin nhịp sáng, chọn giờ gửi giữ nguyên trường lạ và nút Gửi thử thông báo dựng thẻ nhắc Online', async () => {
    useLiveReminders.getState().clear();
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'granted', requestPermission: vi.fn() }));
    const notifyWithExtra = { enabled: true, leadMinutes: 10, habits: true, extraNotify: 'giu-nguyen' };
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, notify: notifyWithExtra },
      },
    });
    try {
      render(
        <MemoryRouter>
          <NotifySettings variant="desktop" />
          <LiveReminderStack />
        </MemoryRouter>,
      );

      // Bấm Gửi thử thông báo -> thẻ nhắc Online hiện ngay kèm nút Tập trung
      fireEvent.click(screen.getByRole('button', { name: 'Gửi thử thông báo' }));
      const liveRegion = await screen.findByRole('region', { name: 'Nhắc việc đến hạn' });
      expect(liveRegion).toHaveTextContent('Hoàn thiện bản thiết kế khu vườn');
      expect(liveRegion).toHaveTextContent('Tập trung');

      // Bật Bản tin nhịp sáng & đổi sang 07:00 giữ nguyên extraNotify
      fireEvent.click(screen.getByRole('switch', { name: 'Bản tin nhịp sáng' }));
      expect(useStore.getState().data.settings.notify).toEqual({
        enabled: true,
        leadMinutes: 10,
        habits: true,
        morningDigest: true,
        digestMinutes: 450,
        extraNotify: 'giu-nguyen',
      });
      fireEvent.click(screen.getByRole('button', { name: '07:00' }));
      expect(useStore.getState().data.settings.notify).toMatchObject({
        morningDigest: true,
        digestMinutes: 420,
        extraNotify: 'giu-nguyen',
      });

      // Gửi thử ở chế độ Bản tin sáng -> ghi đè gọn thẻ xem thử cũ và đóng được
      fireEvent.click(screen.getByRole('button', { name: 'Gửi thử thông báo' }));
      expect(liveRegion).toHaveTextContent('Nhịp ngày mới');
      fireEvent.click(screen.getByRole('button', { name: /Đóng nhắc/ }));
    } finally {
      cleanup();
      act(() => useLiveReminders.getState().clear());
      vi.unstubAllGlobals();
    }
  });

  it('ô Tên gọi trong Cài đặt không cắt displayName > 20 ký tự khi chỉ blur không sửa', () => {
    const longName = 'Nguyễn Hoàng Minh Quân dài hơn 20';
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, displayName: longName },
      },
    });
    render(<SettingsModal open onClose={vi.fn()} />);
    const input = screen.getByLabelText('Tên gọi');
    expect(input).toHaveValue(longName);
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(useStore.getState().data.settings.displayName).toBe(longName);
  });
});
