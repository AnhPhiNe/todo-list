import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { StatsPage } from './StatsPage';
import { MobileStats } from '../mobile/MobileStats';
import { addDays, today } from '../lib/time';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
  const d = seedData(today());
  const sched = d.tasks.filter((t) => t.status === 'scheduled');
  useStore.setState({
    data: {
      ...d,
      tasks: d.tasks.map((t) => (t.id === sched[0].id ? { ...t, moves: 3, date: addDays(today(), -2), start: 480 } : t.id === sched[1].id ? { ...t, moves: 2 } : t)),
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe.each([
  ['desktop', () => <StatsPage />, 'Giữ thói quen theo tuần'],
  ['mobile', () => <MobileStats />, 'Giữ thói quen theo ngày'],
])('Thống kê %s', (_name, view, habitChart) => {
  it('tab mặc định là Tập trung: có so với kỳ trước, nhãn, giờ vàng; chưa hiện kế hoạch và thói quen', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    expect(screen.getByRole('tab', { name: 'Tập trung' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'st-panel-tap-trung');
    expect(screen.getByRole('group', { name: 'So với 7 ngày liền trước' })).toBeInTheDocument();
    expect(screen.getByText('Phân bổ theo nhãn')).toBeInTheDocument();
    expect(screen.queryByText('Kế hoạch so với thực tế')).not.toBeInTheDocument();
    expect(screen.queryByText(habitChart)).not.toBeInTheDocument();
  });

  it('tab Kế hoạch có kế hoạch so với thực tế, việc hay bị dời và bị lỡ', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.getByRole('tab', { name: 'Kế hoạch' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Kế hoạch so với thực tế')).toBeInTheDocument();
    expect(screen.getByText('Tập trung thực tế')).toBeInTheDocument();
    expect(screen.getByText('Việc hay bị dời')).toBeInTheDocument();
    expect(screen.getByText('3 lần')).toBeInTheDocument();
    expect(screen.getByText('2 lần')).toBeInTheDocument();
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
  });

  it('tab Thói quen có biểu đồ xu hướng thói quen', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}>{view()}</MemoryRouter>);
    expect(screen.getByText(habitChart)).toBeInTheDocument();
    expect(screen.getByText('Duy trì thói quen')).toBeInTheDocument();
  });

  it('đổi tab bằng nhấp và phím mũi tên', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    fireEvent.click(screen.getByRole('tab', { name: 'Kế hoạch' }));
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Thói quen' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(habitChart)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Tập trung' })).toHaveAttribute('aria-selected', 'true');
  });

  it('khoảng 30 ngày ở tab Kế hoạch hiện ghi chú thay cho biểu đồ', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=30&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.queryByText('Tập trung thực tế')).not.toBeInTheDocument();
    expect(screen.getByText(/chỉ xem theo 7 ngày/)).toBeInTheDocument();
  });
});

describe('Thống kê mobile: bộ lọc khoảng thời gian', () => {
  it('là ô chọn riêng (không phải thanh tab) và biểu đồ thói quen chạy theo khoảng đã chọn', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}><MobileStats /></MemoryRouter>);
    const sel = screen.getByRole('combobox', { name: 'Khoảng thời gian' });
    expect(screen.getByText('7 ngày gần nhất')).toBeInTheDocument();
    fireEvent.change(sel, { target: { value: '30' } });
    expect(screen.getByText('Giữ thói quen theo tuần')).toBeInTheDocument();
    expect(screen.getByText('4 tuần gần nhất')).toBeInTheDocument();
    fireEvent.change(sel, { target: { value: '90' } });
    expect(screen.getByText('12 tuần gần nhất')).toBeInTheDocument();
    expect(screen.getByText('Từng thói quen')).toBeInTheDocument();
  });

  it('Kế hoạch: chưa có việc bị dời thì không hiện mục "Việc hay bị dời"', () => {
    const d = useStore.getState().data;
    useStore.setState({ data: { ...d, tasks: d.tasks.map((t) => ({ ...t, moves: undefined })) } });
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}><MobileStats /></MemoryRouter>);
    expect(screen.queryByText('Việc hay bị dời')).not.toBeInTheDocument();
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
  });
});
