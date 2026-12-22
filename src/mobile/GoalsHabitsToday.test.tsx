import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { streak } from '../lib/habits';
import { addDays, today } from '../lib/time';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Habit, Task } from '../store/types';
import { MobileToday } from './MobileToday';

const TODAY = today();
const data = () => useStore.getState().data;

const task = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Viết báo cáo',
  labelId: 'viec',
  duration: 60,
  status: 'scheduled',
  date: TODAY,
  start: 600,
  createdAt: TODAY,
  ...over,
});

const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h1',
  name: 'Đọc sách',
  labelId: 'hoc',
  perWeek: 5,
  at: '21:00',
  log: { [TODAY]: true, [addDays(TODAY, -1)]: true, [addDays(TODAY, -2)]: true },
  ...over,
});

function load(over: Partial<ReturnType<typeof emptyData>>) {
  useStore.setState({ data: { ...emptyData(), ...over }, history: [], toast: null });
}

function renderToday() {
  return render(
    <MemoryRouter initialEntries={['/hom-nay']}>
      <Routes>
        <Route element={<Outlet context={{ openSearch: () => {} }} />}>
          <Route path="/hom-nay" element={<MobileToday />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  load({});
});

describe('A3 · Lịch hôm nay: chỉ ô tích đánh dấu xong', () => {
  it('chạm thân dòng mở trình sửa việc, không đổi trạng thái', () => {
    load({ tasks: [task()] });
    renderToday();
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sửa việc: Viết báo cáo' }));
    expect(data().tasks[0].status).toBe('scheduled');
    // trình sửa mở ngay trong bảng, có ô tên chứa tên việc
    expect(screen.getByDisplayValue('Viết báo cáo')).toBeInTheDocument();
    expect(useStore.getState().history).toHaveLength(0);
  });

  it('chạm ô tích tròn đánh dấu xong, chạm lại thì mở lại; ô tích có aria-pressed', () => {
    load({ tasks: [task()] });
    renderToday();
    fireEvent.click(screen.getByRole('button', { name: /việc đã xong/ }));
    const dlg = screen.getByRole('dialog', { name: 'Lịch trình hôm nay' });
    const chk = within(dlg).getByRole('button', { name: 'Đánh dấu xong: Viết báo cáo' });
    expect(chk).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chk);
    expect(data().tasks[0].status).toBe('done');
    fireEvent.click(within(dlg).getByRole('button', { name: /Đã xong · 1/ }));
    const again = within(dlg).getByRole('button', { name: 'Mở lại: Viết báo cáo' });
    expect(again).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(again);
    expect(data().tasks[0].status).toBe('scheduled');
  });
});

describe('B5 · Thói quen ở Hôm nay', () => {
  // điện thoại: cụm nụ là một nút mở bảng Thói quen; tưới trong bảng bằng đúng toggleHabitDay
  const openSheet = () => {
    fireEvent.click(screen.getByRole('button', { name: /^Thói quen: \d trên \d đã xong/ }));
    return screen.getByRole('dialog', { name: 'Thói quen' });
  };

  it('chạm cụm nụ mở bảng, không tưới nhầm; chạm hàng chưa tưới thì tưới, và vẫn có thể Hoàn tác', () => {
    load({ habits: [habit({ log: {} })] });
    renderToday();
    const dlg = openSheet();
    expect(data().habits[0].log[TODAY]).toBeUndefined();
    expect(dlg).toHaveTextContent('0 / 1 đã xong hôm nay.');
    const row = within(dlg).getByRole('button', { name: 'Đánh dấu đã làm: Đọc sách' });
    expect(row).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(row);
    expect(data().habits[0].log[TODAY]).toBe(true);
    expect(within(dlg).getByRole('button', { name: 'Bỏ đánh dấu: Đọc sách' })).toHaveAttribute('aria-pressed', 'true');
    act(() => useStore.getState().undo());
    expect(data().habits[0].log[TODAY]).toBeUndefined();
  });

  it('chạm hàng đã tưới thì bỏ tưới (một chạm), và Hoàn tác được', () => {
    load({ habits: [habit()] });
    renderToday();
    const dlg = openSheet();
    const row = within(dlg).getByRole('button', { name: 'Bỏ đánh dấu: Đọc sách' });
    expect(row).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(row);
    expect(data().habits[0].log[TODAY]).toBeUndefined();
    expect(data().habits[0].log[addDays(TODAY, -1)]).toBe(true);
    expect(useStore.getState().toast?.undoable).toBe(true);
    expect(within(dlg).getByRole('button', { name: 'Đánh dấu đã làm: Đọc sách' })).toHaveAttribute('aria-pressed', 'false');
    act(() => useStore.getState().undo());
    expect(data().habits[0].log[TODAY]).toBe(true);
  });

  it('"Thói quen ›" mở bảng ngay trên Hôm nay, có lối "Thói quen mới" và "Mở trang Thói quen"', () => {
    load({ habits: [habit()] });
    renderToday();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen' });
    expect(within(dlg).getByRole('button', { name: 'Thói quen mới' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Mở trang Thói quen' })).toBeInTheDocument();
  });

  it('chưa có thói quen nào thì mời thêm, không hiện 0/0', () => {
    load({});
    renderToday();
    expect(screen.getByRole('button', { name: /Thêm thói quen/ })).toBeInTheDocument();
    expect(screen.queryByText(/0 \/ 0/)).toBeNull();
  });
});
