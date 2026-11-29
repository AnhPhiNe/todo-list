import { render, screen } from '@testing-library/react';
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
  it('có so với kỳ trước, kế hoạch so với thực tế, thói quen theo tuần, việc hay bị dời và bị lỡ', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    expect(screen.getByRole('group', { name: 'So với 7 ngày liền trước' })).toBeInTheDocument();
    expect(screen.getByText('Kế hoạch so với thực tế')).toBeInTheDocument();
    expect(screen.getByText('Tập trung thực tế')).toBeInTheDocument();
    expect(screen.getByText('Giữ thói quen theo tuần')).toBeInTheDocument();
    expect(screen.getByText('Việc hay bị dời')).toBeInTheDocument();
    expect(screen.getByText('3 lần')).toBeInTheDocument();
    expect(screen.getByText('2 lần')).toBeInTheDocument();
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
  });

  it('khoảng 30 ngày không có biểu đồ kế hoạch so với thực tế', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=30']}>{view()}</MemoryRouter>);
    expect(screen.queryByText('Kế hoạch so với thực tế')).not.toBeInTheDocument();
    expect(screen.getByText('Giữ thói quen theo tuần')).toBeInTheDocument();
  });
});
