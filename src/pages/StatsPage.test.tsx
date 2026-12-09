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
  ['desktop', () => <StatsPage />, 'Nhịp trong tuần'],
  ['mobile', () => <MobileStats />, 'Nhịp trong tuần'],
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
    expect(screen.getByRole('list', { name: 'Việc hay bị dời' })).toBeInTheDocument();
    expect(screen.getByText('dời 3 lần')).toBeInTheDocument();
    expect(screen.getByText('dời 2 lần')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Việc bị lỡ' })).toBeInTheDocument();
  });

  it('Kế hoạch: việc cùng tên gộp một dòng, "Xem thêm" mở rộng rồi "Thu gọn", phần rỗng ẩn', () => {
    const d = useStore.getState().data;
    const mk = (id: string, title: string, o: Record<string, unknown> = {}) => ({
      id, title, labelId: d.labels[0].id, duration: 30, status: 'scheduled' as const, createdAt: '2020-01-01', ...o,
    });
    const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const tasks = [
      mk('m1', 'Học TOEIC', { moves: 3 }),
      mk('m2', 'Học TOEIC', { moves: 3, status: 'inbox' }),
      ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n, i) => mk('x' + n, 'Việc ' + n, { date: day(1), start: 600 + i })),
      mk('w1', 'Thức dậy', { date: day(1), start: 300 }),
      mk('w2', 'Thức dậy', { date: day(2), start: 300 }),
    ];
    useStore.setState({ data: { ...d, tasks } });
    const { unmount } = render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.getAllByText('Học TOEIC')).toHaveLength(1);
    expect(screen.getByText('dời 6 lần')).toBeInTheDocument();
    const missedList = screen.getByRole('list', { name: 'Việc bị lỡ' });
    expect(missedList.querySelectorAll('li:not(.rl-more):not(.m-rl-more)')).toHaveLength(6);
    expect(screen.queryByText('Thức dậy')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 2' }));
    expect(missedList.querySelectorAll('li:not(.rl-more):not(.m-rl-more)')).toHaveLength(8);
    expect(screen.getAllByText('Thức dậy')).toHaveLength(1);
    expect(screen.getByText(/lỡ 2 lần/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }));
    expect(missedList.querySelectorAll('li:not(.rl-more):not(.m-rl-more)')).toHaveLength(6);
    expect(screen.queryByText(/Nhịp bắt đầu đếm/)).not.toBeInTheDocument();
    unmount();
    useStore.setState({ data: { ...d, tasks: [] } });
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.queryByRole('region', { name: 'Cần xếp lại' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Việc bị lỡ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Việc hay bị dời' })).not.toBeInTheDocument();
  });

  it('tab Thói quen có biểu đồ xu hướng thói quen', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}>{view()}</MemoryRouter>);
    expect(screen.getByText(habitChart)).toBeInTheDocument();
    expect(screen.getByText('Duy trì thói quen')).toBeInTheDocument();
  });

  it('đổi tab bằng nhấp và phím mũi tên', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    fireEvent.click(screen.getByRole('tab', { name: 'Kế hoạch' }));
    expect(screen.getByRole('list', { name: 'Việc bị lỡ' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Thói quen' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(habitChart)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Tập trung' })).toHaveAttribute('aria-selected', 'true');
  });

  it('khoảng 30 ngày ở tab Kế hoạch vẫn vẽ biểu đồ 4 tuần gần nhất (không còn thông báo khóa 7 ngày)', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=30&tab=ke-hoach']}>{view()}</MemoryRouter>);
    expect(screen.getByText('Kế hoạch so với thực tế')).toBeInTheDocument();
    expect(screen.getByText(/4 tuần gần nhất/)).toBeInTheDocument();
    expect(screen.getByText('Tập trung thực tế')).toBeInTheDocument();
    expect(screen.queryByText(/chỉ xem theo 7 ngày/)).not.toBeInTheDocument();
  });

  it('tab Tập trung không lặp Việc hoàn thành hay Duy trì thói quen của hai tab kia', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    expect(screen.queryByText('Việc hoàn thành')).not.toBeInTheDocument();
    expect(screen.queryByText('Duy trì thói quen')).not.toBeInTheDocument();
  });

  it('tab Tập trung: hơn 5 nhãn thì thanh ghép gộp phần dư và danh sách có nút Xem thêm / Thu gọn', () => {
    const d = useStore.getState().data;
    const extraLabels = Array.from({ length: 8 }, (_, i) => ({ id: `lb-${i}`, name: `Nhãn ${i + 1}`, color: '#9EC2FF' }));
    const focus = extraLabels.map((lb, i) => ({
      id: `f-lb-${i}`,
      date: today(),
      start: 540 + i * 30,
      minutes: (8 - i) * 15,
      title: `Phiên ${i + 1}`,
      labelId: lb.id,
    }));
    useStore.setState({ data: { ...d, labels: extraLabels, focus } });
    const { container } = render(<MemoryRouter initialEntries={['/thong-ke?r=7']}>{view()}</MemoryRouter>);
    expect(container.querySelectorAll('.segbar > span, .m-segbar > span')).toHaveLength(6);
    expect(screen.queryByText('Nhãn 8')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 3 nhãn' }));
    expect(screen.getByText('Nhãn 8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }));
    expect(screen.queryByText('Nhãn 8')).not.toBeInTheDocument();
  });

  it('tab Thói quen: 7 ngày hiện 7 ô nhịp, 30 ngày hiện thanh gọn, 0% không tô giả và bấm được sang /thoi-quen', () => {
    const d = useStore.getState().data;
    useStore.setState({
      data: {
        ...d,
        habits: [{ id: 'h-zero', name: 'Thói quen mới', labelId: d.labels[0].id, perWeek: 7, log: {} }],
      },
    });
    const { container, unmount } = render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}>{view()}</MemoryRouter>);
    const link = screen.getByRole('link', { name: /Thói quen mới/ });
    expect(link).toHaveAttribute('href', '/thoi-quen');
    expect(container.querySelectorAll('.hr-dots7 > span, .m-dots7 > span')).toHaveLength(7);
    expect(container.querySelector('.hr-dots7 .hit, .m-dots7 .hit')).toBeNull();
    unmount();

    const r30 = render(<MemoryRouter initialEntries={['/thong-ke?r=30&tab=thoi-quen']}>{view()}</MemoryRouter>);
    expect(r30.container.querySelector('.hr-bar, .m-hab-bar')).not.toBeNull();
    expect(r30.container.querySelector('.hr-bar > *, .m-hab-bar > *')).toBeNull();
  });
});

