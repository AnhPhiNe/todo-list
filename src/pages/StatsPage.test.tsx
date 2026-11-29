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
  ['desktop', () => <StatsPage />],
  ['mobile', () => <MobileStats />],
])('Thống kê %s', (_name, view) => {
  it('tab mặc định là Tập trung: có so với kỳ trước, nhãn, giờ vàng; chưa hiện kế hoạch và thói quen', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    expect(screen.getByRole('tab', { name: 'Tập trung' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'st-panel-tap-trung');
    expect(screen.getByRole('group', { name: 'So với 7 ngày liền trước' })).toBeInTheDocument();
    expect(screen.getByText('Phân bổ theo nhãn')).toBeInTheDocument();
    expect(screen.queryByText('Kế hoạch so với thực tế')).not.toBeInTheDocument();
    expect(screen.queryByText('Giữ thói quen theo tuần')).not.toBeInTheDocument();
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

  it('tab Thói quen có đường giữ thói quen theo tuần', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}>{view()}</MemoryRouter>);
    expect(screen.getByText('Giữ thói quen theo tuần')).toBeInTheDocument();
    expect(screen.getByText('Duy trì thói quen')).toBeInTheDocument();
  });

  it('đổi tab bằng nhấp và phím mũi tên', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    fireEvent.click(screen.getByRole('tab', { name: 'Kế hoạch' }));
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Thói quen' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Giữ thói quen theo tuần')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Tập trung' })).toHaveAttribute('aria-selected', 'true');
  });

  it('khoảng 30 ngày ở tab Kế hoạch hiện ghi chú thay cho biểu đồ', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=30&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.queryByText('Tập trung thực tế')).not.toBeInTheDocument();
    expect(screen.getByText(/chỉ xem theo 7 ngày/)).toBeInTheDocument();
  });
});
