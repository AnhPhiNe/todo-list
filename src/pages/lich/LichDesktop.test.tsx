import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '../../components/Layout';
import { addDays, today } from '../../lib/time';
import { occurrence } from '../../store/repeat';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { AppData, Task, TaskSeries } from '../../store/types';
import { HabitsPage } from '../HabitsPage';
import { LichPage } from '../LichPage';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  title: 'Viết báo cáo tuần',
  labelId: 'viec',
  duration: 60,
  status: 'scheduled',
  date: today(),
  start: 600,
  createdAt: today(),
  ...over,
});

const load = (tasks: Task[], extra: Partial<AppData> = {}) =>
  useStore.setState({ data: { ...emptyData(), tasks, ...extra }, history: [], toast: null });

const taskOf = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id);

const renderLich = (entry = '/lich') =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <LichPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Lịch desktop: tay nắm đổi thời lượng và menu chuột phải', () => {
  it('Tạo mới trên thanh bên mở đúng biểu mẫu Hộp việc, Lịch hoặc Thói quen', async () => {
    localStorage.setItem('nhip-welcomed', '1');
    load([]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/hom-nay']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/hom-nay" element={<h1>Hôm nay</h1>} />
            <Route path="/lich" element={<LichPage />} />
            <Route path="/thoi-quen" element={<HabitsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const create = screen.getByRole('button', { name: 'Tạo mới' });
    await user.click(create);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Việc trong Hộp việc' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(create).toHaveFocus();
    expect(create).toHaveAttribute('aria-expanded', 'false');

    await user.click(create);
    await user.click(screen.getByRole('button', { name: 'Việc trong Hộp việc' }));
    const inbox = within(screen.getByRole('dialog', { name: 'Thêm vào Hộp việc' }));
    expect(inbox.queryByLabelText('Giờ bắt đầu')).toBeNull();
    await user.type(inbox.getByLabelText('Tên việc mới'), 'Gọi cửa hàng');
    await user.click(inbox.getByRole('button', { name: 'Lưu vào Hộp việc' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Gọi cửa hàng', status: 'inbox' });
    expect(screen.getByRole('heading', { name: 'Hôm nay' })).toBeInTheDocument();

    await user.click(create);
    await user.click(screen.getByRole('link', { name: 'Việc trên Lịch' }));
    const schedule = within(await screen.findByRole('dialog', { name: 'Thêm lịch mới' }));
    expect(schedule.getByLabelText('Giờ bắt đầu')).toBeInTheDocument();
    await user.click(schedule.getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(create);
    await user.click(screen.getByRole('link', { name: 'Thói quen mới' }));
    expect(await screen.findByRole('dialog', { name: 'Thói quen mới' })).toBeInTheDocument();
  });

  it('nhấp một lần vào ô trống, nhập giờ kết thúc và lưu đúng thời lượng', async () => {
    load([]);
    const { container } = renderLich('/lich?v=d');
    const column = container.querySelector<HTMLElement>('.dcol')!;
    const user = userEvent.setup();
    fireEvent.pointerDown(column, { button: 0 });
    fireEvent.pointerUp(column, { button: 0 });

    expect(column.querySelector('[data-calendar-draft]')).toHaveTextContent('06:00–06:30');
    expect(screen.queryByRole('dialog', { name: 'Thêm lịch mới' })).not.toBeInTheDocument();
    const dialog = within(await screen.findByRole('dialog', { name: 'Thêm lịch mới' }));
    expect(dialog.getByLabelText('Giờ bắt đầu')).toHaveValue('06:00');
    expect(dialog.getByRole('button', { name: 'Lưu vào Lịch' })).toBeDisabled();
    fireEvent.change(dialog.getByLabelText('Tên việc mới'), { target: { value: 'Đọc tài liệu' } });
    fireEvent.change(dialog.getByLabelText('Giờ kết thúc'), { target: { value: '06:45' } });
    expect(column.querySelector('[data-calendar-draft]')).toHaveTextContent('06:00–06:45');
    expect(dialog.getByText(/45 phút/)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Lưu vào Lịch' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Đọc tài liệu', start: 360, duration: 45 });
    expect(column.querySelector('[data-calendar-draft]')).not.toBeInTheDocument();
  });

  it('thêm việc chưa xếp từ nút trên thanh lịch', async () => {
    load([]);
    renderLich('/lich?v=m');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm việc' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Thêm lịch mới' }));
    fireEvent.change(dialog.getByLabelText('Tên việc mới'), { target: { value: 'Việc chưa đặt giờ' } });
    await user.click(dialog.getByText('Tùy chọn lịch'));
    await user.click(dialog.getByRole('button', { name: 'Lưu vào Hộp việc' }));
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Việc chưa đặt giờ', status: 'inbox' });
    expect(useStore.getState().data.tasks[0]?.date).toBeUndefined();
  });

  it('tay nắm .rz có tooltip đổi thời lượng và khối việc được chọn mang class sel', () => {
    load([makeTask({ id: 't1', title: 'Họp nhóm sáng' })]);
    renderLich('/lich?v=w');

    const ev = screen.getByRole('button', { name: /Họp nhóm sáng/ });
    const rz = ev.querySelector('.rz');
    expect(rz).not.toBeNull();
    expect(rz).toHaveAttribute('title', 'Kéo để đổi thời lượng');

    fireEvent.contextMenu(ev, { clientX: 200, clientY: 180 });
    expect(ev).toHaveClass('sel');
  });

  it('chuột phải vào khối việc mở ContextMenu với đủ các mục và kẹp tọa độ trong viewport', () => {
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
    try {
      load([makeTask({ id: 't1', title: 'Soạn tài liệu' })]);
      renderLich('/lich?v=w');

      const ev = screen.getByRole('button', { name: /Soạn tài liệu/ });
      fireEvent.contextMenu(ev, { clientX: 1010, clientY: 750 });

      const menu = screen.getByRole('menu', { name: 'Thao tác cho Soạn tài liệu' });
      expect(menu).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Sửa chi tiết…' })).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Đánh dấu đã xong' })).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Bắt đầu tập trung' })).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Nhân bản sang ngày mai' })).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Đưa về Hộp việc' })).toBeInTheDocument();
      expect(within(menu).getByRole('menuitem', { name: 'Xóa việc' })).toBeInTheDocument();

      const left = Number.parseFloat(menu.style.left);
      const top = Number.parseFloat(menu.style.top);
      expect(left).toBeGreaterThanOrEqual(8);
      expect(left).toBeLessThanOrEqual(1024 - 244 - 8);
      expect(top).toBeGreaterThanOrEqual(8);
      expect(top).toBeLessThanOrEqual(768 - 296 - 8);
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: origW });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: origH });
    }
  });

  it('chọn Sửa chi tiết… mở TaskEditor với đúng dữ liệu việc', async () => {
    load([makeTask({ id: 't1', title: 'Ôn bài Toán' })]);
    const user = userEvent.setup();
    renderLich('/lich?v=d');

    fireEvent.contextMenu(screen.getByRole('button', { name: /Ôn bài Toán/ }), { clientX: 240, clientY: 200 });
    await user.click(screen.getByRole('menuitem', { name: 'Sửa chi tiết…' }));

    expect(screen.queryByRole('menu')).toBeNull();
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Ôn bài Toán');
  });

  it('Đánh dấu đã xong, Nhân bản sang ngày mai, Bỏ giờ và Xóa đều hoạt động và hoàn tác được', async () => {
    const td = today();
    load([makeTask({ id: 't1', title: 'Kiểm thử API', date: td, start: 600, duration: 45 })]);
    const user = userEvent.setup();
    renderLich('/lich?v=w');

    // 1. Đánh dấu đã xong -> hoàn tác
    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    await user.click(screen.getByRole('menuitem', { name: 'Đánh dấu đã xong' }));
    expect(taskOf('t1')?.status).toBe('done');

    // Mở lại menu khi đã xong sẽ hiện "Đánh dấu chưa xong"
    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    expect(screen.getByRole('menuitem', { name: 'Đánh dấu chưa xong' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();

    act(() => useStore.getState().undo());
    expect(taskOf('t1')?.status).toBe('scheduled');

    // 2. Nhân bản sang ngày mai -> hoàn tác
    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    await user.click(screen.getByRole('menuitem', { name: 'Nhân bản sang ngày mai' }));
    const tasksAfterDup = useStore.getState().data.tasks;
    expect(tasksAfterDup).toHaveLength(2);
    const copy = tasksAfterDup.find((t) => t.id !== 't1')!;
    expect(copy).toMatchObject({
      title: 'Kiểm thử API',
      date: addDays(td, 1),
      start: 600,
      duration: 45,
      status: 'scheduled',
    });
    expect(copy.repeatSeriesId).toBeUndefined();
    expect(copy.repeatOn).toBeUndefined();

    act(() => useStore.getState().undo());
    expect(useStore.getState().data.tasks).toHaveLength(1);

    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    await user.click(screen.getByRole('menuitem', { name: 'Bỏ giờ, giữ ngày' }));
    expect(taskOf('t1')).toMatchObject({ date: td, status: 'scheduled' });
    expect(taskOf('t1')?.start).toBeUndefined();
    act(() => useStore.getState().undo());

    // 3. Đưa về Hộp việc -> hoàn tác
    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    await user.click(screen.getByRole('menuitem', { name: 'Đưa về Hộp việc' }));
    expect(taskOf('t1')?.status).toBe('inbox');
    expect(taskOf('t1')?.date).toBeUndefined();
    expect(taskOf('t1')?.start).toBeUndefined();

    act(() => useStore.getState().undo());
    expect(taskOf('t1')).toMatchObject({ status: 'scheduled', date: td, start: 600 });

    // 4. Xóa việc -> hoàn tác
    fireEvent.contextMenu(screen.getByRole('button', { name: /Kiểm thử API/ }), { clientX: 200, clientY: 180 });
    await user.click(screen.getByRole('menuitem', { name: 'Xóa việc' }));
    expect(taskOf('t1')).toBeUndefined();

    act(() => useStore.getState().undo());
    expect(taskOf('t1')?.title).toBe('Kiểm thử API');
  });

  it('Ctrl+Z trong khung ứng dụng hoàn tác được thao tác Xóa từ ContextMenu', async () => {
    localStorage.setItem('nhip-welcomed', '1');
    load([makeTask({ id: 't1', title: 'Gọi khách hàng' })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich?v=w']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/lich" element={<LichPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.contextMenu(screen.getByRole('button', { name: /Gọi khách hàng/ }), { clientX: 240, clientY: 200 });
    await user.click(screen.getByRole('menuitem', { name: 'Xóa việc' }));
    expect(taskOf('t1')).toBeUndefined();

    await user.keyboard('{Control>}z{/Control}');
    expect(taskOf('t1')?.title).toBe('Gọi khách hàng');
  });

  it('buổi thuộc chuỗi lặp đang hoạt động ẩn Bỏ giờ và hiện Bỏ qua kỳ này', async () => {
    const td = today();
    const series: TaskSeries = {
      id: 'rp1',
      title: 'Đọc sách tối',
      labelId: 'hoc',
      duration: 30,
      start: 1200,
      firstDate: td,
      cadence: 'daily',
      skipped: [],
    };
    const occ = occurrence(series, td);
    load([occ], { taskSeries: [series] });
    const user = userEvent.setup();
    const { container } = renderLich('/lich?v=w');

    const occEl = container.querySelector<HTMLElement>(`.ev[data-id="${occ.id}"]`)!;
    fireEvent.contextMenu(occEl, { clientX: 220, clientY: 180 });
    expect(screen.queryByRole('menuitem', { name: 'Đưa về Hộp việc' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Bỏ qua kỳ này' }));

    expect(taskOf(occ.id)).toBeUndefined();
    expect(useStore.getState().data.taskSeries?.[0]?.skipped).toContain(td);

    act(() => useStore.getState().undo());
    expect(taskOf(occ.id)?.title).toBe('Đọc sách tối');
  });

  it('chuột phải đóng DetailPopover đang mở và chọn Bắt đầu tập trung điều hướng đúng', async () => {
    load([makeTask({ id: 't1', title: 'Đọc báo cáo', duration: 45, labelId: 'hoc' })]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich?v=w']}>
        <Routes>
          <Route path="/lich" element={<LichPage />} />
          <Route path="/tap-trung" element={<div data-testid="focus-page">Phiên tập trung</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const ev = screen.getByRole('button', { name: /Đọc báo cáo/ });
    ev.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeInTheDocument();

    fireEvent.contextMenu(ev, { clientX: 220, clientY: 200 });
    expect(screen.queryByRole('button', { name: 'Bắt đầu tập trung' })).toBeNull();

    await user.click(screen.getByRole('menuitem', { name: 'Bắt đầu tập trung' }));
    expect(screen.getByTestId('focus-page')).toBeInTheDocument();
  });

  it('hỗ trợ phím mũi tên, Home, End, Esc đóng menu trả focus, và click ngoài / cuộn đóng menu', async () => {
    load([makeTask({ id: 't1', title: 'Luyện nghe' })]);
    const user = userEvent.setup();
    renderLich('/lich?v=w');

    const ev = screen.getByRole('button', { name: /Luyện nghe/ });
    fireEvent.contextMenu(ev, { clientX: 200, clientY: 200 });

    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus();

    await user.keyboard('{End}');
    expect(items[items.length - 1]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(items[0]).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(items[items.length - 1]).toHaveFocus();

    await user.keyboard('{Home}');
    expect(items[0]).toHaveFocus();

    // Esc đóng menu và trả focus về khối việc
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(ev).toHaveFocus();

    // Click ngoài đóng menu
    fireEvent.contextMenu(ev, { clientX: 200, clientY: 200 });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();

    // Cuộn trang đóng menu
    fireEvent.contextMenu(ev, { clientX: 200, clientY: 200 });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('Lịch desktop: Lịch Tháng (tên việc, khu vườn, kéo thả, chuột phải)', () => {
  it('hiển thị cả cây/hoa lẫn tối đa 3 tên việc, và nhãn +N khi ngày có nhiều hơn 3 việc', () => {
    const td = today();
    const dayThree = addDays(td, 1);
    const dayFive = addDays(td, 2);
    load([
      makeTask({ id: 'a1', title: 'Việc A1', date: dayThree, start: 480 }),
      makeTask({ id: 'a2', title: 'Việc A2', date: dayThree, start: 540 }),
      makeTask({ id: 'a3', title: 'Việc A3', date: dayThree, start: 600 }),
      makeTask({ id: 'b1', title: 'Việc B1', date: dayFive, start: 480 }),
      makeTask({ id: 'b2', title: 'Việc B2', date: dayFive, start: 540 }),
      makeTask({ id: 'b3', title: 'Việc B3', date: dayFive, start: 600 }),
      makeTask({ id: 'b4', title: 'Việc B4', date: dayFive, start: 660 }),
      makeTask({ id: 'b5', title: 'Việc B5', date: dayFive, start: 720 }),
    ]);

    const { container } = renderLich('/lich?v=m');

    const cellThree = container.querySelector<HTMLElement>(`.mcell[data-dn="${dayThree}"]`)!;
    expect(cellThree).toHaveClass('has');
    expect(cellThree.querySelector('svg.plant')).not.toBeNull();
    expect(cellThree.querySelectorAll('.mev')).toHaveLength(3);
    expect(within(cellThree).getByText('Việc A1')).toBeInTheDocument();
    expect(within(cellThree).getByText('Việc A2')).toBeInTheDocument();
    expect(within(cellThree).getByText('Việc A3')).toBeInTheDocument();
    expect(cellThree.querySelector('.mmore')).toBeNull();

    const cellFive = container.querySelector<HTMLElement>(`.mcell[data-dn="${dayFive}"]`)!;
    expect(cellFive).toHaveClass('has');
    expect(cellFive.querySelector('svg.plant')).not.toBeNull();
    expect(cellFive.querySelectorAll('.mev')).toHaveLength(2);
    expect(within(cellFive).getByText('Việc B1')).toBeInTheDocument();
    expect(within(cellFive).getByText('Việc B2')).toBeInTheDocument();
    expect(within(cellFive).getByText('+3')).toBeInTheDocument();
  });

  it('kéo thả việc từ ngày A sang ô ngày B dời đúng ngày, giữ nguyên start/duration và undo() trả về ngày cũ', () => {
    const dayA = today();
    const dayB = addDays(dayA, 2);
    load([makeTask({ id: 't-move', title: 'Chốt kế hoạch', date: dayA, start: 870, duration: 75 })]);

    const { container } = renderLich('/lich?v=m');
    const cellA = container.querySelector<HTMLElement>(`.mcell[data-dn="${dayA}"]`)!;
    const cellB = container.querySelector<HTMLElement>(`.mcell[data-dn="${dayB}"]`)!;
    const mev = cellA.querySelector<HTMLElement>('.mev[data-id="t-move"]')!;

    const storeData: Record<string, string> = {};
    const dt = {
      effectAllowed: 'all',
      dropEffect: 'none',
      setData: (k: string, v: string) => {
        storeData[k] = v;
      },
      getData: (k: string) => storeData[k] ?? '',
    };

    fireEvent.dragStart(mev, { dataTransfer: dt });
    fireEvent.dragOver(cellB, { dataTransfer: dt });
    expect(cellB).toHaveClass('over');

    fireEvent.drop(cellB, { dataTransfer: dt });
    expect(cellB).not.toHaveClass('over');

    expect(taskOf('t-move')).toMatchObject({ date: dayB, start: 870, duration: 75, status: 'scheduled' });
    expect(useStore.getState().history).toHaveLength(1);
    expect(cellB.querySelector('.mev[data-id="t-move"]')).not.toBeNull();
    expect(cellA.querySelector('.mev[data-id="t-move"]')).toBeNull();

    // Hoàn tác trả về ngày A với đúng start và duration
    act(() => useStore.getState().undo());
    expect(taskOf('t-move')).toMatchObject({ date: dayA, start: 870, duration: 75, status: 'scheduled' });
    expect(cellA.querySelector('.mev[data-id="t-move"]')).not.toBeNull();

    // Thả lại vào đúng ngày A không ghi thêm lịch sử hoàn tác
    const mevAgain = cellA.querySelector<HTMLElement>('.mev[data-id="t-move"]')!;
    fireEvent.dragStart(mevAgain, { dataTransfer: dt });
    fireEvent.dragOver(cellA, { dataTransfer: dt });
    fireEvent.drop(cellA, { dataTransfer: dt });
    expect(useStore.getState().history).toHaveLength(0);
    expect(taskOf('t-move')?.date).toBe(dayA);
  });

  it('kéo việc từ danh sách cột phải (.agi) sang ô ngày khác cũng dời được', () => {
    const dayA = today();
    const dayB = addDays(dayA, 3);
    load([makeTask({ id: 't-agi', title: 'Gửi hợp đồng', date: dayA, start: 540, duration: 30 })]);

    const { container } = renderLich('/lich?v=m');
    const agi = screen.getByRole('button', { name: /Gửi hợp đồng/ });
    const cellB = container.querySelector<HTMLElement>(`.mcell[data-dn="${dayB}"]`)!;

    fireEvent.dragStart(agi);
    fireEvent.dragOver(cellB);
    fireEvent.drop(cellB);

    expect(taskOf('t-agi')).toMatchObject({ date: dayB, start: 540, duration: 30 });
  });

  it('chuột phải trên .mev và .agi trong MonthView đều mở được ContextMenu và bấm .mev mở TaskEditor', async () => {
    const td = today();
    load([makeTask({ id: 't-ctx', title: 'Tổng duyệt bản dựng', date: td, start: 630, duration: 45 })]);
    const user = userEvent.setup();

    const { container } = renderLich('/lich?v=m');
    const mev = container.querySelector<HTMLElement>('.mev[data-id="t-ctx"]')!;

    // Chuột phải trên .mev
    fireEvent.contextMenu(mev, { clientX: 300, clientY: 220 });
    const menu = screen.getByRole('menu', { name: 'Thao tác cho Tổng duyệt bản dựng' });
    expect(within(menu).getByRole('menuitem', { name: 'Sửa chi tiết…' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();

    // Chuột phải trên .agi ở cột phải
    const agi = screen.getByRole('button', { name: /Tổng duyệt bản dựng/ });
    fireEvent.contextMenu(agi, { clientX: 820, clientY: 320 });
    expect(screen.getByRole('menu', { name: 'Thao tác cho Tổng duyệt bản dựng' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    // Bấm vào .mev mở TaskEditor
    await user.click(mev);
    const dlg = screen.getByRole('dialog', { name: 'Sửa việc' });
    expect((within(dlg).getByLabelText('Tên việc') as HTMLInputElement).value).toBe('Tổng duyệt bản dựng');
  });
});
