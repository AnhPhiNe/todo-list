import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Habit, Task } from '../../store/types';
import { TodayView } from './TodayView';

const DAY = '2026-12-13';
const data = () => useStore.getState().data;
const task = (over: Partial<Task>): Task => ({ id: 't', title: 'Việc', labelId: 'viec', duration: 30, status: 'scheduled', date: DAY, start: 600, createdAt: DAY, ...over });
const habit = (over: Partial<Habit> = {}): Habit => ({ id: 'h1', name: 'Đọc sách', labelId: 'hoc', perWeek: 5, log: {}, ...over });
const load = (over: Partial<ReturnType<typeof emptyData>>) => useStore.setState({ data: { ...emptyData(), ...over }, history: [], toast: null });

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}
const mount = (mobile = false) =>
  render(
    <MemoryRouter initialEntries={['/hom-nay']}>
      <Routes>
        <Route path="/hom-nay" element={<><TodayView mobile={mobile} /><Where /></>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 13, 15, 0)); // 15:00 chủ nhật 13/12/2026
});
afterEach(() => vi.useRealTimers());

describe('Hôm nay · bảng Thói quen ngay trên trang', () => {
  it('"Thói quen ›" mở bảng chứ không chuyển trang; chạm hàng là tưới, Hoàn tác được', () => {
    load({ habits: [habit()] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /^Thói quen.*đã xong/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/hom-nay');
    const dlg = screen.getByRole('dialog', { name: 'Thói quen' });
    expect(dlg).toHaveTextContent('0 / 1 đã xong hôm nay.');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Đánh dấu đã làm: Đọc sách' }));
    expect(data().habits[0].log[DAY]).toBe(true);
    expect(useStore.getState().toast?.undoable).toBe(true);
    act(() => useStore.getState().undo());
    expect(data().habits[0].log[DAY]).toBeUndefined();
  });

  it('"Thói quen mới" và "Mở trang Thói quen" đi tới trang Thói quen', () => {
    load({ habits: [habit()] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /^Thói quen.*đã xong/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen mới' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/thoi-quen?them=1');
  });

  it('"+n" khi có hơn 4 thói quen mở bảng; chưa có thói quen thì bảng mời thêm', () => {
    load({ habits: ['a', 'b', 'c', 'd', 'e'].map((x) => habit({ id: x, name: 'TQ ' + x })) });
    const { unmount } = mount();
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 2 thói quen' }));
    expect(screen.getByRole('dialog', { name: 'Thói quen' })).toBeInTheDocument();
    unmount();
    load({});
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Thêm thói quen/ }));
    expect(screen.getByRole('dialog', { name: 'Thói quen' })).toHaveTextContent('Thêm điều bạn muốn làm đều đặn.');
  });

  it('điện thoại: cả cụm nụ là một nút (không có nút tưới lẻ nhỏ hơn 44px)', () => {
    load({ habits: [habit(), habit({ id: 'h2', name: 'Uống nước' })] });
    mount(true);
    expect(document.querySelectorAll('.hn-sprig')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^Thói quen: 0 trên 2 đã xong/ }));
    expect(data().habits.every((h) => !h.log[DAY])).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Thói quen' })).toBeInTheDocument();
  });
});

describe('Hôm nay · "N việc đã lỡ ›" và nút Hoàn thành', () => {
  it('"N việc đã lỡ ›" mở danh sách đã lọc Đã lỡ; "Tất cả" xem được cả ngày', () => {
    load({ tasks: [task({ id: 'a', title: 'Họp nhóm', start: 780 }), task({ id: 'b', title: 'Luyện nghe', start: 830 }), task({ id: 'c', title: 'Đọc sách', start: 1200 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /2 việc đã lỡ/ }));
    const dlg = screen.getByRole('dialog', { name: 'Lịch trình hôm nay' });
    expect(within(dlg).getByRole('tab', { name: /Đã lỡ/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(dlg).getByText('Họp nhóm')).toBeInTheDocument();
    expect(within(dlg).queryByText('Đọc sách')).toBeNull();
    fireEvent.click(within(dlg).getByRole('tab', { name: 'Tất cả' }));
    expect(within(dlg).getByText('Đọc sách')).toBeInTheDocument();
  });

  it('khi không có việc lỡ thì không có bộ lọc Đã lỡ', () => {
    load({ tasks: [task({ id: 'c', title: 'Đọc sách', start: 1200 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    const dlg = screen.getByRole('dialog', { name: 'Lịch trình hôm nay' });
    expect(within(dlg).queryByRole('tab', { name: /Đã lỡ/ })).toBeNull();
    expect(within(dlg).getByRole('tab', { name: 'Chưa xong' })).toBeInTheDocument();
  });

  it('nút Hoàn thành là vòng tròn rỗng (tích chỉ hiện khi rê nhờ CSS) và bấm là hoàn thành', () => {
    load({ tasks: [task({ id: 'a', title: 'Đang làm', start: 880, duration: 60 })] });
    mount();
    const b = screen.getByRole('button', { name: /Hoàn thành/ });
    expect(b.querySelector('.hn-donechk')).not.toBeNull();
    fireEvent.click(b);
    expect(data().tasks[0].status).toBe('done');
  });
});
