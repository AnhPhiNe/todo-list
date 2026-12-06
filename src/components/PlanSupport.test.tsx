import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { showLocalNotification } from '../lib/notify';
import { accountCode, CONTACT_THREADS_URL, fmtVnd, PLANS, planLine } from '../lib/plans';
import { useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import { FeedbackModal } from './FeedbackModal';
import { NotifySettings } from './NotifySettings';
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
  expect(planLine(PLANS[0]!)).toBe('29.000đ · 40 lượt · khoảng 1–2 lần/ngày trong 1 tháng');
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
    expect(row.message).toBe('[Mua gói] Gói Pro (59.000đ, 100 lượt). Mã tài khoản: A1B2-C3D4');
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
  it('xem trước và hủy nhập được, chỉ thay dữ liệu sau khi bấm xác nhận', async () => {
    useAuth.setState({ user: null });
    const store = useStore.getState();
    store.addTask({ title: 'Việc đang có' });
    const existing = useStore.getState().data;
    const onClose = vi.fn();
    const { container } = render(<SettingsModal open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dữ liệu & Quyền riêng tư' }));
    const picker = container.querySelector('input[type="file"]')!;
    const backup = new File([], 'nhip-test.json', { type: 'application/json' });
    Object.defineProperty(backup, 'text', { value: async () => JSON.stringify({ app: 'nhip', version: 1, data: emptyData() }) });
    fireEvent.change(picker, { target: { files: [backup] } });
    const previewHeading = await screen.findByRole('heading', { name: 'Xem trước bản sao lưu' });
    await waitFor(() => expect(previewHeading).toHaveFocus());
    expect(screen.getByRole('row', { name: 'Việc 1 0' })).toBeVisible();
    expect(useStore.getState().data).toBe(existing);
    fireEvent.click(screen.getByRole('button', { name: 'Hủy nhập' }));
    expect(useStore.getState().data).toBe(existing);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(picker, { target: { files: [backup] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Thay dữ liệu' }));
    expect(useStore.getState().data.tasks).toEqual([]);
    expect(onClose).toHaveBeenCalledOnce();
    useStore.getState().undo();
    expect(useStore.getState().data).toBe(existing);
  });
  it('bật xin quyền rồi lưu cài đặt, đổi số phút và tắt nhắc thói quen', async () => {
    useAuth.setState({ user: null });
    const requestPermission = vi.fn().mockImplementation(async () => {
      Object.defineProperty(Notification, 'permission', { value: 'granted', configurable: true });
      return 'granted';
    });
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'default', requestPermission }));
    render(<NotifySettings variant="desktop" />);
    expect(screen.getByText(/cần đăng nhập/)).toBeInTheDocument();
    const notificationSwitch = screen.getByRole('switch', { name: 'Bật thông báo' });
    expect(notificationSwitch).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Gửi thử thông báo' })).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
    await waitFor(() => expect(useStore.getState().data.settings.notify).toEqual({ enabled: true, leadMinutes: 10, habits: true }));
    expect(notificationSwitch).toBeChecked();
    expect(requestPermission).toHaveBeenCalled();

    fireEvent.click(await screen.findByRole('button', { name: '30 phút' }));
    expect(useStore.getState().data.settings.notify?.leadMinutes).toBe(30);
    fireEvent.click(screen.getByRole('switch', { name: 'Nhắc thói quen' }));
    expect(useStore.getState().data.settings.notify?.habits).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Bật thông báo' }));
    expect(useStore.getState().data.settings.notify?.enabled).toBe(false);
    vi.unstubAllGlobals();
  });

  it('Android nhận icon lớn trong suốt và vẫn giữ badge Nhịp', async () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Chrome Mobile Android');
    const notification = vi.fn(function Notification() {});
    vi.stubGlobal('Notification', Object.assign(notification, { permission: 'granted' }));
    try {
      await expect(showLocalNotification({ title: 'Viết báo cáo', body: 'Bắt đầu 09:00 · còn 5 phút' })).resolves.toBe(true);
      expect(notification).toHaveBeenCalledWith('Viết báo cáo', expect.objectContaining({
        icon: '/notify/transparent.png',
        badge: '/badge-96.png',
      }));
    } finally {
      ua.mockRestore();
      vi.unstubAllGlobals();
    }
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

  it('đổi giờ bản tin sáng, giữ trường lạ và gửi thử ngay trong Cài đặt', async () => {
    const notification = vi.fn(function Notification() {});
    vi.stubGlobal('Notification', Object.assign(notification, { permission: 'granted' }));
    const notifyWithExtra = { enabled: true, leadMinutes: 10, habits: true, extraNotify: 'giu-nguyen' };
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, notify: notifyWithExtra },
      },
    });
    try {
      render(<NotifySettings variant="desktop" />);

      fireEvent.click(screen.getByRole('button', { name: 'Gửi thử thông báo' }));
      expect(await screen.findByText('Đã gửi thông báo thử.')).toBeVisible();
      expect(notification).toHaveBeenLastCalledWith('Viết báo cáo', expect.objectContaining({
        body: 'Bắt đầu 09:00 · còn 10 phút',
      }));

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

      fireEvent.click(screen.getByRole('button', { name: 'Gửi thử thông báo' }));
      expect(await screen.findByText('Đã gửi thông báo thử.')).toBeVisible();
      expect(notification).toHaveBeenLastCalledWith(expect.stringContaining('Nhịp ngày mới'), expect.objectContaining({
        tag: 'nhip-today-digest',
      }));
    } finally {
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
    fireEvent.click(screen.getByRole('button', { name: /Cá nhân/ }));
    const input = screen.getByLabelText('Tên gọi');
    expect(input).toHaveValue(longName);
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(useStore.getState().data.settings.displayName).toBe(longName);
  });

  it('ô Khác cho phép nhập tự do Mục tiêu tập trung, Báo trước, Giờ bản tin sáng và ẩn gợi ý thừa khi đã đăng nhập', () => {
    vi.stubGlobal('Notification', Object.assign(function Notification() {}, { permission: 'granted', requestPermission: vi.fn() }));
    const notifyWithExtra = { enabled: true, leadMinutes: 10, habits: true, morningDigest: true, digestMinutes: 450, extraNotify: 'custom-ok' };
    useAuth.setState({ user: { id: 'u-custom', email: 'test@nhip.vn' } as never });
    useStore.setState({
      data: {
        ...emptyData(),
        settings: { ...emptyData().settings, focusGoalMinutes: 120, notify: notifyWithExtra },
      },
    });
    try {
      render(<SettingsModal open onClose={vi.fn()} />);

      // Đã đăng nhập trên máy thường -> ẩn dòng "cần đăng nhập"
      expect(screen.queryByText(/cần đăng nhập/)).toBeNull();

      // 1. Mục tiêu tập trung -> chọn Khác -> nhập 2 giờ 15 phút (135p)
      fireEvent.click(screen.getByRole('button', { name: /Cá nhân/ }));
      fireEvent.click(screen.getByRole('button', { name: /nhập mục tiêu tùy chỉnh/i }));
      fireEvent.change(screen.getByLabelText('Số giờ mục tiêu'), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText('Số phút mục tiêu'), { target: { value: '15' } });
      fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
      expect(useStore.getState().data.settings.focusGoalMinutes).toBe(135);
      expect(screen.getByRole('button', { name: /2 giờ 15/i })).toHaveAttribute('aria-pressed', 'true');

      // 2. Báo trước -> chọn Khác -> nhập 20 phút, giữ trường lạ
      const notifications = screen.getByRole('button', { name: 'Thông báo' });
      expect(notifications).toHaveAccessibleDescription('Đang bật');
      fireEvent.click(notifications);
      fireEvent.click(screen.getByRole('button', { name: /nhập số phút báo trước/i }));
      fireEvent.change(screen.getByLabelText('Số phút báo trước tùy chỉnh'), { target: { value: '20' } });
      fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
      expect(useStore.getState().data.settings.notify).toMatchObject({ leadMinutes: 20, extraNotify: 'custom-ok' });
      expect(screen.getByRole('button', { name: '20 phút' })).toHaveAttribute('aria-pressed', 'true');

      // 3. Giờ gửi bản tin sáng -> chọn Khác -> nhập 06:15
      fireEvent.click(screen.getByRole('button', { name: /chọn giờ gửi bản tin sáng/i }));
      fireEvent.change(screen.getByLabelText('Giờ gửi bản tin sáng tùy chỉnh'), { target: { value: '06:15' } });
      fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
      expect(useStore.getState().data.settings.notify).toMatchObject({ digestMinutes: 375, extraNotify: 'custom-ok' });
      expect(screen.getByRole('button', { name: '06:15' })).toHaveAttribute('aria-pressed', 'true');

      // 4. Ngăn Dữ liệu & Quyền riêng tư mặc định thu gọn, mở ra mới thấy nút phá hủy
      expect(screen.queryByRole('button', { name: 'Trang trắng' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Dữ liệu & Quyền riêng tư/i }));
      expect(screen.getByRole('button', { name: 'Trang trắng' })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
