import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { MobileCalendar } from './MobileCalendar';
import {
  LONG_PRESS_MS,
  calcMovedStart,
  calcResizedDuration,
  fmtEndClock,
  laneBox,
} from './calendar/useTouchSchedule';
import { detectHorizontalSwipe } from './useSwipeX';

const DEC_1 = '2026-12-01';

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Viết báo cáo',
  labelId: 'viec',
  duration: 60,
  status: 'scheduled',
  date: DEC_1,
  start: 540, // 09:00
  createdAt: '2026-11-30',
  ...over,
});

function loadTasks(tasks: Task[]) {
  useStore.setState({ data: { ...emptyData(), tasks }, history: [], toast: null });
}

function renderCal() {
  return render(
    <MemoryRouter initialEntries={['/lich']}>
      <MobileCalendar />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(2026, 11, 1, 10, 30)); // Thứ ba 01/12/2026 10:30
  loadTasks([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useTouchSchedule helpers', () => {
  it('calcMovedStart làm tròn 15 phút, cộng độ cuộn và kẹp trong [00:00 .. 24:00 - duration]', () => {
    // 84px/giờ -> 42px = 30 phút
    expect(calcMovedStart(540, 42, 0, 84, 60)).toBe(570);
    expect(calcMovedStart(540, 21, 21, 84, 60)).toBe(570);
    // kẹp đầu ngày 00:00 (0)
    expect(calcMovedStart(60, -200, 0, 84, 60)).toBe(0);
    // kẹp cuối ngày 24:00 (1440 - 90 = 1350)
    expect(calcMovedStart(1260, 400, 0, 84, 90)).toBe(1350);
  });

  it('calcResizedDuration làm tròn 15 phút và kẹp trong [15 .. min(1080, 24:00 - start)]', () => {
    expect(calcResizedDuration(540, 60, 42, 0, 84)).toBe(90);
    expect(calcResizedDuration(540, 30, -100, 0, 84)).toBe(15);
    expect(calcResizedDuration(1380, 30, 300, 0, 84)).toBe(60); // 23:00 -> tối đa 60p tới 24:00
    expect(calcResizedDuration(360, 60, 5000, 0, 84)).toBe(1080);
  });

  it('detectHorizontalSwipe: ngang trội và |dx| >= 50 thì đổi, dọc trội hoặc quá ngắn thì thôi', () => {
    expect(detectHorizontalSwipe(-80, 10)).toBe(1);
    expect(detectHorizontalSwipe(80, -15)).toBe(-1);
    expect(detectHorizontalSwipe(-49, 0)).toBe(0);
    expect(detectHorizontalSwipe(-60, 40)).toBe(1); // vòng cung ngón cái tự nhiên vẫn tính
    expect(detectHorizontalSwipe(-60, 61)).toBe(0);
    expect(detectHorizontalSwipe(10, -140)).toBe(0);
  });

  it('laneBox chia làn đều với khe 2px và fmtEndClock giữ 24:00', () => {
    expect(laneBox(0, 2)).toEqual({ left: 'calc(0% + 1px)', width: 'calc(50% - 2px)' });
    expect(laneBox(1, 2)).toEqual({ left: 'calc(50% + 1px)', width: 'calc(50% - 2px)' });
    expect(fmtEndClock(1440)).toBe('24:00');
    expect(fmtEndClock(600)).toBe('10:00');
  });
});

describe('MobileCalendar (P2)', () => {
  it('lùi/tới tháng (Thg 12 → Thg 11 → Thg 12 → Thg 1/2027), lùi/tới ngày, tuần, 3N và nút Hôm nay', () => {
    renderCal();

    // Chế độ Tháng: lùi và tới đầy đủ
    fireEvent.click(screen.getByRole('button', { name: 'Tháng' }));
    expect(screen.getByRole('button', { name: 'Thg 12' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Lùi' }));
    expect(screen.getByRole('button', { name: /Thg 11/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Về hôm nay' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tới' }));
    expect(screen.getByRole('button', { name: 'Thg 12' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tới' }));
    expect(screen.getByRole('button', { name: /Thg 1\/2027/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Về hôm nay' }));
    expect(screen.getByRole('button', { name: 'Thg 12' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Về hôm nay' })).not.toBeInTheDocument();

    // Chế độ Ngày: ±1 ngày, vuốt dải tuần (±7 ngày) và nút Hôm nay (không còn khung + Trống đứt nét hay nút tuần lặp lại)
    fireEvent.click(screen.getByRole('button', { name: 'Ngày' }));
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');
    expect(document.querySelector('.m-cal-free-slot')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tuần sau' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tới' }));
    expect(screen.getByText('T4, 2/12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Về hôm nay' })).toBeInTheDocument();

    const strip = screen.getByRole('group', { name: 'Chọn ngày trong tuần' });
    // Dải 7 ngày đồng bộ T2..CN, không nhồi chữ "Hôm nay" vào ô hẹp
    expect(within(strip).queryByText('Hôm nay')).toBeNull();
    expect(within(strip).getByText('T3')).toBeInTheDocument();
    const thuBaBtn = within(strip).getByText('3').closest('button')!;
    fireEvent.pointerDown(thuBaBtn, { pointerId: 10, clientX: 250, clientY: 90, button: 0, isPrimary: true });
    fireEvent.pointerUp(thuBaBtn, { pointerId: 10, clientX: 150, clientY: 94 });
    fireEvent.click(thuBaBtn, { detail: 1 }); // click tổng hợp sau vuốt phải bị chặn để không nhảy lại Thứ tư 3/12
    expect(screen.getByText('T4, 9/12')).toBeInTheDocument();

    fireEvent.pointerDown(strip, { pointerId: 11, clientX: 120, clientY: 90, button: 0, isPrimary: true });
    fireEvent.pointerUp(strip, { pointerId: 11, clientX: 230, clientY: 92 });
    expect(screen.getByText('T4, 2/12')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.click(within(strip).getByText('1').closest('button')!);
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Chế độ 3N: ±3 ngày; nút Về hôm nay chỉ hiện khi hôm nay không nằm trong 3 cột đang xem
    fireEvent.click(screen.getByRole('button', { name: '3 ngày' }));
    expect(screen.queryByRole('button', { name: 'Về hôm nay' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tới' }));
    expect(screen.getByText('T5 3/12 – T7 5/12')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Về hôm nay' }));
    expect(screen.queryByRole('button', { name: 'Về hôm nay' })).not.toBeInTheDocument();
  });

  it('vuốt ngang đổi ngày/tháng, không đổi khi vuốt dọc hoặc bắt đầu trên nút', () => {
    loadTasks([makeTask({ id: 't1', title: 'Họp sáng' })]);
    renderCal();
    const region = screen.getByRole('region', { name: 'Lịch ngày' });

    // Vuốt dọc không đổi ngày
    fireEvent.pointerDown(region, { pointerId: 1, clientX: 160, clientY: 320, button: 0, isPrimary: true });
    fireEvent.pointerUp(region, { pointerId: 1, clientX: 175, clientY: 160 });
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Bắt đầu trên khối việc vẫn vuốt được (khối việc phủ phần lớn lưới), và không mở chi tiết việc
    const evBtn = screen.getByRole('button', { name: /^Họp sáng,/ });
    fireEvent.pointerDown(evBtn, { pointerId: 2, clientX: 240, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(evBtn, { pointerId: 2, clientX: 100, clientY: 205 });
    fireEvent.click(evBtn, { detail: 1 });
    expect(screen.getByText('T4, 2/12')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Về hôm nay' }));
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Thanh kéo đổi thời lượng không bao giờ là vuốt ngang
    const rz = screen.getByRole('slider', { name: 'Kéo để đổi thời lượng' });
    fireEvent.pointerDown(rz, { pointerId: 12, clientX: 240, clientY: 260, button: 0, isPrimary: true });
    fireEvent.pointerUp(rz, { pointerId: 12, clientX: 100, clientY: 262 });
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Vuốt sang trái trên vùng lịch -> tiến 1 ngày
    fireEvent.pointerDown(region, { pointerId: 3, clientX: 260, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(region, { pointerId: 3, clientX: 170, clientY: 210 });
    expect(screen.getByText('T4, 2/12')).toBeInTheDocument();

    // Vuốt sang phải -> lùi 1 ngày
    fireEvent.pointerDown(region, { pointerId: 4, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(region, { pointerId: 4, clientX: 210, clientY: 208 });
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Chế độ Tháng: vuốt sang trái ngay trên ô ngày (.m-cal-plant) -> sang Thg 1/2027
    fireEvent.click(screen.getByRole('button', { name: 'Tháng' }));
    const mRegion = screen.getByRole('region', { name: 'Lịch tháng' });
    const plantCell = mRegion.querySelector('.m-cal-plant') as HTMLElement;
    expect(plantCell).toBeTruthy();
    fireEvent.pointerDown(plantCell, { pointerId: 5, clientX: 260, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(plantCell, { pointerId: 5, clientX: 140, clientY: 205 });
    expect(screen.getByRole('button', { name: /Thg 1\/2027/ })).toBeInTheDocument();
  });

  it('vuốt bằng ngón tay (touch) trên lưới giờ vẫn đổi ngày dù trình duyệt đã hủy pointer; giữ-kéo thì không vuốt', () => {
    loadTasks([makeTask({ id: 't1', title: 'Họp sáng', start: 540, duration: 60 })]);
    renderCal();
    const col = document.querySelector('.m-cal-col') as HTMLElement;
    const tp = (x: number, y: number) => ({ identifier: 1, clientX: x, clientY: y, target: col });
    const swipeTouch = (el: Element, x1: number, x2: number, y = 300, dy = 6) => {
      fireEvent.pointerDown(el, { pointerId: 30, pointerType: 'touch', clientX: x1, clientY: y, button: 0, isPrimary: true });
      fireEvent.touchStart(el, { touches: [tp(x1, y)], changedTouches: [tp(x1, y)] });
      // Vùng cuộn bên trong làm trình duyệt hủy pointer ngay khi ngón tay trượt: không được nuốt cú vuốt nữa.
      fireEvent.pointerCancel(el, { pointerId: 30, pointerType: 'touch' });
      for (let i = 1; i <= 6; i++) {
        const x = x1 + ((x2 - x1) * i) / 6;
        fireEvent.touchMove(el, { touches: [tp(x, y + (dy * i) / 6)], changedTouches: [tp(x, y + (dy * i) / 6)] });
      }
      fireEvent.touchEnd(el, { touches: [], changedTouches: [tp(x2, y + dy)] });
    };

    swipeTouch(col, 300, 120);
    expect(screen.getByText('T4, 2/12')).toBeInTheDocument();
    swipeTouch(document.querySelector('.m-cal-col')!, 100, 300);
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');
    // dọc trội: là cuộn, không đổi ngày
    swipeTouch(document.querySelector('.m-cal-col')!, 200, 160, 200, 180);
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');

    // Giữ đủ 280ms trên khối việc rồi kéo ngang: là giữ-kéo, không đổi ngày
    const evBtn = screen.getByRole('button', { name: /^Họp sáng,/ });
    fireEvent.pointerDown(evBtn, { pointerId: 31, pointerType: 'touch', clientX: 200, clientY: 120, button: 0, isPrimary: true });
    fireEvent.touchStart(evBtn, { touches: [tp(200, 120)], changedTouches: [tp(200, 120)] });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent.pointerMove(window, { pointerId: 31, pointerType: 'touch', clientX: 60, clientY: 122 });
    fireEvent.touchMove(evBtn, { touches: [tp(60, 122)], changedTouches: [tp(60, 122)] });
    fireEvent.pointerUp(window, { pointerId: 31, pointerType: 'touch', clientX: 60, clientY: 122 });
    fireEvent.touchEnd(evBtn, { touches: [], changedTouches: [tp(60, 122)] });
    expect(document.querySelector('.m-cal-subdate')).toHaveTextContent('Hôm nay · T3, 1/12');
  });

  it('chế độ 3N: hai việc trùng giờ chia thành 2 làn riêng biệt, không chồng khít', () => {
    loadTasks([
      makeTask({ id: 'a', title: 'Họp sản phẩm', start: 540, duration: 60 }),
      makeTask({ id: 'b', title: 'Đọc tài liệu', start: 570, duration: 60 }),
    ]);
    renderCal();
    fireEvent.click(screen.getByRole('button', { name: '3 ngày' }));

    const btnA = screen.getByRole('button', { name: /Họp sản phẩm/ });
    const btnB = screen.getByRole('button', { name: /Đọc tài liệu/ });
    expect(btnA.style.width).toBe('calc(50% - 2px)');
    expect(btnB.style.width).toBe('calc(50% - 2px)');
    expect(btnA.style.left).toBe('calc(0% + 1px)');
    expect(btnB.style.left).toBe('calc(50% + 1px)');
  });

  it('chế độ Ngày: khối việc là button focus được và không có button lồng nhau', () => {
    loadTasks([makeTask({ id: 't1', title: 'Thiết kế màn hình' })]);
    const { container } = renderCal();

    const evBtn = screen.getByRole('button', { name: /Thiết kế màn hình, 09:00 – 10:00/ });
    expect(evBtn.tagName).toBe('BUTTON');
    evBtn.focus();
    expect(evBtn).toHaveFocus();

    // Không bao giờ có <button> lồng trong <button>
    expect(container.querySelectorAll('button button')).toHaveLength(0);

    // Nút tick hoàn thành là anh em và vẫn hoạt động bình thường
    fireEvent.click(screen.getByRole('button', { name: 'Xong: Thiết kế màn hình' }));
    expect(useStore.getState().data.tasks[0].status).toBe('done');
  });

  it('sheet Chi tiết mở TaskEditor embedded, sửa tên/giờ lưu 1 bước và Hoàn tác được', () => {
    loadTasks([
      makeTask({ id: 't1', title: 'Ôn đề cũ', start: 540, duration: 45 }),
      makeTask({ id: 't2', title: 'Việc thứ hai', start: 660, duration: 30 }),
    ]);
    renderCal();

    const firstEvent = screen.getByRole('button', { name: /^Ôn đề cũ,/ });
    expect(firstEvent).toHaveTextContent('09:00 – 09:45');
    expect(screen.getByRole('button', { name: /^Việc thứ hai,/ })).toHaveTextContent('11:00 – 11:30');
    fireEvent.click(firstEvent);
    const detailDlg = screen.getByRole('dialog', { name: 'Chi tiết việc' });
    fireEvent.click(within(detailDlg).getByRole('button', { name: 'Sửa việc' }));

    const editDlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    fireEvent.change(within(editDlg).getByLabelText('Tên việc'), { target: { value: 'Ôn đề mới' } });
    fireEvent.change(within(editDlg).getByLabelText('Giờ bắt đầu'), { target: { value: '14:30' } });
    fireEvent.click(within(editDlg).getByRole('button', { name: 'Lưu' }));

    expect(screen.queryByRole('dialog', { name: 'Sửa việc' })).not.toBeInTheDocument();
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')).toMatchObject({ title: 'Ôn đề mới', start: 870 });
    expect(useStore.getState().history).toHaveLength(1);

    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')).toMatchObject({ title: 'Ôn đề cũ', start: 540 });

    // Mở việc khác sau khi sửa không bị kẹt ở chế độ Sửa
    fireEvent.click(screen.getByRole('button', { name: /^Việc thứ hai,/ }));
    expect(screen.getByRole('dialog', { name: 'Chi tiết việc' })).toBeInTheDocument();
  });

  it('khay Chưa xếp hiện cả việc có ngày chưa có giờ (lên trước) lẫn Hộp việc và mở được TaskEditor', () => {
    loadTasks([
      makeTask({ id: 'inb', title: 'Mua sổ tay', status: 'inbox', date: undefined, start: undefined, duration: 30 }),
      makeTask({ id: 'td-no-time', title: 'Gọi điện xác nhận', status: 'scheduled', date: DEC_1, start: undefined, duration: 30 }),
      makeTask({ id: 'fri-no-time', title: 'Gửi hợp đồng', status: 'scheduled', date: '2026-12-04', start: undefined, duration: 45 }),
    ]);
    renderCal();

    // nút khay hiển thị luôn số việc chưa xếp giờ (3)
    const trayBtn = screen.getByRole('button', { name: /Chưa xếp/ });
    expect(trayBtn).toHaveTextContent('3');
    fireEvent.click(trayBtn);

    const dlg = screen.getByRole('dialog', { name: 'Chưa xếp giờ' });
    expect(within(dlg).getByRole('heading', { name: 'Chưa xếp giờ (3)' })).toBeInTheDocument();
    expect(within(dlg).getByText('Hôm nay · chưa xếp giờ')).toBeInTheDocument();
    expect(within(dlg).getByText('T6 4/12 · chưa xếp giờ')).toBeInTheDocument();
    expect(within(dlg).getByText('Mua sổ tay')).toBeInTheDocument();

    // Thứ tự: việc đã có ngày lên trước việc inbox
    const mainBtns = within(dlg).getAllByRole('button', { name: /^Sửa / });
    expect(mainBtns.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Sửa Gọi điện xác nhận',
      'Sửa Gửi hợp đồng',
      'Sửa Mua sổ tay',
    ]);

    // Bấm thân việc mở TaskEditor để đặt giờ
    fireEvent.click(mainBtns[0]);
    const editDlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    fireEvent.change(within(editDlg).getByLabelText('Giờ bắt đầu'), { target: { value: '15:00' } });
    fireEvent.click(within(editDlg).getByRole('button', { name: 'Lưu' }));

    expect(useStore.getState().data.tasks.find((t) => t.id === 'td-no-time')).toMatchObject({ date: DEC_1, start: 900 });
  });

  it('giữ-rồi-kéo 280ms dời giờ theo bước 15 phút (kèm ghi chú trùng giờ), chặn mở chi tiết và Hoàn tác được', () => {
    loadTasks([
      makeTask({ id: 't1', title: 'Thiết kế giao diện', start: 540, duration: 60 }),
      makeTask({ id: 't2', title: 'Họp nhanh', start: 600, duration: 30 }),
    ]);
    renderCal();

    const evBtn = screen.getByRole('button', { name: /^Thiết kế giao diện,/ });

    // Trượt > 8px trước 280ms -> hủy giữ-kéo, không đổi giờ
    fireEvent.pointerDown(evBtn, { pointerId: 1, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 220 });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 260 });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(540);

    // Giữ đủ 280ms rồi kéo xuống +42px (+30p ở 84px/giờ -> 09:30, trùng với Họp nhanh 10:00)
    fireEvent.pointerDown(evBtn, { pointerId: 2, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 120, clientY: 242 });
    expect(screen.getAllByText('09:30 – 10:30').length).toBeGreaterThanOrEqual(1);

    fireEvent.pointerUp(window, { pointerId: 2, clientX: 120, clientY: 242 });
    // Click phát sinh ngay sau khi thả bị chặn, không mở sheet chi tiết
    fireEvent.click(evBtn);
    expect(screen.queryByRole('dialog', { name: 'Chi tiết việc' })).not.toBeInTheDocument();

    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(570);
    expect(useStore.getState().toast?.message).toContain('trùng với “Họp nhanh”');
    expect(useStore.getState().history).toHaveLength(1);

    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(540);

    // pointercancel giữa chừng: hủy sạch, không lưu
    fireEvent.pointerDown(evBtn, { pointerId: 3, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    fireEvent.pointerMove(window, { pointerId: 3, clientX: 120, clientY: 284 });
    fireEvent.pointerCancel(window, { pointerId: 3 });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.start).toBe(540);
  });

  it('chế độ 3N: giữ-rồi-kéo sang cột ngày bên cạnh đổi cả ngày và giờ', () => {
    loadTasks([makeTask({ id: 't1', title: 'Đọc sách', date: DEC_1, start: 540, duration: 60 })]);
    const { container } = renderCal();
    fireEvent.click(screen.getByRole('button', { name: '3 ngày' }));

    const cols = container.querySelectorAll<HTMLElement>('.m-cal-3d-col');
    expect(cols).toHaveLength(3);
    cols.forEach((col, i) => {
      col.getBoundingClientRect = () =>
        ({ left: 50 + i * 100, right: 150 + i * 100, top: 100, bottom: 1300, width: 100, height: 1200, x: 50 + i * 100, y: 100, toJSON: () => ({}) }) as DOMRect;
    });

    const evBtn = screen.getByRole('button', { name: /Đọc sách/ });
    fireEvent.pointerDown(evBtn, { pointerId: 1, clientX: 200, clientY: 300, button: 0, isPrimary: true });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    // Kéo sang cột thứ 3 (2026-12-02, clientX = 300) và xuống 34px (+30p ở 68px/giờ)
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 300, clientY: 334 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 300, clientY: 334 });

    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')).toMatchObject({ date: '2026-12-02', start: 570 });
  });

  it('kéo tay nắm .m-cal-rz đổi thời lượng theo bước 15 phút và Hoàn tác được', () => {
    loadTasks([makeTask({ id: 't1', title: 'Luyện nghe', start: 540, duration: 60 })]);
    const { container } = renderCal();

    const rz = container.querySelector<HTMLElement>('.m-cal-rz')!;
    expect(rz).toHaveAttribute('aria-label', 'Kéo để đổi thời lượng');

    fireEvent.pointerDown(rz, { pointerId: 1, clientX: 120, clientY: 300, button: 0, isPrimary: true });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 120, clientY: 342 }); // +42px = +30p
    expect(screen.getByText('09:00 – 10:30 · 1 giờ 30')).toBeInTheDocument();
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 120, clientY: 342 });

    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.duration).toBe(90);
    expect(useStore.getState().history).toHaveLength(1);

    act(() => {
      useStore.getState().undo();
    });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.duration).toBe(60);

    // pointercancel không lưu
    fireEvent.pointerDown(rz, { pointerId: 2, clientX: 120, clientY: 300, button: 0, isPrimary: true });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 120, clientY: 384 });
    fireEvent.pointerCancel(window, { pointerId: 2 });
    expect(useStore.getState().data.tasks.find((t) => t.id === 't1')?.duration).toBe(60);
  });

  it('sheet Thêm lịch mới cho nhập giờ 22:30 + 90p (tới 24:00), 120p và báo lỗi khi vượt 24:00', () => {
    renderCal();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm việc' }));

    const dlg = screen.getByRole('dialog', { name: 'Thêm lịch mới' });
    const titleInput = within(dlg).getByRole('textbox', { name: 'Tên việc mới' });
    const timeInput = within(dlg).getByLabelText('Giờ bắt đầu') as HTMLInputElement;
    const endInput = within(dlg).getByLabelText('Giờ kết thúc') as HTMLInputElement;
    const saveBtn = within(dlg).getByRole('button', { name: 'Lưu vào Lịch' });

    // Quá 24:00 (23:00 + 2g) -> báo lỗi và khóa nút Lưu
    fireEvent.change(timeInput, { target: { value: '23:00' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '2g' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('24:00');
    expect(saveBtn).toBeDisabled();

    // Thời lượng < 5p (23:00 -> 23:03) -> báo lỗi
    fireEvent.change(endInput, { target: { value: '23:03' } });
    expect(within(dlg).getByRole('alert')).toHaveTextContent('ít nhất 5 phút');
    expect(saveBtn).toBeDisabled();

    // Nhập 22:30 đến 00:00 (24:00 = 90 phút) -> lưu thành công
    fireEvent.change(titleInput, { target: { value: 'Đọc sách tối' } });
    fireEvent.change(timeInput, { target: { value: '22:30' } });
    fireEvent.change(endInput, { target: { value: '00:00' } });
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    expect(useStore.getState().data.tasks[0]).toMatchObject({
      title: 'Đọc sách tối',
      date: DEC_1,
      start: 1350,
      duration: 90,
      status: 'scheduled',
    });

    // Mở lại và chọn 22:00 + mốc 2g (120p) ngay trên thanh 5 nút -> lưu thành công
    fireEvent.click(screen.getByRole('button', { name: 'Thêm việc' }));
    const dlg2 = screen.getByRole('dialog', { name: 'Thêm lịch mới' });
    fireEvent.change(within(dlg2).getByRole('textbox', { name: 'Tên việc mới' }), { target: { value: 'Học sâu' } });
    fireEvent.change(within(dlg2).getByLabelText('Giờ bắt đầu'), { target: { value: '22:00' } });
    fireEvent.click(within(dlg2).getByRole('button', { name: '2g' }));
    fireEvent.click(within(dlg2).getByRole('button', { name: 'Lưu vào Lịch' }));

    expect(useStore.getState().data.tasks[0]).toMatchObject({
      title: 'Học sâu',
      date: DEC_1,
      start: 1320,
      duration: 120,
      status: 'scheduled',
    });
  });

  it('chạm một lần tô khung giờ và mở biểu mẫu ngay, còn kéo để cuộn thì không mở', () => {
    const { container } = renderCal();
    const column = container.querySelector<HTMLElement>('.m-cal-col')!;
    fireEvent.pointerDown(column, { pointerType: 'touch', clientX: 40, clientY: 24 });
    fireEvent.pointerMove(column, { pointerType: 'touch', clientX: 40, clientY: 70 });
    fireEvent.click(column, { clientX: 40, clientY: 70 });
    expect(screen.queryByRole('dialog', { name: 'Thêm lịch mới' })).not.toBeInTheDocument();
    expect(column.querySelector('[data-calendar-draft]')).not.toBeInTheDocument();
    fireEvent.pointerDown(column, { pointerType: 'touch', clientX: 40, clientY: 24 });
    fireEvent.click(column, { clientX: 40, clientY: 24 });
    // Khung giờ được tô và bảng mở ngay trong cùng lượt chạm (lưới 24 giờ bắt đầu từ 00:00)
    expect(column.querySelector('[data-calendar-draft]')).toHaveTextContent('00:15–00:45');
    const dialog = within(screen.getByRole('dialog', { name: 'Thêm lịch mới' }));
    expect(dialog.getByLabelText('Tên việc mới')).toHaveFocus();
    expect(dialog.getByLabelText('Giờ bắt đầu')).toHaveValue('00:15');
    expect(dialog.getByLabelText('Giờ kết thúc')).toHaveValue('00:45');
    fireEvent.change(dialog.getByLabelText('Giờ kết thúc'), { target: { value: '01:00' } });
    expect(column.querySelector('[data-calendar-draft]')).toHaveTextContent('00:15–01:00');
    fireEvent.click(dialog.getByRole('button', { name: 'Hủy' }));
    expect(column.querySelector('[data-calendar-draft]')).not.toBeInTheDocument();
  });

  it('chế độ Tháng giữ danh sách việc (gồm cả việc chưa có giờ) và mở chi tiết sửa được', () => {
    loadTasks([
      makeTask({ id: 't1', title: 'Chạy bộ sáng', date: DEC_1, start: 420, duration: 30 }),
      makeTask({ id: 't2', title: 'Đóng tiền điện', date: DEC_1, start: undefined, duration: 15 }),
    ]);
    renderCal();
    fireEvent.click(screen.getByRole('button', { name: 'Tháng' }));

    expect(screen.getByText('Chạy bộ sáng')).toBeInTheDocument();
    expect(screen.getByText('Đóng tiền điện')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Đóng tiền điện/ }));
    const dlg = screen.getByRole('dialog', { name: 'Chi tiết việc' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Sửa việc' }));
    const editDlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    fireEvent.change(within(editDlg).getByLabelText('Giờ bắt đầu'), { target: { value: '19:00' } });
    fireEvent.click(within(editDlg).getByRole('button', { name: 'Lưu' }));

    expect(useStore.getState().data.tasks.find((t) => t.id === 't2')).toMatchObject({ date: DEC_1, start: 1140 });
  });
});
