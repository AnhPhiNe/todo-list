import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { addDays, today } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { LichPage } from '../LichPage';

/* Thao tác của trang Lịch: bảng Trùng giờ, thả việc lặp ra ngoài, đổi nhãn và xóa việc lặp, phím, bảng Dời…, kéo tạo việc.
 * Lưới trong jsdom: mọi getBoundingClientRect là 0, nên phút ở con trỏ y = 360 + y / 1.4 (mốc 6:00, 1.4 px mỗi phút ở chế độ Ngày). */

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
const TOMORROW = () => addDays(today(), 1);
const mk = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 60, status: 'scheduled', date: TOMORROW(), start: 600, createdAt: today(), ...o });
const load = (tasks: Task[], taskSeries?: unknown[]) => useStore.setState({ data: { ...emptyData(), tasks, ...(taskSeries ? { taskSeries: taskSeries as never } : {}) }, history: [], toast: null });
const tk = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;
const yOf = (minute: number) => (minute - 360) * 1.4;
const renderLich = (url: string) => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <LichPage />
    </MemoryRouter>,
  );
};
const series = (o: Record<string, unknown> = {}) => ({ id: 's1', title: 'Chạy bộ', labelId: 'hoc', duration: 30, start: 600, firstDate: today(), cadence: 'daily', skipped: [], ...o });
const repeatTask = () => mk('r1', { title: 'Chạy bộ', duration: 30, repeatSeriesId: 's1', repeatOn: TOMORROW() });

