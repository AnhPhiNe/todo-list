import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { StatsPage } from './StatsPage';
import { MobileStats } from '../mobile/MobileStats';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';
import type { AppData, FocusSession, Task } from '../store/types';

// Chủ nhật 13/12/2026, 17:45. Tuần đang xem: 07/12–13/12.
const pin = () => window.history.replaceState(null, '', '/nhin-lai?d=2026-12-13&t=1065');

const task = (id: string, title: string, o: Partial<Task> = {}): Task => ({ id, title, labelId: 'hoc', duration: 30, status: 'scheduled', createdAt: '2026-12-01', ...o });
const focus = (id: string, date: string, start: number, minutes: number, labelId = 'hoc'): FocusSession => ({ id, date, start, minutes, title: 'Phiên ' + id, labelId });

function load(extra: Partial<AppData> = {}) {
  const base = seedData('2026-12-13');
  const tasks: Task[] = [
    task('d1', 'Xong một', { status: 'done', date: '2026-12-08', doneAt: '2026-12-08' }),
    task('d2', 'Xong hai', { status: 'done', date: '2026-12-13', doneAt: '2026-12-13' }),
    task('p1', 'Việc dở A', { date: '2026-12-08', start: 540, moves: 3 }),
    task('p2', 'Việc dở B', { date: '2026-12-09', start: 540 }),
    task('p3', 'Việc dở C', { date: '2026-12-10', start: 540 }),
    task('p4', 'Việc dở D', { date: '2026-12-11', start: 540 }),
    task('p5', 'Việc dở E', { date: '2026-12-12', start: 540 }),
  ];
  const fs: FocusSession[] = [focus('f1', '2026-12-07', 540, 60), focus('f2', '2026-12-08', 600, 100), focus('f3', '2026-12-13', 480, 30, 'sk'), focus('f4', '2026-12-02', 540, 45)];
  const habits = [{ id: 'h1', name: 'Uống nước', labelId: 'canhan', perWeek: 3, log: { '2026-12-07': true, '2026-12-08': true, '2026-12-09': true } as Record<string, true> }];
  useStore.setState({ data: { ...base, tasks, focus: fs, habits, goals: [], journal: [], ...extra } });
}

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
  pin();
  useStore.getState().resetDemo();
  load();
});
afterEach(() => vi.unstubAllGlobals());

const Where = () => <span data-testid="where">{useLocation().search}</span>;
const open = (view: React.ReactNode, url = '/nhin-lai') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      {view}
      <Where />
    </MemoryRouter>,
  );

