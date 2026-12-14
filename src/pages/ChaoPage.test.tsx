import { act, fireEvent, render, screen } from '@testing-library/react';
import { useAuth } from '../store/auth';
import { emptyData, seedData } from '../store/seed';
import { useStore } from '../store/store';
import { today } from '../lib/time';
import { GUIDE_KEY } from '../lib/onboarding';
import { ChaoPage, isWelcomed, THA_MS, THA_MS_REDUCED, WELCOMED_KEY } from './ChaoPage';

const MEMORY = { id: 'm1', text: 'Không làm việc sau 22:00', kind: 'rule' as const, createdAt: '2026-12-01' };

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ authModalOpen: false, user: null });
  const d = seedData(today());
  useStore.setState({ data: { ...d, memories: [MEMORY] }, history: [], toast: null });
});
afterEach(() => vi.useRealTimers());

const go = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const dots = () => screen.getByRole('img', { name: /^Bước \d trên 3$/ });

describe('Chào lần đầu (ChaoPage)', () => {
  it('ba bước, có chấm tiến độ, Quay lại và Bỏ qua ở mọi bước', () => {
    render(<ChaoPage onDone={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Chào bạn' })).toBeInTheDocument();
    expect(dots()).toHaveAttribute('aria-label', 'Bước 1 trên 3');
    expect(screen.queryByRole('button', { name: 'Quay lại' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bỏ qua' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Mình gọi bạn là gì?'), { target: { value: 'An' } });
    go('Tiếp');
    expect(screen.getByRole('heading', { name: 'Bắt đầu thế nào?' })).toBeInTheDocument();
    expect(dots()).toHaveAttribute('aria-label', 'Bước 2 trên 3');
    expect(screen.getByRole('button', { name: 'Bỏ qua' })).toBeInTheDocument();

    go('Quay lại');
    expect(screen.getByRole('heading', { name: 'Chào bạn' })).toBeInTheDocument();
    expect(screen.getByLabelText('Mình gọi bạn là gì?')).toHaveValue('An');
  });

  it('tên gọi tối đa 24 ký tự', () => {
    render(<ChaoPage onDone={() => {}} />);
    expect(screen.getByLabelText('Mình gọi bạn là gì?')).toHaveAttribute('maxlength', '24');
  });

  it('Bỏ qua = Trang trắng không có việc: xóa dữ liệu mẫu, nhớ đã chào, bật hướng dẫn', () => {
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    expect(isWelcomed()).toBe(false);
    go('Bỏ qua');
    const d = useStore.getState().data;
    expect([d.tasks, d.habits, d.goals, d.focus, d.journal].map((x) => x.length)).toEqual([0, 0, 0, 0, 0]);
    expect(d.labels).toEqual(emptyData().labels);
    expect(localStorage.getItem(WELCOMED_KEY)).toBe('1');
    expect(localStorage.getItem(GUIDE_KEY)).toBe('on');
    expect(useStore.getState().history).toHaveLength(0);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('Esc cũng là Bỏ qua và không giữ phím', () => {
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('Trang trắng giữ nguyên "điều Trợ lý nhớ" (memories) và đặt tên gọi', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    fireEvent.change(screen.getByLabelText('Mình gọi bạn là gì?'), { target: { value: 'Minh' } });
    go('Tiếp');
    go(/Trang trắng/);
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByRole('heading', { name: 'Thả việc đầu tiên' })).toBeInTheDocument();
    go('Để sau');
    const d = useStore.getState().data;
    expect(d.memories).toEqual([MEMORY]);
    expect(d.tasks).toHaveLength(0);
    expect(d.settings.displayName).toBe('Minh');
    expect(done).toHaveBeenCalled();
  });

  it('Xem thử dữ liệu mẫu giữ nguyên việc và nhật ký, tắt hướng dẫn', () => {
    vi.useFakeTimers();
    const n = useStore.getState().data.tasks.length;
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    go('Tiếp');
    go(/Xem thử dữ liệu mẫu/);
    act(() => void vi.advanceTimersByTime(200));
    expect(useStore.getState().data.tasks).toHaveLength(n);
    expect(localStorage.getItem(GUIDE_KEY)).toBe('off');
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('Thả việc đầu tiên: việc vào Hộp việc chưa xếp giờ, sau khoảnh khắc thả mới chuyển đi', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    go('Tiếp');
    go(/Trang trắng/);
    act(() => void vi.advanceTimersByTime(200));
    const input = screen.getByLabelText('Hôm nay bạn muốn làm gì?');
    expect(input).toHaveAttribute('maxlength', '120');
    fireEvent.change(input, { target: { value: 'Viết email cho cô' } });
    go('Thả');
    // đang thả: chưa xong, việc chưa vào kho
    expect(done).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(THA_MS - 100));
    expect(done).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(200));
    expect(done).toHaveBeenCalledTimes(1);
    const tasks = useStore.getState().data.tasks;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: 'Viết email cho cô', status: 'inbox' });
    expect(tasks[0].start).toBeUndefined();
    expect(localStorage.getItem(GUIDE_KEY)).toBe('on');
  });

  it('bật giảm chuyển động thì thả nhanh hơn', () => {
    expect(THA_MS_REDUCED).toBeLessThan(THA_MS);
    vi.useFakeTimers();
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
    const done = vi.fn();
    render(<ChaoPage onDone={done} />);
    go('Tiếp');
    go(/Trang trắng/);
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.change(screen.getByLabelText('Hôm nay bạn muốn làm gì?'), { target: { value: 'Đọc sách' } });
    go('Thả');
    act(() => void vi.advanceTimersByTime(THA_MS_REDUCED + 50));
    expect(done).toHaveBeenCalledTimes(1);
    window.matchMedia = orig;
  });

  it('Đã có tài khoản? Đăng nhập mở hộp đăng nhập thật', () => {
    render(<ChaoPage onDone={() => {}} />);
    expect(useAuth.getState().authModalOpen).toBe(false);
    go('Đăng nhập');
    expect(useAuth.getState().authModalOpen).toBe(true);
  });
});