/** Một lần kéo bằng con trỏ: bấm ở `from`, đi tới `to`, rồi trả bước thả cho từng test quyết định. */
function pointer(type: string, target: EventTarget, x: number, y: number) {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & Record<string, unknown>;
  Object.assign(ev, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y });
  act(() => {
    target.dispatchEvent(ev);
  });
}
const colOf = (d = TOMORROW()) => document.querySelector<HTMLElement>(`.col[data-day="${d}"]`)!;
const evOf = (id: string) => document.querySelector<HTMLElement>(`.pg-lich .ev[data-id="${id}"]`)!;
const stubPoint = (els: Element[]) => {
  (document as unknown as { elementsFromPoint: unknown }).elementsFromPoint = () => els;
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
  stubPoint([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
});

describe('Lịch · bảng Trùng giờ, Đẩy việc sau xuống', () => {
  it('việc có giờ kéo đè lên việc khác: Đẩy việc sau xuống dời việc kia xuống sau, một bước hoàn tác', async () => {
    load([mk('a', { title: 'Việc A', start: 480, duration: 60 }), mk('b', { title: 'Việc B', start: 600, duration: 30 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    stubPoint([colOf()]);
    pointer('pointerdown', evOf('a'), 50, 0);
    pointer('pointermove', window, 50, yOf(600) + 2);
    pointer('pointerup', window, 50, yOf(600) + 2);
    const dlg = screen.getByRole('dialog', { name: 'Trùng giờ' });
    await user.click(within(dlg).getByRole('button', { name: /Đẩy việc sau xuống/ }));
    expect(tk('a').start).toBe(600);
    expect(tk('b').start).toBe(660);
    // một lần hoàn tác trả cả hai về chỗ cũ
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(tk('a').start).toBe(480);
    expect(tk('b').start).toBe(600);
  });

  it('việc kéo từ khay vào giờ đã có việc: Đẩy việc sau xuống xếp việc vào đó rồi dời việc kia', async () => {
    load([mk('b', { title: 'Việc B', start: 600, duration: 30 }), mk('t', { title: 'Từ khay', status: 'inbox', date: undefined, start: undefined, duration: 45 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    await user.click(screen.getByRole('button', { name: /^Chưa xếp giờ/ }));
    const item = document.querySelector<HTMLElement>('.ti[data-tray="t"]')!;
    stubPoint([colOf()]);
    pointer('pointerdown', item, 900, 10);
    pointer('pointermove', window, 50, yOf(615) + 1);
    pointer('pointerup', window, 50, yOf(615) + 1);
    const dlg = screen.getByRole('dialog', { name: 'Trùng giờ' });
    await user.click(within(dlg).getByRole('button', { name: /Đẩy việc sau xuống/ }));
    expect(tk('t').status).toBe('scheduled');
    expect(tk('t').date).toBe(TOMORROW());
    expect(tk('t').start).toBe(600);
    expect(tk('b').start).toBe(645);
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(tk('t').status).toBe('inbox');
    expect(tk('b').start).toBe(600);
  });
});

describe('Lịch · việc lặp và thói quen không đưa ra ngoài lưới', () => {
  it('kéo việc lặp ra ngoài lưới: bóng ghi lý do, thả thì có một dòng lý do và việc giữ nguyên', () => {
    load([repeatTask()], [series()]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    stubPoint([]);
    pointer('pointerdown', evOf('r1'), 50, 0);
    pointer('pointermove', window, 900, 400);
    expect(document.body).toHaveTextContent('Việc lặp luôn có giờ, kéo vào lưới để dời');
    pointer('pointerup', window, 900, 400);
    expect(useStore.getState().toast?.message).toMatch(/Việc lặp luôn có giờ/);
    expect(tk('r1').start).toBe(600);
    expect(tk('r1').date).toBe(TOMORROW());
  });

  it('khối thói quen thả ra ngoài lưới: ghi lý do, không đổi', () => {
    load([mk('h1', { title: 'Thiền', habitId: 'hb', duration: 15 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    stubPoint([]);
    pointer('pointerdown', evOf('h1'), 50, 0);
    pointer('pointermove', window, 900, 400);
    expect(document.body).toHaveTextContent('Thói quen luôn có giờ');
    pointer('pointerup', window, 900, 400);
    expect(useStore.getState().toast?.message).toMatch(/Thói quen luôn có giờ/);
    expect(tk('h1').start).toBe(600);
  });
});

describe('Lịch · việc lặp hỏi phạm vi', () => {
  it('đổi nhãn nhanh trong chi tiết: hỏi Chỉ buổi này / Từ buổi này trở đi; Hủy giữ nguyên', async () => {
    load([repeatTask()], [series()]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    await user.click(evOf('r1'));
    await user.click(screen.getByText('Thêm tùy chọn'));
    await user.click(screen.getByRole('button', { name: /Thể thao/ }));
    let dlg = screen.getByRole('dialog', { name: 'Việc lặp lại' });
    expect(tk('r1').labelId).toBe('hoc');
    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    expect(tk('r1').labelId).toBe('hoc');
    // mở lại, chọn chỉ buổi này
    await user.click(evOf('r1'));
    await user.click(screen.getByText('Thêm tùy chọn'));
    await user.click(screen.getByRole('button', { name: /Thể thao/ }));
    dlg = screen.getByRole('dialog', { name: 'Việc lặp lại' });
    await user.click(within(dlg).getByRole('button', { name: /Chỉ buổi này/ }));
    expect(tk('r1').labelId).toBe('sk');
    expect(useStore.getState().data.taskSeries![0].labelId).toBe('hoc');
  });

  it('đổi nhãn từ buổi này trở đi đổi nhãn của chuỗi', async () => {
    load([repeatTask()], [series()]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    await user.click(evOf('r1'));
    await user.click(screen.getByText('Thêm tùy chọn'));
    await user.click(screen.getByRole('button', { name: /Thể thao/ }));
    await user.click(within(screen.getByRole('dialog', { name: 'Việc lặp lại' })).getByRole('button', { name: /Từ buổi này trở đi/ }));
    const d = useStore.getState().data;
    expect(d.taskSeries!.some((s) => s.labelId === 'sk')).toBe(true);
    expect(d.taskSeries!.find((s) => s.id === 's1')!.labelId).toBe('hoc');
  });

  it('việc thường đổi nhãn ngay, không hỏi', async () => {
    load([mk('a', { title: 'Việc A' })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    await user.click(evOf('a'));
    await user.click(screen.getByText('Thêm tùy chọn'));
    await user.click(screen.getByRole('button', { name: /Thể thao/ }));
    expect(tk('a').labelId).toBe('sk');
    expect(screen.queryByRole('dialog', { name: 'Việc lặp lại' })).toBeNull();
  });

  it('xóa việc lặp (phím Delete): hỏi phạm vi; Hủy giữ nguyên, Chỉ buổi này xóa đúng buổi', async () => {
    load([repeatTask()], [series()]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    evOf('r1').focus();
    await user.keyboard('{Delete}');
    let dlg = screen.getByRole('dialog', { name: 'Việc lặp lại' });
    expect(dlg).toHaveTextContent('Xóa');
    await user.click(within(dlg).getByRole('button', { name: 'Hủy' }));
    expect(tk('r1')).toBeDefined();
    evOf('r1').focus();
    await user.keyboard('{Delete}');
    dlg = screen.getByRole('dialog', { name: 'Việc lặp lại' });
    await user.click(within(dlg).getByRole('button', { name: /Chỉ buổi này/ }));
    expect(useStore.getState().data.tasks.find((t) => t.id === 'r1')).toBeUndefined();
  });
});

describe('Lịch · dời không cần kéo', () => {
  it('←→ dời một ngày, Shift+↑↓ đổi thời lượng', async () => {
    load([mk('a', { title: 'Soạn slide', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=w&date=${TOMORROW()}`);
    evOf('a').focus();
    await user.keyboard('{ArrowRight}');
    expect(tk('a').date).toBe(addDays(TOMORROW(), 1));
    expect(tk('a').start).toBe(600);
    evOf('a').focus();
    await user.keyboard('{ArrowLeft}');
    expect(tk('a').date).toBe(TOMORROW());
    evOf('a').focus();
    await user.keyboard('{ArrowLeft}');
    expect(tk('a').date).toBe(today());
    evOf('a').focus();
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(tk('a').duration).toBe(75);
    expect(tk('a').start).toBe(600);
    evOf('a').focus();
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    evOf('a').focus();
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(tk('a').duration).toBe(45);
  });

  it('bảng Dời…: Muộn 15 phút và Dời sang mai (giữ giờ)', async () => {
    load([mk('a', { title: 'Soạn slide', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    await user.click(evOf('a'));
    await user.click(screen.getByRole('button', { name: /^Dời…/ }));
    await user.click(screen.getByRole('button', { name: /Muộn 15 phút/ }));
    expect(tk('a').start).toBe(615);
    expect(tk('a').date).toBe(TOMORROW());
    await user.click(evOf('a'));
    await user.click(screen.getByRole('button', { name: /^Dời…/ }));
    await user.click(screen.getByRole('button', { name: /^Dời sang mai/ }));
    expect(tk('a').date).toBe(addDays(TOMORROW(), 1));
    expect(tk('a').start).toBe(615);
  });
});

describe('Lịch · kéo khoảng để tạo việc', () => {
  it('kéo đè lên việc khác: bóng ghi Đè lên “…” và đổi san hô trước khi thả', () => {
    load([mk('b', { title: 'Việc B', start: 600, duration: 60 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    pointer('pointerdown', colOf(), 50, yOf(615));
    pointer('pointermove', window, 50, yOf(660));
    expect(document.body).toHaveTextContent('Đè lên “Việc B”');
    expect(document.querySelector('.ghost.clash')).not.toBeNull();
  });

  it('kéo vào chỗ trống: bóng ghi Giờ này trống, không san hô', () => {
    load([mk('b', { title: 'Việc B', start: 600, duration: 60 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    pointer('pointerdown', colOf(), 50, yOf(795));
    pointer('pointermove', window, 50, yOf(840));
    expect(document.body).toHaveTextContent('Giờ này trống');
    expect(document.querySelector('.ghost.clash')).toBeNull();
  });
});

describe('Lịch · khối trên lưới', () => {
  it('khối quá thấp (tiny) không có tay nắm đổi thời lượng, khối thường có; giờ luôn nằm dưới tên', () => {
    load([mk('lo', { title: 'Gọi nhanh', start: 600, duration: 15 }), mk('hi', { title: 'Soạn slide', start: 700, duration: 60 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    expect(evOf('lo').classList.contains('tiny')).toBe(true);
    expect(evOf('lo').querySelector('.rz')).toBeNull();
    expect(evOf('hi').querySelector('.rz')).not.toBeNull();
    expect(evOf('hi').querySelector('small')).toHaveTextContent('11:40–12:40');
  });
});


describe('Lịch · bảng Thêm việc (đã gộp bảng Có …)', () => {
  // ghim giờ: thứ ba 15/12/2026 14:00, để test không phụ thuộc giờ chạy
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 14, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const added = () => useStore.getState().data.tasks.filter((t) => t.title !== 'Việc B' && t.id !== 'b');
  const tapAt = (minute: number, d = TOMORROW()) => fireEvent.click(colOf(d), { clientY: yOf(minute) + 1 });

  it('chạm chỗ đã có việc mở Thêm việc ở giờ đó; gõ câu rồi Enter tạo việc đúng giờ, thời lượng, nhãn; một lần hoàn tác xóa', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    const box = within(dlg).getByRole('textbox', { name: 'Tên việc' });
    expect(box).toHaveFocus();
    expect(within(dlg).getByRole('button', { name: 'Thêm lúc 09:15' })).toBeDisabled();
    await user.type(box, 'Ôn từ vựng 45 phút #hoc');
    // xem trước: nhãn, thời lượng; khung 09:15 đè lên “Việc B”
    expect(within(dlg).getByText('45 phút')).toBeInTheDocument();
    expect(dlg).toHaveTextContent('Đè lên “Việc B”');
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).toBeNull();
    const t = added()[0];
    expect(t).toMatchObject({ title: 'Ôn từ vựng', labelId: 'hoc', duration: 45, start: 555, date: TOMORROW(), status: 'scheduled' });
    expect(screen.getByRole('status')).toHaveTextContent('Đã thêm “Ôn từ vựng” T4 16/12 lúc 09:15');
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(added()).toHaveLength(0);
    expect(useStore.getState().data.tasks).toHaveLength(1);
  });

  it('câu có giờ riêng thì dùng giờ đó và nút đổi chữ theo', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Gọi cho mẹ lúc 20h');
    expect(within(dlg).getByRole('button', { name: 'Thêm lúc 20:00' })).toBeEnabled();
    await user.click(within(dlg).getByRole('button', { name: 'Thêm lúc 20:00' }));
    expect(added()[0]).toMatchObject({ title: 'Gọi cho mẹ', start: 1200, duration: 30, date: TOMORROW() });
  });

  it('câu có ngày riêng thì dùng ngày đó và nút ghi "Thêm vào T… d/m giờ"', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Nộp báo cáo 17/12 lúc 20h');
    await user.click(within(dlg).getByRole('button', { name: 'Thêm vào T5 17/12 20:00' }));
    expect(added()[0]).toMatchObject({ title: 'Nộp báo cáo', start: 1200, date: '2026-12-17' });
  });

  it('câu có lặp tạo chuỗi lặp bằng đường thêm nhanh sẵn có', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    await user.type(screen.getByRole('textbox', { name: 'Tên việc' }), 'Chạy bộ mỗi thứ hai lúc 6h30{Enter}');
    expect(useStore.getState().data.taskSeries).toMatchObject([{ title: 'Chạy bộ', cadence: 'weekly', start: 390 }]);
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(useStore.getState().data.taskSeries ?? []).toHaveLength(0);
  });

  it('"Thêm chi tiết…" mở biểu mẫu đầy đủ với tên, ngày, giờ, thời lượng đã điền sẵn', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    await user.type(screen.getByRole('textbox', { name: 'Tên việc' }), 'Ôn từ vựng 45 phút #hoc');
    await user.click(screen.getByRole('button', { name: /^Chi tiết/ }));
    const dlg = screen.getByRole('dialog', { name: 'Việc mới' });
    expect(within(dlg).getByRole('textbox', { name: 'Tên việc' })).toHaveValue('Ôn từ vựng');
    expect(within(dlg).getByLabelText('Giờ bắt đầu')).toHaveValue('09:15');
    expect(within(dlg).getByLabelText('Thời lượng (phút)')).toHaveValue(45);
    expect(within(dlg).getByLabelText('Giờ kết thúc')).toHaveValue('10:00');
    expect(added()).toHaveLength(0);
  });

  it('phím N mở Thêm việc ở giờ trống kế tiếp hôm nay đủ 30 phút', async () => {
    // 14:00 → ô trống tính từ 14:15; việc 14:15–15:15 chiếm chỗ nên giờ trống kế tiếp là 15:15
    load([mk('b', { title: 'Việc B', date: today(), start: 855, duration: 60 })]);
    const user = userEvent.setup();
    renderLich('/lich?v=d');
    await user.keyboard('n');
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    expect(within(dlg).getByRole('button', { name: 'Thêm lúc 15:15' })).toBeInTheDocument();
    expect(within(dlg).getByRole('textbox', { name: 'Tên việc' })).toHaveFocus();
  });

  it('?them=1 mở Thêm việc và dọn tham số', () => {
    load([]);
    renderLich('/lich?v=d&them=1');
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
  });

  it('chạm khoảng trống: cùng bảng Thêm việc, không còn bảng "Có … giờ"; ô gõ tự focus và thêm được ngay', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(1200);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    expect(screen.queryByRole('dialog', { name: /^Có / })).toBeNull();
    expect(dlg).toHaveTextContent('Thứ Tư 16/12 · 20:00');
    expect(dlg).not.toHaveTextContent('Hoặc xếp việc đang chờ');
    expect(within(dlg).getByRole('textbox', { name: 'Tên việc' })).toHaveFocus();
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Đọc sách 30 phút{Enter}');
    expect(added()[0]).toMatchObject({ title: 'Đọc sách', start: 1200, duration: 30, date: TOMORROW() });
  });

  it('chạm khoảng trống có việc chờ vừa khung: tối đa 2 việc, "Xếp" đặt đúng giờ; gõ chữ thì danh sách ẩn', async () => {
    const wait = (id: string, title: string, duration: number) => mk(id, { title, status: 'inbox', date: undefined, start: undefined, duration });
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 }), wait('t1', 'Đọc chương 4', 30), wait('t2', 'Gửi email', 15), wait('t3', 'Soạn slide', 20), wait('t4', 'Quá dài', 300)]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(420);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    expect(dlg).toHaveTextContent('Thứ Tư 16/12 · 07:00');
    expect(within(dlg).getByRole('button', { name: 'Thêm lúc 07:00' })).toBeDisabled();
    expect(dlg).toHaveTextContent('Hoặc xếp việc đang chờ');
    expect(within(dlg).getAllByRole('button', { name: /^Xếp / })).toHaveLength(2);
    expect(dlg).not.toHaveTextContent('Quá dài');
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'a');
    expect(dlg).not.toHaveTextContent('Hoặc xếp việc đang chờ');
    await user.clear(within(dlg).getByRole('textbox', { name: 'Tên việc' }));
    await user.click(within(dlg).getAllByRole('button', { name: /^Xếp / })[0]);
    expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).toBeNull();
    const placed = useStore.getState().data.tasks.filter((t) => t.status === 'scheduled' && t.id !== 'b');
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ start: 420, date: TOMORROW() });
  });

  it('khoảng trống không có việc chờ vừa thì không hiện mục "xếp việc đang chờ"', () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 }), mk('t', { title: 'Quá dài', status: 'inbox', date: undefined, start: undefined, duration: 300 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(420);
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).not.toHaveTextContent('Hoặc xếp việc đang chờ');
  });

  it('hàng chip: chạm thời lượng xoay 15/30/45/60 và việc thêm đúng thời lượng chip', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    const chip = () => within(dlg).getByRole('button', { name: /^Thời lượng/ });
    expect(chip()).toHaveTextContent('30 phút');
    await user.click(chip());
    expect(chip()).toHaveTextContent('45 phút');
    await user.click(chip());
    await user.click(chip());
    expect(chip()).toHaveTextContent('15 phút');
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Gọi nhanh{Enter}');
    expect(added()[0]).toMatchObject({ title: 'Gọi nhanh', duration: 15 });
  });

  it('chip phản ánh câu gõ; chạm chip sau khi gõ thì chip thắng, gõ lại giá trị khác thì câu thắng', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    const box = within(dlg).getByRole('textbox', { name: 'Tên việc' });
    await user.type(box, 'Ôn từ vựng 45 phút #hoc');
    expect(within(dlg).getByRole('button', { name: /^Thời lượng/ })).toHaveTextContent('45 phút');
    expect(within(dlg).getByRole('button', { name: /^Nhãn/ })).toHaveTextContent('Học tập');
    // chạm chip sau khi gõ: chip thắng (45 → 60), nhãn đổi sang Công việc
    await user.click(within(dlg).getByRole('button', { name: /^Thời lượng/ }));
    expect(within(dlg).getByRole('button', { name: /^Thời lượng/ })).toHaveTextContent('1 giờ');
    await user.click(within(dlg).getByRole('button', { name: /^Nhãn/ }));
    await user.click(within(dlg).getByRole('radio', { name: 'Công việc' }));
    expect(within(dlg).getByRole('button', { name: /^Nhãn/ })).toHaveTextContent('Công việc');
    // gõ thêm chữ không ghi đè chip; gõ lại thời lượng khác thì câu thắng
    await user.type(box, ' nữa');
    expect(within(dlg).getByRole('button', { name: /^Thời lượng/ })).toHaveTextContent('1 giờ');
    await user.clear(box);
    await user.type(box, 'Ôn từ vựng 20 phút #hoc');
    expect(within(dlg).getByRole('button', { name: /^Thời lượng/ })).toHaveTextContent('20 phút');
    await user.click(within(dlg).getByRole('button', { name: /^Thời lượng/ }));
    await user.click(within(dlg).getByRole('button', { name: /^Nhãn/ }));
    await user.click(within(dlg).getByRole('radio', { name: 'Thể thao' }));
    await user.keyboard('{Enter}');
    expect(added()[0]).toMatchObject({ title: 'Ôn từ vựng', duration: 30, labelId: 'sk' });
  });

  it('"+" trong hàng chấm màu mở bảng Nhãn mới; tạo xong nhãn mới được chọn ở bảng Thêm việc', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Đọc chương 2');
    await user.click(within(dlg).getByRole('button', { name: /^Nhãn/ }));
    await user.click(within(dlg).getByRole('button', { name: 'Nhãn mới' }));
    const nm = screen.getByRole('dialog', { name: 'Nhãn mới' });
    await user.type(within(nm).getByLabelText('Tên nhãn'), 'Đọc sách');
    await user.click(within(nm).getByRole('button', { name: 'Tạo nhãn' }));
    expect(screen.queryByRole('dialog', { name: 'Nhãn mới' })).toBeNull();
    const lb = useStore.getState().data.labels.find((l) => l.name === 'Đọc sách');
    expect(lb).toBeDefined();
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog', { name: 'Thêm việc' })).getByRole('button', { name: /^Nhãn/ })).toHaveTextContent('Đọc sách');
    await user.keyboard('{Enter}');
    expect(added()[0]).toMatchObject({ title: 'Đọc chương 2', labelId: lb!.id });
  });

  it('Esc đóng bảng Thêm việc; Hủy cũng đóng và không thêm gì', async () => {
    load([mk('b', { title: 'Việc B', start: 540, duration: 60 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    tapAt(555);
    await user.type(screen.getByRole('textbox', { name: 'Tên việc' }), 'Thử');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).toBeNull();
    tapAt(555);
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByRole('dialog', { name: 'Thêm việc' })).toBeNull();
    expect(added()).toHaveLength(0);
  });

  it('kéo một khoảng trên lưới mở Thêm việc với giờ và thời lượng đã kéo; câu không ghi thời lượng thì lấy thời lượng kéo', async () => {
    load([]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    pointer('pointerdown', colOf(), 50, yOf(600));
    pointer('pointermove', window, 50, yOf(690));
    pointer('pointerup', window, 50, yOf(690));
    const dlg = screen.getByRole('dialog', { name: 'Thêm việc' });
    expect(within(dlg).getByRole('button', { name: 'Thêm lúc 10:00' })).toBeInTheDocument();
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên việc' }), 'Làm bài tập{Enter}');
    expect(added()[0]).toMatchObject({ title: 'Làm bài tập', start: 600, duration: 90 });
  });
});