describe.each([
  ['desktop', () => <StatsPage />],
  ['mobile', () => <MobileStats />],
])('Nhìn lại %s', (_n, view) => {
  it('mặc định là Tuần: tab, kỳ, 3 số, biểu đồ cột, thói quen trong tuần', () => {
    open(view());
    expect(screen.getByRole('heading', { name: 'Nhìn lại' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tuần' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Tuần 07/12–13/12')).toBeInTheDocument();
    expect(screen.getByText('việc xong')).toBeInTheDocument();
    expect(screen.getByText('tập trung')).toBeInTheDocument();
    expect(screen.getByText('thói quen')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Thời gian theo ngày' })).toBeInTheDocument();
    expect(screen.getByText('Thói quen trong tuần')).toBeInTheDocument();
    // 3g10 tập trung (60 + 100 + 30 = 190 phút), thói quen 1/1
    expect(screen.getByText('3g10')).toBeInTheDocument();
    expect(screen.getByText('1/1')).toBeInTheDocument();
  });

  it('mũi tên đổi kỳ: lùi một tuần, tiến lại; kỳ hiện tại khóa nút sau', () => {
    open(view());
    const next = screen.getByRole('button', { name: 'Kỳ sau' });
    expect(next).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Kỳ trước' }));
    expect(screen.getByText('Tuần 30/11–06/12')).toBeInTheDocument();
    expect(screen.getByTestId('where').textContent).toContain('o=1');
    expect(screen.getByRole('button', { name: 'Kỳ sau' })).toBeEnabled();
    expect(screen.queryByText('Còn dở')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kỳ sau' }));
    expect(screen.getByText('Tuần 07/12–13/12')).toBeInTheDocument();
  });

  it('Ngày và Tháng có nội dung riêng', () => {
    open(view());
    fireEvent.click(screen.getByRole('tab', { name: 'Ngày' }));
    expect(screen.getByText('CN 13/12 · Hôm nay')).toBeInTheDocument();
    expect(screen.getByText('Phiên tập trung')).toBeInTheDocument();
    expect(screen.getByText('Việc đã xong')).toBeInTheDocument();
    expect(screen.getByText('Thói quen hôm nay')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Viết nhật ký hôm nay/ })).toHaveAttribute('href', '/nhat-ky');
    fireEvent.click(screen.getByRole('tab', { name: 'Tháng' }));
    expect(screen.getByText('Tháng 12/2026')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Thời gian theo tuần' })).toBeInTheDocument();
    expect(screen.getByText('Thói quen trong tháng')).toBeInTheDocument();
  });

  it('chạm cột đọc giá trị của cột đó', () => {
    open(view());
    const bars = within(screen.getByRole('group', { name: 'Thời gian theo ngày' })).getAllByRole('button');
    expect(bars).toHaveLength(7);
    fireEvent.click(bars[1]);
    expect(bars[1]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('T3 08/12 · 1g40')).toBeInTheDocument();
  });

  it('Còn dở: tối đa 3 việc, Xem thêm, Để sau đưa việc về Hộp việc', () => {
    open(view());
    const sec = screen.getByRole('region', { name: 'Còn dở' });
    expect(within(sec).getAllByRole('button', { name: /^Để sau:/ })).toHaveLength(3);
    fireEvent.click(within(sec).getByRole('button', { name: 'Xem thêm 2' }));
    expect(within(sec).getAllByRole('button', { name: /^Để sau:/ })).toHaveLength(5);
    fireEvent.click(within(sec).getByRole('button', { name: 'Thu gọn' }));
    fireEvent.click(within(sec).getAllByRole('button', { name: /^Để sau:/ })[0]);
    const later = useStore.getState().data.tasks.filter((t) => t.status === 'later');
    expect(later).toHaveLength(1);
    expect(later[0].date).toBeUndefined();
  });

  it('Xếp hết sang tuần tới chuyển mọi việc lỡ sang tuần 14–20/12 và hoàn tác được', () => {
    open(view());
    fireEvent.click(screen.getByRole('button', { name: 'Xếp hết sang tuần tới' }));
    const dates = useStore.getState().data.tasks.filter((t) => t.id.startsWith('p')).map((t) => t.date);
    expect(dates).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(screen.getByText('Đã xếp 5 việc sang tuần tới.')).toBeInTheDocument();
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.find((t) => t.id === 'p1')?.date).toBe('2026-12-08');
  });

  it('bấm tên việc dở mở trình sửa việc đó (?editTask)', () => {
    open(view());
    fireEvent.click(screen.getAllByRole('button', { name: /^Xếp lại: Việc dở/ })[0]);
    expect(screen.getByTestId('where').textContent).toMatch(/editTask=p\d/);
  });

  it('Chi tiết tuần gập: mở ra có nhãn, giờ vàng, kế hoạch, việc lỡ, việc hay dời, xu hướng, bảng, chuỗi thói quen', () => {
    open(view());
    expect(screen.queryByText('Giờ tập trung theo nhãn')).not.toBeInTheDocument();
    const fold = screen.getByRole('button', { name: /Chi tiết tuần/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    for (const t of ['Giờ tập trung theo nhãn', 'Giờ vàng', 'Việc bị lỡ', 'Việc hay bị dời', 'Xu hướng 30 ngày', 'Bảng theo ngày', 'Chuỗi hiện tại từng thói quen']) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
    expect(screen.getByText(/Kế hoạch so với thực tế/)).toBeInTheDocument();
    expect(screen.getByText('dời 3 lần')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở trang Thói quen/ })).toHaveAttribute('href', '/thoi-quen');
  });

  it('chưa có dữ liệu nào: màn trống có hai lối đi', () => {
    load({ tasks: [], focus: [], habits: [] });
    open(view());
    expect(screen.getByText('Chưa có gì để nhìn lại')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở Hộp việc/ })).toHaveAttribute('href', '/hop-viec');
    expect(screen.getByRole('link', { name: /Bắt đầu một phiên tập trung/ })).toHaveAttribute('href', '/tap-trung');
    expect(screen.getByRole('button', { name: 'Kỳ trước' })).toBeDisabled();
  });
});