describe('Thống kê desktop: bản v2', () => {
  it('Tập trung không lặp số việc xong và thói quen của hai tab kia', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7']}><StatsPage /></MemoryRouter>);
    expect(screen.queryByText('Việc hoàn thành')).not.toBeInTheDocument();
    expect(screen.queryByText('Duy trì thói quen')).not.toBeInTheDocument();
    expect(screen.getByText('Giờ vàng trong ngày')).toBeInTheDocument();
  });

  it('Thói quen: hai thẻ theo đúng khoảng đang chọn, không nhãn khoảng thời gian riêng', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}><StatsPage /></MemoryRouter>);
    expect(screen.queryByText('4 tuần')).not.toBeInTheDocument();
    expect(screen.queryByText('Luôn 6 tháng')).not.toBeInTheDocument();
    expect(screen.queryByText('Theo tháng')).not.toBeInTheDocument();
    expect(screen.getByText(/Mạnh nhất/)).toBeInTheDocument();
    expect(screen.getByText('Từng thói quen')).toBeInTheDocument();
  });

  it('Thói quen: không có thói quen thì hiện màn trống có lối sang tạo; nhiều thói quen thì chia hai cột', () => {
    const d = useStore.getState().data;
    useStore.setState({ data: { ...d, habits: [] } });
    const { unmount } = render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}><StatsPage /></MemoryRouter>);
    expect(screen.getByText('Chưa có thói quen nào để thống kê')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tạo thói quen/ })).toHaveAttribute('href', '/thoi-quen');
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    unmount();
    const many = Array.from({ length: 9 }, (_, i) => ({ ...d.habits[i % d.habits.length], id: `h-many-${i}`, name: `Thói quen ${i + 1}` }));
    useStore.setState({ data: { ...d, habits: many } });
    const { container } = render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=thoi-quen']}><StatsPage /></MemoryRouter>);
    expect(container.querySelectorAll('.hrows li')).toHaveLength(9);
    expect(container.querySelector('.hrows.two')).not.toBeNull();
  });

  it('Việc bị lỡ: Xếp lại mở trình sửa việc của đúng việc đó', async () => {
    const LinkedTaskEditor = (await import('../components/LinkedTaskEditor')).default;
    render(
      <MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}>
        <StatsPage />
        <LinkedTaskEditor mobile={false} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: 'Việc bị lỡ' });
    const first = list.querySelector('li .rl-nm')!.textContent!;
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Xếp lại: ${first}` }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName(/Sửa việc|Lên lịch/);
    expect(screen.getByDisplayValue(first)).toBeInTheDocument();
  });
});

describe('Thống kê mobile: bộ lọc khoảng thời gian & đồng bộ Desktop', () => {
  it('là ô chọn riêng đồng bộ URL và cập nhật biểu đồ Kế hoạch / Thói quen theo khoảng đã chọn', () => {
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}><MobileStats /></MemoryRouter>);
    const sel = screen.getByRole('combobox', { name: 'Khoảng thời gian' });
    expect(screen.getByText('7 ngày gần nhất')).toBeInTheDocument();
    fireEvent.change(sel, { target: { value: '30' } });
    expect(screen.getByText(/4 tuần gần nhất/)).toBeInTheDocument();
    fireEvent.change(sel, { target: { value: '90' } });
    expect(screen.getByText('12 tuần gần nhất')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Thói quen' }));
    expect(screen.getByText('Nhịp trong tuần')).toBeInTheDocument();
    expect(screen.getByText('Từng thói quen')).toBeInTheDocument();
  });

  it('Kế hoạch mobile: bấm Xếp lại trên việc bị lỡ mở trình sửa việc đúng việc đó', async () => {
    const LinkedTaskEditor = (await import('../components/LinkedTaskEditor')).default;
    render(
      <MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}>
        <MobileStats />
        <LinkedTaskEditor mobile={true} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: 'Việc bị lỡ' });
    const firstBtn = list.querySelector('button.m-rl-act') as HTMLButtonElement;
    expect(firstBtn).not.toBeNull();
    const taskTitle = firstBtn.getAttribute('aria-label')!.replace(/^Xếp lại:\s*/, '');
    fireEvent.click(firstBtn);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName(/Sửa việc|Lên lịch/);
    expect(screen.getByDisplayValue(taskTitle)).toBeInTheDocument();
  });

  it('Kế hoạch: chưa có việc bị dời thì không hiện mục "Việc hay bị dời"', () => {
    const d = useStore.getState().data;
    useStore.setState({ data: { ...d, tasks: d.tasks.map((t) => ({ ...t, moves: undefined })) } });
    render(<MemoryRouter initialEntries={['/thong-ke?r=7&tab=ke-hoach']}><MobileStats /></MemoryRouter>);
    expect(screen.queryByText('Việc hay bị dời')).not.toBeInTheDocument();
    expect(screen.getByText('Việc bị lỡ')).toBeInTheDocument();
  });
});
