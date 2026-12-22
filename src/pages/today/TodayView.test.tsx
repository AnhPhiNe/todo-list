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
    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm 3 thói quen' }));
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
  it('"N việc đã lỡ ›" mở danh sách có nhóm Đã lỡ đứng đầu kèm Xếp lại; việc còn lại ở nhóm dưới', () => {
    load({ tasks: [task({ id: 'a', title: 'Họp nhóm', start: 780 }), task({ id: 'b', title: 'Luyện nghe', start: 830 }), task({ id: 'c', title: 'Đọc sách', start: 1200 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /2 việc đã lỡ/ }));
    const dlg = screen.getByRole('dialog', { name: 'Lịch trình hôm nay' });
    const late = within(dlg).getByRole('region', { name: 'Đã lỡ' });
    expect(within(late).getByText('Họp nhóm')).toBeInTheDocument();
    expect(within(late).queryByText('Đọc sách')).toBeNull();
    expect(within(late).getByRole('button', { name: /Xếp lại vào giờ trống/ })).toBeInTheDocument();
    expect(within(within(dlg).getByRole('region', { name: 'Còn lại' })).getByText('Đọc sách')).toBeInTheDocument();
    expect(within(dlg).queryByRole('tab')).toBeNull();
  });

  it('khi không có việc lỡ thì không có nhóm Đã lỡ', () => {
    load({ tasks: [task({ id: 'c', title: 'Đọc sách', start: 1200 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    const dlg = screen.getByRole('dialog', { name: 'Lịch trình hôm nay' });
    expect(within(dlg).queryByRole('region', { name: 'Đã lỡ' })).toBeNull();
    expect(within(dlg).getByText('Đọc sách')).toBeInTheDocument();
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

describe('Hôm nay (điện thoại) · Khép lại hôm nay gọn', () => {
  it('khuya: tiêu đề "Dời N việc sang mai?", không danh sách hàng, một dòng tóm tắt mở danh sách, nút chính dời hết', () => {
    vi.setSystemTime(new Date(2026, 11, 13, 23, 0));
    load({ tasks: [1, 2, 3, 4, 5].map((i) => task({ id: 'k' + i, title: 'Việc ' + i, start: 360 + i * 60 })) });
    mount(true);
    expect(screen.getByRole('heading', { name: 'Dời 5 việc sang mai?' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Thật ra đã xong/ })).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Xem cả 5 việc còn lại' }));
    expect(screen.getByRole('dialog', { name: 'Lịch trình hôm nay' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dời 5 việc sang mai' }));
    expect(data().tasks.every((t) => t.date === '2026-12-14')).toBe(true);
  });
});

describe('Hôm nay · Đợt D: Xong, hồ đáp lại, màn trống', () => {
  it('bấm Hoàn thành: việc kế tiếp nổi lên, thanh "Xong · tên việc  Hoàn tác" thay thông báo, chặn chạm lặp, Hoàn tác trả lại', () => {
    load({ tasks: [task({ id: 'a', title: 'Việc một', start: 880, duration: 60 }), task({ id: 'b', title: 'Việc hai', start: 1000 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Hoàn thành/ }));
    expect(data().tasks.find((t) => t.id === 'a')?.status).toBe('done');
    expect(useStore.getState().toast).toBeNull();
    const bar = screen.getByRole('status');
    expect(bar).toHaveTextContent('Xong·Việc một');
    expect(screen.getByRole('button', { name: 'Sửa việc Việc hai' })).toBeInTheDocument();
    // nút Hoàn thành của việc mới nằm đúng chỗ ngón tay: chạm lặp trong 0,7 giây bị bỏ qua
    fireEvent.click(screen.getAllByRole('button', { name: /Hoàn thành/ })[0]);
    expect(data().tasks.find((t) => t.id === 'b')?.status).toBe('scheduled');
    fireEvent.click(within(bar).getByRole('button', { name: /Hoàn tác/ }));
    expect(data().tasks.find((t) => t.id === 'a')?.status).toBe('scheduled');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('thanh Hoàn tác tự tắt sau 6 giây', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 15, 0));
    load({ tasks: [task({ id: 'a', title: 'Việc một', start: 880, duration: 60 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /Hoàn thành/ }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(6100));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('việc cuối ngày: "6/6 việc đã xong", "Xong hết việc hôm nay.", Khép lại hôm nay rồi hiện số đốm', () => {
    load({ tasks: [1, 2, 3].map((i) => task({ id: 'k' + i, title: 'Việc ' + i, start: 300 + i * 60, status: 'done' })) });
    mount();
    expect(screen.getByRole('heading', { name: 'Xong hết việc hôm nay.' })).toBeInTheDocument();
    expect(screen.getByText('3/3 việc đã xong')).toBeInTheDocument();
    expect(document.querySelectorAll('.hn-lake i.on')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Khép lại hôm nay' }));
    expect(screen.getByRole('heading', { name: /Hôm nay hồ sáng 3\s+đốm\./ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sang ngày mai/ })).toBeInTheDocument();
  });

  it('đốm sáng tối đa 6', () => {
    load({ tasks: Array.from({ length: 8 }, (_, i) => task({ id: 'k' + i, title: 'Việc ' + i, start: 300 + i * 30, status: 'done' })) });
    mount();
    expect(document.querySelectorAll('.hn-lake i.on')).toHaveLength(6);
  });

  it('Hôm nay còn trống: chạm một gợi ý thêm việc ngay, có Hoàn tác', () => {
    load({});
    mount();
    expect(screen.getByRole('heading', { name: 'Hôm nay còn trống.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Đi bộ 15 phút/ }));
    expect(data().tasks).toHaveLength(1);
    expect(data().tasks[0]).toMatchObject({ title: 'Đi bộ', duration: 15, status: 'scheduled', date: DAY });
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: /Hoàn tác/ }));
    expect(data().tasks).toHaveLength(0);
  });

  it('chỉ có việc chưa có giờ: "N việc chưa có giờ." và Xếp vào hôm nay đặt giờ cho từng việc', () => {
    load({ tasks: [task({ id: 'i1', title: 'A', status: 'inbox', date: undefined, start: undefined }), task({ id: 'i2', title: 'B', status: 'inbox', date: undefined, start: undefined })] });
    mount();
    expect(screen.getByRole('heading', { name: '2 việc chưa có giờ.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xếp vào hôm nay' }));
    expect(data().tasks.every((t) => t.status === 'scheduled' && t.date === DAY && typeof t.start === 'number' && (t.start as number) >= 900)).toBe(true);
  });
});
