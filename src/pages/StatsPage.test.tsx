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
  it('mặc định là Ngày', () => {
    open(view());
    expect(screen.getByRole('tab', { name: 'Ngày' })).toHaveAttribute('aria-selected', 'true');
  });

  it('Tuần: tab, kỳ, 3 số so cùng kỳ, Thời gian đi đâu, thói quen tuần này', () => {
    open(view(), '/nhin-lai?k=tuan');
    expect(screen.getByRole('heading', { name: 'Nhìn lại' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tuần' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Tuần 07/12–13/12')).toBeInTheDocument();
    expect(screen.getByText('việc xong')).toBeInTheDocument();
    expect(screen.getByText('tập trung')).toBeInTheDocument();
    expect(screen.getByText('thói quen đạt')).toBeInTheDocument();
    // CN là ngày cuối tuần: so với trọn tuần trước, không còn dòng chú thích mũi tên
    expect(screen.getByText('so với tuần trước')).toBeInTheDocument();
    expect(screen.queryByText(/Mũi tên là/)).not.toBeInTheDocument();
    expect(screen.getByText('Thời gian đi đâu')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'T3: 1h40' })).toBeInTheDocument();
    expect(screen.getByText('Thói quen tuần này')).toBeInTheDocument();
    expect(screen.getByText('1/1 đạt')).toBeInTheDocument();
    // 3h10 tập trung (60 + 100 + 30 = 190 phút)
    expect(screen.getAllByText('3h10').length).toBeGreaterThan(0);
  });

  it('mũi tên đổi kỳ: lùi một tuần, tiến lại; kỳ hiện tại khóa nút sau', () => {
    open(view(), '/nhin-lai?k=tuan');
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
    expect(screen.getByText('Đã xong')).toBeInTheDocument();
    expect(screen.getByText('Xong hai')).toBeInTheDocument();
    expect(screen.getByText('Thói quen hôm nay')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /nhật ký/ })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Tháng' }));
    expect(screen.getByText('Tháng 12/2026')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Giờ tập trung từng ngày/ })).toBeInTheDocument();
    expect(screen.getByText('Thói quen tháng này')).toBeInTheDocument();
  });

  it('Ngày: tích thói quen ngay trong mục Thói quen hôm nay', () => {
    open(view());
    fireEvent.click(screen.getByRole('tab', { name: 'Ngày' }));
    const b = screen.getByRole('button', { name: 'Uống nước: chưa làm' });
    fireEvent.click(b);
    expect(useStore.getState().data.habits[0].log['2026-12-13']).toBe(true);
  });

  it('Thời gian đi đâu: việc đã xếp mà chưa làm, Xếp sang tuần tới chuyển mọi việc lỡ sang tuần 14–20/12 và hoàn tác được', () => {
    open(view(), '/nhin-lai?k=tuan');
    expect(screen.getByText('5 việc đã xếp mà chưa làm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xếp sang tuần tới' }));
    const dates = useStore.getState().data.tasks.filter((t) => t.id.startsWith('p')).map((t) => t.date);
    expect(dates).toEqual(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(screen.getByText('Đã xếp 5 việc sang tuần tới')).toBeInTheDocument();
    useStore.getState().undo();
    expect(useStore.getState().data.tasks.find((t) => t.id === 'p1')?.date).toBe('2026-12-08');
  });

  it('Ngày: mỗi nhãn một dòng, bấm mới hiện việc; dời việc lỡ của đúng ngày đó và hoàn tác được', () => {
    const base = useStore.getState().data.tasks.find((t) => t.id === 'p1')!;
    load({
      focus: [
        { id: 'a', date: '2026-12-13', start: 480, minutes: 25, title: 'Học tiếng Anh', labelId: 'hoc' },
        { id: 'b', date: '2026-12-13', start: 510, minutes: 25, title: 'học tiếng anh', labelId: 'hoc' },
        { id: 'c', date: '2026-12-13', start: 540, minutes: 20, title: '', labelId: 'hoc' },
      ],
      tasks: [
        { ...base, id: 'nay', title: 'Lỡ hôm nay', date: '2026-12-13', start: 420, duration: 45 },
        { ...base, id: 'cu', title: 'Lỡ hôm trước', date: '2026-12-11', start: 600, duration: 30 },
      ],
    });
    open(view());
    fireEvent.click(screen.getByRole('tab', { name: 'Ngày' }));
    const nhan = screen.getByRole('button', { name: /2 việc\s*1h10/ });
    expect(screen.getByText('Học tiếng Anh')).not.toBeVisible();
    fireEvent.click(nhan);
    expect(nhan).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Học tiếng Anh').parentElement).toHaveTextContent('50p');
    expect(screen.getByText('Tập trung tự do').parentElement).toHaveTextContent('20p');
    fireEvent.keyDown(nhan, { key: 'Escape' });
    expect(nhan).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: /1 việc đã xếp mà chưa làm\s*45p/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dời vào giờ trống' }));
    const viec = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;
    expect([viec('nay').date, viec('nay').start]).not.toEqual(['2026-12-13', 420]);
    expect(viec('cu').date).toBe('2026-12-11');
    expect(screen.queryByText('1 việc đã xếp mà chưa làm')).toBeNull();
    useStore.getState().undo();
    expect([viec('nay').date, viec('nay').start]).toEqual(['2026-12-13', 420]);
  });

  it('Chi tiết: bấm Xếp lại ở việc lỡ mở trình sửa việc đó (?editTask)', () => {
    open(view(), '/nhin-lai?k=tuan');
    fireEvent.click(screen.getByRole('button', { name: /^Chi tiết tuần/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Việc' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Xếp lại: Việc dở/ })[0]);
    expect(screen.getByTestId('where').textContent).toMatch(/editTask=p\d/);
  });

  it('Chi tiết tuần gập: mở ra có giờ tập trung (30 ngày/12 tuần), theo ngày, việc lỡ, việc hay dời, giờ vàng', () => {
    open(view(), '/nhin-lai?k=tuan');
    const fold = screen.getByRole('button', { name: /Chi tiết tuần/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('tab', { name: '12 tuần' })).toBeNull();
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('tab', { name: '30 ngày' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: '12 tuần' }));
    expect(screen.getByRole('tab', { name: '12 tuần' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Theo ngày')).toBeInTheDocument();
    expect(screen.getAllByText(/giờ vàng/i).length).toBeGreaterThan(0);
    // mỗi lần chỉ một phần: chưa bấm Việc thì chưa có danh sách việc lỡ
    expect(screen.queryByText('Việc bị lỡ')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Việc' }));
    for (const t of ['Việc bị lỡ', 'Việc hay bị dời']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.queryByText('Theo ngày')).toBeNull();
    expect(screen.getByText('dời 3 lần')).toBeInTheDocument();
    expect(screen.queryByText('Giờ tập trung theo nhãn')).toBeNull();
  });

  it('chưa có dữ liệu nào: màn trống có hai lối đi', () => {
    load({ tasks: [], focus: [], habits: [] });
    open(view());
    expect(screen.getByText('Chưa có gì để nhìn lại')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mở Hộp việc/ })).toHaveAttribute('href', '/hop-viec');
    expect(screen.getByRole('link', { name: 'Học 25 phút' })).toHaveAttribute('href', '/tap-trung');
    expect(screen.getByRole('button', { name: 'Kỳ trước' })).toBeDisabled();
  });
});
