import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { streak } from '../lib/habits';
import { addDays, today } from '../lib/time';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Habit, Task } from '../store/types';
import { MobileGoals } from './MobileGoals';
import { MobileHabits } from './MobileHabits';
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

describe('A4 · Sửa và xóa Mục tiêu', () => {
  const renderGoals = () =>
    render(
      <MemoryRouter>
        <MobileGoals />
      </MemoryRouter>,
    );

  beforeEach(() => useStore.getState().resetDemo());

  it('sửa tên, đích, nhãn, giờ/tuần, hạn; giữ nguyên chặng và việc nhỏ', () => {
    renderGoals();
    const g0 = data().goals[0];
    fireEvent.click(screen.getByRole('button', { name: `Sửa mục tiêu ${g0.title}` }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: 'Đạt TOEIC 800' } });
    fireEvent.change(within(dlg).getByLabelText('Đích cụ thể'), { target: { value: '800 điểm' } });
    fireEvent.change(within(dlg).getByLabelText('Giờ / tuần'), { target: { value: '6' } });
    fireEvent.click(within(dlg).getByRole('button', { name: /Thể thao/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));

    const g = data().goals[0];
    expect(g).toMatchObject({ id: g0.id, title: 'Đạt TOEIC 800', doneWhen: '800 điểm', hours: 6, labelId: 'sk' });
    expect(g.milestones).toHaveLength(g0.milestones.length);
    expect(g.milestones.flatMap((m) => m.tasks)).toHaveLength(g0.milestones.flatMap((m) => m.tasks).length);
    expect(screen.queryByRole('dialog', { name: 'Sửa mục tiêu' })).toBeNull();
    // một bước, hoàn tác được
    act(() => useStore.getState().undo());
    expect(data().goals[0].title).toBe(g0.title);
  });

  it('không lưu được khi thiếu tên', () => {
    renderGoals();
    fireEvent.click(screen.getByRole('button', { name: /^Sửa mục tiêu/ }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.change(within(dlg).getByLabelText('Tên mục tiêu'), { target: { value: '  ' } });
    expect(within(dlg).getByRole('button', { name: 'Lưu' })).toBeDisabled();
  });

  it('xóa phải qua bước xác nhận; Giữ lại không xóa; xóa xong Hoàn tác được', () => {
    renderGoals();
    const n = data().goals.length;
    const g0 = data().goals[0];
    fireEvent.click(screen.getByRole('button', { name: /^Sửa mục tiêu/ }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa mục tiêu' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa' }));
    expect(data().goals).toHaveLength(n);
    const confirm = within(dlg).getByRole('alertdialog', { name: 'Xác nhận xóa mục tiêu' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Giữ lại' }));
    expect(data().goals).toHaveLength(n);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa mục tiêu' }));
    expect(data().goals).toHaveLength(n - 1);
    expect(data().goals.some((g) => g.id === g0.id)).toBe(false);
    expect(useStore.getState().toast?.undoable).toBe(true);
    act(() => useStore.getState().undo());
    expect(data().goals).toHaveLength(n);
    expect(data().goals[0]).toEqual(g0);
  });
});

describe('A4 · Sửa Thói quen', () => {
  const renderHabits = () =>
    render(
      <MemoryRouter>
        <MobileHabits />
      </MemoryRouter>,
    );

  it('đổi tên, nhãn, số buổi, giờ nhắc nhưng giữ nguyên lịch sử và chuỗi ngày', () => {
    load({ habits: [habit()] });
    renderHabits();
    const logBefore = { ...data().habits[0].log };
    const run = streak(data().habits[0], TODAY);
    fireEvent.click(screen.getByRole('button', { name: /xem 12 tuần/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa thói quen' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: 'Đọc sách 30 trang' } });
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Số buổi mỗi tuần' })).getByRole('button', { name: '6' }));
    fireEvent.change(within(dlg).getByLabelText('Giờ nhắc'), { target: { value: '07:30' } });
    fireEvent.click(within(dlg).getByRole('button', { name: /Thể thao/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));

    const h = data().habits[0];
    expect(h).toMatchObject({ id: 'h1', name: 'Đọc sách 30 trang', perWeek: 6, at: '07:30', labelId: 'sk' });
    expect(h.log).toEqual(logBefore);
    expect(streak(h, TODAY)).toBe(run);
    expect(screen.queryByRole('dialog', { name: 'Sửa thói quen' })).toBeNull();
  });

  it('tên rỗng báo lỗi và không đổi gì', () => {
    load({ habits: [habit()] });
    renderHabits();
    fireEvent.click(screen.getByRole('button', { name: /xem 12 tuần/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa thói quen' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: ' ' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Cần có tên thói quen');
    expect(data().habits[0].name).toBe('Đọc sách');
  });

  it('xóa thói quen cần xác nhận rồi mới xóa, và Hoàn tác khôi phục đủ lịch sử', () => {
    load({ habits: [habit()] });
    renderHabits();
    expect(document.querySelector('.m-hwk-sticky')).not.toHaveClass('stuck');
    const before = data().habits[0];
    fireEvent.click(screen.getByRole('button', { name: /xem 12 tuần/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    expect(data().habits).toHaveLength(1);
    const confirm = screen.getByRole('alertdialog', { name: 'Xác nhận xóa thói quen' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Giữ lại' }));
    expect(data().habits).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Xóa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa thói quen' }));
    expect(data().habits).toHaveLength(0);
    act(() => useStore.getState().undo());
    expect(data().habits[0]).toEqual(before);
  });

  it('thêm thói quen gắn mục tiêu, nút tick có aria-pressed, chi tiết có Mốc kế tiếp và trang trống ẩn 0/0', () => {
    useStore.getState().resetDemo();
    const g0 = data().goals[0];
    const { unmount } = renderHabits();

    // thêm thói quen mới gắn sẵn mục tiêu và xóa giờ nhắc 1 chạm
    fireEvent.click(screen.getByRole('button', { name: /^\s*Thói quen\s*$/ }));
    const dlg = screen.getByRole('dialog', { name: 'Thêm thói quen mới' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: 'Luyện phát âm' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa giờ nhắc' }));
    fireEvent.change(within(dlg).getByLabelText('Giúp đạt mục tiêu'), { target: { value: g0.id } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    const created = data().habits.find((x) => x.name === 'Luyện phát âm');
    expect(created).toMatchObject({ goalId: g0.id });
    expect(created?.at).toBeUndefined();

    // nút tick hôm nay có aria-pressed phản hồi đúng
    const ck = screen.getByRole('button', { name: 'Đánh dấu Luyện phát âm hôm nay' });
    expect(ck).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(ck);
    expect(screen.getByRole('button', { name: 'Bỏ đánh dấu Luyện phát âm hôm nay' })).toHaveAttribute('aria-pressed', 'true');

    // bảng chi tiết 12 tuần có Mốc kế tiếp và liên kết mục tiêu
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Luyện phát âm, .*giúp đạt ${g0.title}, xem 12 tuần`) }));
    const detail = screen.getByRole('dialog', { name: 'Luyện phát âm' });
    expect(within(detail).getByRole('progressbar', { name: 'Tiến độ tới mốc kế tiếp' })).toBeInTheDocument();
    expect(within(detail).getByRole('button', { name: new RegExp(g0.title) })).toBeInTheDocument();
    unmount();

    // trạng thái trống ẩn thẻ Tuần này 0/0 và hiện nút Tạo thói quen ngay
    load({ habits: [] });
    renderHabits();
    expect(screen.queryByText(/Tuần này/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tạo thói quen/ }));
    expect(screen.getByRole('dialog', { name: 'Thêm thói quen mới' })).toBeInTheDocument();
  });
});
