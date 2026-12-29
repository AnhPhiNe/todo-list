import { cleanup, act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { hoBus, useHoFeed } from '../../components/ho/feed';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Habit, Task } from '../../store/types';
import { nenCat } from './HoHits';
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

  it('chưa có thói quen: "Thêm thói quen" mở bảng mời thêm', () => {
    load({});
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thói quen' }));
    expect(screen.getByRole('dialog', { name: 'Thói quen' })).toHaveTextContent('Thêm điều bạn muốn làm đều đặn.');
  });

  it('điện thoại: một nút "0/2 thói quen" mở bảng, chạm không tưới nhầm', () => {
    load({ habits: [habit(), habit({ id: 'h2', name: 'Uống nước' })] });
    mount(true);
    fireEvent.click(screen.getByRole('button', { name: /^Thói quen: 0 trên 2 đã xong/ }));
    expect(data().habits.every((h) => !h.log[DAY])).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Thói quen' })).toBeInTheDocument();
  });
});

describe('Hôm nay · "N việc đã lỡ ›" và nút Xong', () => {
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

  it('việc đang tới giờ: Tập trung là nút chính, Xong đứng sau; bấm Xong là hoàn thành', () => {
    load({ tasks: [task({ id: 'a', title: 'Đang làm', start: 880, duration: 60 })] });
    mount();
    expect(screen.getByRole('button', { name: 'Tập trung' })).toHaveClass('u-btn--primary');
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(data().tasks[0].status).toBe('done');
  });

  it('việc đã lỡ: có "Đã xong" ngay cạnh Xếp lại', () => {
    load({ tasks: [task({ id: 'a', title: 'Họp nhóm', start: 780 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Đã xong' }));
    expect(data().tasks[0].status).toBe('done');
  });
});

describe('Hôm nay · Khép ngày', () => {
  const nam = () => [1, 2, 3].map((i) => task({ id: 'k' + i, title: 'Việc ' + i, start: 360 + i * 60 }));
  const mo = () => fireEvent.click(screen.getByRole('button', { name: 'Khép ngày' }));

  it('quyết từng việc, Hoàn tác đưa việc trở lại, ghi cảm xúc vào Nhật ký, thấy việc đầu tiên của mai', () => {
    vi.setSystemTime(new Date(2026, 11, 13, 21, 5));
    load({ tasks: nam() });
    mount(true);
    expect(screen.getByRole('heading', { name: 'Khép ngày hôm nay?' })).toBeInTheDocument();
    mo();
    expect(useHoFeed.getState().feed?.khep).toBe('xem');
    expect(screen.getByRole('heading', { name: /Còn ba việc chưa làm/ })).toBeInTheDocument();
    const viec = (n: string) => within(screen.getByRole('group', { name: n }));
    fireEvent.click(viec('Việc 1').getByRole('button', { name: 'Đã làm' }));
    fireEvent.click(viec('Việc 2').getByRole('button', { name: 'Để sau' }));
    fireEvent.click(viec('Việc 3').getByRole('button', { name: 'Sang mai' }));
    expect(data().tasks.map((t) => [t.status, t.date])).toEqual([['done', '2026-12-13'], ['later', undefined], ['scheduled', '2026-12-14']]);
    expect(screen.getByRole('heading', { name: /Bạn thấy thế nào/ })).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(screen.getByRole('heading', { name: /Còn một việc chưa làm/ })).toBeInTheDocument();
    fireEvent.click(viec('Việc 3').getByRole('button', { name: 'Sang mai' }));

    // chưa chọn cảm xúc thì chưa lưu
    fireEvent.click(screen.getByRole('button', { name: 'Chọn cảm xúc trước' }));
    expect(data().journal).toHaveLength(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Ổn' }));
    fireEvent.change(screen.getByLabelText('Một điều vui, nếu muốn ghi'), { target: { value: 'chạy 3 km' } });
    mo();
    expect(data().journal).toEqual([{ date: '2026-12-13', mood: 3, answers: ['chạy 3 km', '', ''] }]);
    expect(useHoFeed.getState().feed?.khep).toBe('bay');
    expect(screen.getByRole('img', { name: 'Bảy đêm gần nhất, đã khép ngày một đêm' })).toBeInTheDocument();
    expect(screen.getByText(/Việc 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(useHoFeed.getState().feed?.khep).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Sang ngày mai' })).toBeInTheDocument();
  });

  it('giữ nguyên phần đã viết trong Nhật ký, để nguyên việc thì không việc nào đổi, Escape là để lúc khác', () => {
    vi.setSystemTime(new Date(2026, 11, 13, 22, 30));
    load({ tasks: nam(), journal: [{ date: '2026-12-13', mood: 1, answers: ['', 'đau đầu', ''], free: 'ghi dài' }] });
    mount();
    mo();
    fireEvent.click(screen.getByRole('button', { name: 'Để nguyên, tiếp tục' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('heading', { name: 'Khép ngày hôm nay?' })).toBeInTheDocument();
    mo();
    fireEvent.click(screen.getByRole('button', { name: 'Để nguyên, tiếp tục' }));
    expect(screen.getByRole('radio', { name: 'Hơi chán' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Tuyệt' }));
    mo();
    expect(data().journal).toEqual([{ date: '2026-12-13', mood: 4, answers: ['', 'đau đầu', ''], free: 'ghi dài' }]);
    expect(data().tasks.every((t) => t.date === '2026-12-13' && t.status === 'scheduled')).toBe(true);
  });
});

describe('Hôm nay · Đợt D: Xong, hồ đáp lại, màn trống', () => {
  it('bấm Xong: việc kế tiếp nổi lên, thanh "tên việc, Đã xong, Hoàn tác" thay thông báo, chặn chạm lặp, Hoàn tác trả lại', () => {
    load({ tasks: [task({ id: 'a', title: 'Việc một', start: 880, duration: 60 }), task({ id: 'b', title: 'Việc hai', start: 1000 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /^Xong$/ }));
    expect(data().tasks.find((t) => t.id === 'a')?.status).toBe('done');
    expect(useStore.getState().toast).toBeNull();
    const bar = screen.getByRole('status');
    expect(bar).toHaveTextContent('Việc mộtĐã xong, còn 1 việc');
    expect(screen.getByRole('button', { name: 'Sửa việc Việc hai' })).toBeInTheDocument();
    // nút Xong của việc mới nằm đúng chỗ ngón tay: chạm lặp trong 0,7 giây bị bỏ qua
    fireEvent.click(screen.getAllByRole('button', { name: /^Xong$/ })[0]);
    expect(data().tasks.find((t) => t.id === 'b')?.status).toBe('scheduled');
    fireEvent.click(within(bar).getByRole('button', { name: /Hoàn tác/ }));
    expect(data().tasks.find((t) => t.id === 'a')?.status).toBe('scheduled');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('điện thoại: gợn nước chỉ một chiếc, nhường chỗ cho thẻ vừa xong, chạm thuyền thì thôi hẳn', () => {
    load({ tasks: [task({ id: 'a', title: 'Việc một', start: 880, duration: 60 }), task({ id: 'b', title: 'Việc hai', start: 1000 }), task({ id: 'c', title: 'Việc ba', start: 1100 })] });
    const { container } = mount(true);
    expect(container.querySelectorAll('[data-goi]')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Xong$/ }));
    expect(container.querySelector('.hn-moi')).toHaveClass('nhuong');
    expect(container.querySelector('[data-goi]')).toBeNull();
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: /Hoàn tác/ }));
    expect(container.querySelector('.hn-moi')).not.toHaveClass('nhuong');
    fireEvent.click(container.querySelector('[data-goi]')!);
    expect(container.querySelector('[data-goi]')).toBeNull();
  });

  it('chữ dưới thuyền: việc lỡ ghi Lỡ, việc trong một tiếng tới ghi còn mấy phút, còn lại chỉ ghi giờ', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 16, 50));
    load({ tasks: [task({ id: 'a', title: 'Gọi điện', start: 840, duration: 45 }), task({ id: 'b', title: 'Đi chợ', start: 1020, duration: 45 }), task({ id: 'c', title: 'Tổng kết', start: 1230 })] });
    const { container } = mount(true);
    const chu = [...container.querySelectorAll('.hn-hits button:not(.hn-hon)')].map((b) => `${b.className} ${b.querySelector('b')?.textContent}`.trim());
    expect(chu).toEqual(['lo Lỡ 14:00', 'sap 10 phút nữa', '20:30']);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Một việc đã lỡ, hai việc sắp tới.');
    vi.useRealTimers();
  });

  it('dòng giờ ở điện thoại chỉ nói điều thuyền chưa nói; máy tính và việc đang diễn ra ghi đủ', () => {
    vi.useFakeTimers();
    const luc = (gio: number, phut: number, mobile: boolean) => {
      cleanup();
      vi.setSystemTime(new Date(2026, 11, 13, gio, phut));
      load({ tasks: [task({ id: 'a', title: 'Gọi điện', start: 840, duration: 45 })] });
      const { container } = mount(mobile);
      return [container.querySelector('.hn-when .gon')?.textContent, (container.querySelector('.hn-when .du') ?? container.querySelector('.hn-when'))?.textContent];
    };
    expect(luc(12, 26, true)).toEqual(['1 giờ 34 phút nữa', '14:00, còn 1 giờ 34 phút']);
    expect(luc(13, 40, true)).toEqual(['Bắt đầu lúc 14:00', '14:00, còn 20 phút']);
    expect(luc(14, 50, true)).toEqual(['Đã lỡ 50 phút', 'Đã lỡ lúc 14:00']);
    expect(luc(14, 20, true)).toEqual([undefined, 'Đến 14:45, còn 25 phút']);
    expect(luc(12, 26, false)).toEqual([undefined, '14:00, còn 1 giờ 34 phút']);
    vi.useRealTimers();
  });

  it('chữ dưới thuyền không chớp khi khoảng trống dao động quanh mức chạm', () => {
    // số đo thật lúc mới vào: thuyền nổi dần từ -5 lên 2
    let cat = false;
    const ra = [-5, -4.6, -3, -1, 0.3, 2].map((ho) => (cat = nenCat(ho, cat, true)));
    expect(ra).toEqual([false, false, false, false, false, false]);
    expect(nenCat(-16, false, true)).toBe(true);
    expect(nenCat(-5, false, false)).toBe(true);
    // đã cất thì phải thật sự hết chạm mới hiện lại
    expect(nenCat(-1, true, false)).toBe(true);
    expect(nenCat(1, true, false)).toBe(false);
  });

  it('thanh Hoàn tác tự tắt sau 6 giây', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 13, 15, 0));
    load({ tasks: [task({ id: 'a', title: 'Việc một', start: 880, duration: 60 })] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: /^Xong$/ }));
    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(6100));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('xong hết: câu lớn nói phần còn lại là của bạn, rồi Khép ngày (ban ngày không chúc ngủ ngon)', () => {
    load({ tasks: [1, 2, 3].map((i) => task({ id: 'k' + i, title: 'Việc ' + i, start: 300 + i * 60, status: 'done' })) });
    mount();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hết việc rồi. Phần còn lại là của bạn.');
    expect(screen.getByText('3/3 việc đã xong')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Khép ngày' }));
    expect(screen.getByRole('heading', { name: /Hôm nay bạn xong ba\s+việc\. Bạn thấy thế nào/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Tuyệt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Khép ngày' }));
    expect(screen.getByRole('heading', { name: /Khép ngày rồi\. Phần còn lại là của bạn/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(screen.getByRole('heading', { name: /Hôm nay bạn thả 3\s+việc xuống hồ\./ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sang ngày mai/ })).toBeInTheDocument();
  });

  it('màn trống: viết một việc rồi Thả xuống hồ', () => {
    load({});
    mount();
    fireEvent.change(screen.getByRole('textbox', { name: 'Việc đầu tiên' }), { target: { value: 'Gọi cho mẹ 20h' } });
    fireEvent.click(screen.getByRole('button', { name: 'Thả xuống hồ' }));
    expect(data().tasks[0]).toMatchObject({ title: 'Gọi cho mẹ', status: 'scheduled', date: DAY, start: 1200 });
  });

  it('Hôm nay còn trống: chạm một gợi ý thêm việc ngay, có Hoàn tác', () => {
    load({});
    mount();
    expect(screen.getByRole('heading', { level: 1, name: /Hồ đang lặng\./ })).toBeInTheDocument();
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

describe('Hôm nay · mặt hồ', () => {
  const three = () => [task({ id: 'a', title: 'Báo cáo', start: 960 }), task({ id: 'b', title: 'Đọc sách', start: 1200 }), task({ id: 'c', title: 'Đã làm', start: 600, status: 'done' as const })];

  it('ghi việc của hôm nay cho lớp cảnh, rời trang thì xóa', () => {
    load({ tasks: three() });
    const { unmount } = mount();
    const f = useHoFeed.getState().feed!;
    expect(f.tasks.map((t) => [t.id, t.done])).toEqual([['c', true], ['a', false], ['b', false]]);
    expect(f.sel).toBe('a');
    unmount();
    expect(useHoFeed.getState().feed).toBeNull();
  });

  it('chạm một chiếc: việc đó lên khối chính; xong rồi thì trở về việc kế tiếp', () => {
    load({ tasks: three() });
    mount();
    // bộ vẽ hồ báo vị trí thì nút mới hiện
    act(() => hoBus.onFrame!([{ id: 'b', x: 10, y: 20, w: 60, h: 50, show: true }], { n: 2, x: 1, y: 2 }));
    expect(screen.getByRole('button', { name: 'Còn 2 việc nữa' })).toBeInTheDocument();
    // mỗi thẻ mở đúng nhóm của nó, rồi xem được cả ngày
    act(() => hoBus.onFrame!([{ id: 'a', x: 0, y: 0, w: 60, h: 50, show: true }, { id: 'b', x: 10, y: 20, w: 60, h: 50, show: false }], { n: 1, x: 1, y: 2 }, { n: 1, x: 1, y: 90 }));
    fireEvent.click(screen.getByRole('button', { name: '1 việc đã xong' }));
    const xong = within(screen.getByRole('dialog', { name: '1 việc đã xong' }));
    expect(xong.getAllByRole('button', { name: /^Sửa việc/ })).toHaveLength(1);
    expect(xong.getByRole('button', { name: /^Mở lại/ })).toBeInTheDocument();
    fireEvent.click(xong.getByRole('button', { name: 'Xem cả ngày' }));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Lịch trình hôm nay' }), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Còn 1 việc nữa' }));
    const nua = within(screen.getByRole('dialog', { name: 'Còn 1 việc nữa' }));
    expect(nua.getAllByRole('button', { name: /^Sửa việc/ })).toHaveLength(1);
    expect(nua.getByText('Đọc sách')).toBeInTheDocument();
    fireEvent.click(nua.getByRole('button', { name: 'Xem cả ngày' }));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Lịch trình hôm nay' }), { key: 'Escape' });
    act(() => hoBus.onFrame!([{ id: 'b', x: 10, y: 20, w: 60, h: 50, show: true }], null));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn việc Đọc sách' }));
    expect(screen.getByRole('button', { name: 'Sửa việc Đọc sách' })).toBeInTheDocument();
    expect(useHoFeed.getState().feed!.sel).toBe('b');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tuyết trên hồ. Còn hai chiếc thuyền.');
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    expect(data().tasks.find((t) => t.id === 'b')?.status).toBe('done');
    expect(screen.getByRole('button', { name: 'Sửa việc Báo cáo' })).toBeInTheDocument();
  });
});
