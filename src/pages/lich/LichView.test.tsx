import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { addDays, today } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { LichPage } from '../LichPage';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
const TOMORROW = () => addDays(today(), 1);
const mk = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 60, status: 'scheduled', date: TOMORROW(), start: 600, createdAt: today(), ...o });
const load = (tasks: Task[]) => useStore.setState({ data: { ...emptyData(), tasks }, history: [], toast: null });
const tk = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;
let MOBILE = false;
const renderLich = (url = '/lich?v=d') => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: (q: string) => ({ matches: MOBILE, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <LichPage />
    </MemoryRouter>,
  );
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
});
afterEach(() => vi.unstubAllGlobals());

describe('Lịch (dùng chung)', () => {
  it('mũi tên dời khối 15 phút và thanh Hoàn tác hoàn lại', async () => {
    load([mk('a', { title: 'Soạn slide' })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    const ev = screen.getByRole('button', { name: /Soạn slide/ });
    ev.focus();
    await user.keyboard('{ArrowDown}');
    expect(tk('a').start).toBe(615);
    expect(await screen.findByText(/Đã dời “Soạn slide”/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(tk('a').start).toBe(600);
    expect(await screen.findByText('Đã hoàn tác')).toBeInTheDocument();
  });

  it('việc gấp có cờ và chữ Gấp trên khối; làm xong thì thôi', () => {
    load([mk('a', { title: 'Nộp hồ sơ', urgent: true }), mk('b', { title: 'Đi chợ', start: 720 }), mk('c', { title: 'Gọi khách', start: 840, urgent: true, status: 'done' })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    const a = screen.getByRole('button', { name: /Nộp hồ sơ.*, gấp/ });
    expect(within(a).getByText('Gấp')).toBeInTheDocument();
    expect(a.querySelector('.coGap')).toBeTruthy();
    for (const ten of [/Đi chợ/, /Gọi khách/]) {
      const o = screen.getByRole('button', { name: ten });
      expect(o.querySelector('.coGap')).toBeNull();
      expect(within(o).queryByText('Gấp')).toBeNull();
    }
  });

  it('dời sang giờ đã có việc: thanh Hoàn tác báo trùng giờ và có nút Đẩy việc sau', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 }), mk('b', { title: 'Việc B', start: 660, duration: 30 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    screen.getByRole('button', { name: /Việc A/ }).focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(await screen.findByText(/Đang trùng với “Việc B”/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đẩy việc sau' }));
    expect(tk('b').start).toBeGreaterThanOrEqual(tk('a').start! + 60);
  });

  it('việc bị lỡ: mở hộp xem giờ mới, đồng ý mới dời hết, một bước hoàn tác', async () => {
    const y = addDays(today(), -1);
    load([mk('l1', { date: y, start: 600 }), mk('l2', { date: y, start: 700 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d`);
    await user.click(screen.getByRole('button', { name: /2 việc bị lỡ/ }));
    expect(tk('l1').date).toBe(y); // mới xem, chưa dời
    await user.click(within(screen.getByRole('dialog', { name: 'Dời 2 việc lỡ' })).getByRole('button', { name: 'Dời 2 việc' }));
    expect(tk('l1').date! >= today()).toBe(true);
    expect(tk('l2').date! >= today()).toBe(true);
    expect(`${tk('l1').date}${tk('l1').start}`).not.toBe(`${tk('l2').date}${tk('l2').start}`);
    await user.click(screen.getByRole('button', { name: /Hoàn tác/ }));
    expect(tk('l1').date).toBe(y);
    expect(tk('l2').date).toBe(y);
  });

  it('việc bị lỡ: đổi giờ một việc, để lại một việc; chỉ một việc thì chọn ngày giờ ngay trong hộp', async () => {
    const y = addDays(today(), -1);
    load([mk('l1', { title: 'Việc một', date: y, start: 600 }), mk('l2', { title: 'Việc hai', date: y, start: 700 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d`);
    await user.click(screen.getByRole('button', { name: /2 việc bị lỡ/ }));
    await user.click(screen.getByRole('button', { name: /^Đổi giờ Việc một/ }));
    await user.click(screen.getByRole('button', { name: 'Ngày mai' }));
    const o = screen.getByRole('textbox', { name: 'Giờ bắt đầu' });
    fireEvent.change(o, { target: { value: '19:30' } });
    expect(screen.getByRole('button', { name: 'Đổi giờ Việc một, đang là mai 19:30' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Giờ bắt đầu' }), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Chọn giờ trước' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Giờ bắt đầu' }), { target: { value: '19:30' } });
    await user.click(screen.getByRole('button', { name: /^Đổi giờ Việc hai/ }));
    await user.click(screen.getByRole('button', { name: 'Không dời việc này' }));
    await user.click(screen.getByRole('button', { name: 'Dời 1 việc' }));
    expect([tk('l1').date, tk('l1').start]).toEqual([TOMORROW(), 1170]);
    expect([tk('l2').date, tk('l2').start]).toEqual([y, 700]);
    // còn một việc lỡ: hộp mở luôn phần chọn ngày giờ, nút nói rõ sẽ dời tới đâu
    await user.click(screen.getByRole('button', { name: /1 việc bị lỡ/ }));
    const hop = within(screen.getByRole('dialog', { name: 'Dời việc lỡ' }));
    await user.click(hop.getByRole('button', { name: 'Ngày mai' }));
    fireEvent.change(hop.getByRole('textbox', { name: 'Giờ bắt đầu' }), { target: { value: '08:00' } });
    await user.click(hop.getByRole('button', { name: 'Dời sang mai 08:00' }));
    expect([tk('l2').date, tk('l2').start]).toEqual([TOMORROW(), 480]);
  });

  it('chạm chỗ trống mở bảng với việc chưa xếp vừa khít (2 chạm: chạm chỗ trống, chọn việc); không còn ô khung trống trên lưới', async () => {
    load([mk('a', { start: 480, duration: 60 }), mk('t', { title: 'Đọc chương 4', status: 'inbox', date: undefined, start: undefined, duration: 30 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    // chạm vào chỗ trống của cột lúc 9:00 (jsdom: top = 0, ppm 1.4, mốc 0:00 → y = 756)
    const col = document.querySelector<HTMLElement>(`.col[data-day="${TOMORROW()}"]`)!;
    fireEvent.click(col, { clientY: 757 });
    expect(document.querySelector('.free')).toBeNull();
    const dlg = screen.getByRole('dialog');
    await user.click(within(dlg).getByRole('button', { name: /Đọc chương 4/ }));
    expect(tk('t').status).toBe('scheduled');
    expect(tk('t').date).toBe(TOMORROW());
    expect(tk('t').start).toBe(540);
  });

  it('ngày quá 8 giờ hiện nhãn Quá sức; bấm mở bảng Nhẹ bớt và dời sang ngày nhẹ hơn', async () => {
    load([mk('a', { start: 480, duration: 180 }), mk('b', { start: 700, duration: 180 }), mk('c', { start: 900, duration: 150 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=w&date=${TOMORROW()}`);
    await user.click(screen.getByRole('button', { name: /quá sức chứa/ }));
    const dlg = screen.getByRole('dialog');
    await user.click(within(dlg).getByRole('button', { name: /^Dời sang/ }));
    expect(useStore.getState().data.tasks.some((t) => t.date !== TOMORROW())).toBe(true);
  });

  it('lưới luôn hiện đủ 0 đến 24 giờ, không có nút gập', () => {
    load([mk('n', { title: 'Đọc khuya', start: 1400, duration: 30 }), mk('s', { title: 'Dậy sớm', start: 120, duration: 30 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    expect(screen.getByText('0:00')).toBeInTheDocument();
    expect(screen.getByText('23:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đọc khuya/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dậy sớm/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /23:00–24:00|0:00–6:00/ })).not.toBeInTheDocument();
  });

  it('việc lặp: kéo hoặc phím hỏi phạm vi trước khi dời; Hủy giữ nguyên', async () => {
    const td = TOMORROW();
    useStore.setState({
      data: {
        ...emptyData(),
        taskSeries: [{ id: 's1', title: 'Chạy bộ', labelId: 'sk', duration: 30, cadence: 'daily', startDate: today(), start: 600, active: true, skipped: [] } as never],
        tasks: [mk('r1', { title: 'Chạy bộ', date: td, start: 600, duration: 30, repeatSeriesId: 's1', repeatOn: td })],
      },
      history: [],
      toast: null,
    });
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${td}`);
    screen.getByRole('button', { name: /Chạy bộ/ }).focus();
    await user.keyboard('{ArrowDown}');
    expect(tk('r1').start).toBe(600);
    const dlg = screen.getByRole('dialog', { name: 'Việc lặp lại' });
    await user.click(within(dlg).getByRole('button', { name: /Chỉ buổi này/ }));
    expect(tk('r1').start).toBe(615);
  });

  it('nút Chọn giờ trên khay mở hộp chọn lúc, điền sẵn giờ trống', async () => {
    load([mk('t', { title: 'Soạn email', status: 'inbox', date: undefined, start: undefined, duration: 30 })]);
    const user = userEvent.setup();
    renderLich('/lich?v=d');
    await user.click(screen.getByRole('button', { name: 'Xếp giờ “Soạn email”' }));
    const dlg = screen.getByRole('dialog', { name: 'Làm lúc nào?' });
    expect(within(dlg).getByText('Soạn email')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(dlg).getByRole('button', { name: /^Xếp vào \d\d:\d\d/ }));
    });
    expect(tk('t').status).toBe('scheduled');
  });

  it('Ngày (máy tính): sức chứa nằm ở dòng phụ dưới tiêu đề, không còn dải trên lưới khi chưa quá sức', async () => {
    load([mk('a', { start: 480, duration: 135 })]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    expect(screen.queryByTestId('day-summary')).toBeNull();
    expect(document.querySelector('.nowText .load')?.textContent).toMatch(/^Đã xếp 2.*15.* \/ 8/);
    expect(screen.queryByRole('button', { name: /Nhẹ bớt/ })).toBeNull();
  });

  it('Ngày: quá sức thì bỏ phần còn trống và có nút Quá sức · Nhẹ bớt mở bảng Nhẹ bớt', async () => {
    load([mk('a', { start: 480, duration: 180 }), mk('b', { start: 700, duration: 180 }), mk('c', { start: 900, duration: 195 })]);
    const user = userEvent.setup();
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    const sum = screen.getByTestId('day-summary');
    expect(sum).toHaveTextContent('Đã xếp 9 giờ 15 phút trên 8 giờ');
    expect(sum).not.toHaveTextContent('còn trống');
    await user.click(within(sum).getByRole('button', { name: 'Quá sức 1h15 · Nhẹ bớt' }));
    expect(screen.getByRole('dialog', { name: /Nhẹ bớt/ })).toBeInTheDocument();
  });

  it('Ngày trống: Chưa xếp việc nào', () => {
    load([]);
    renderLich(`/lich?v=d&date=${TOMORROW()}`);
    expect(document.querySelector('.nowText .load')).toHaveTextContent('Chưa xếp việc nào');
  });

  it('7 ngày bắt đầu từ hôm qua của ngày chọn (như mockup)', () => {
    load([]);
    renderLich(`/lich?v=w&date=${TOMORROW()}`);
    expect(screen.getByRole('button', { name: new RegExp(`Xem ngày .* ${Number(today().slice(8))}/`) })).toBeInTheDocument();
  });

  it('chạm chỗ trống đã bị việc khác chiếm hoặc nằm trong ngày đã qua thì mở bảng Thêm việc', async () => {
    const y = addDays(today(), -1);
    load([mk('p', { date: y, start: 480, duration: 60 })]);
    renderLich(`/lich?v=d&date=${y}`);
    fireEvent.click(document.querySelector<HTMLElement>(`.col[data-day="${y}"]`)!, { clientY: 757 });
    expect(screen.queryByText(/^Có /)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
  });
});

const mm = (on: boolean) => {
  MOBILE = on;
};

describe('Lịch Tháng trên máy tính: giữ như cũ', () => {
  it('bấm một ngày mở thẳng ngày đó, không có bảng tóm tắt', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
    load([mk('a', { title: 'Việc a', date: '2026-12-16', start: 540, duration: 30 })]);
    renderLich('/lich?v=m&date=2026-12-16');
    expect(screen.queryByText('Mở ngày ›')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Mở ngày 16 tháng 12,/ }));
    expect(screen.queryByTestId('month')).toBeNull();
    vi.useRealTimers();
  });
});

describe('Lịch Tháng (điện thoại): chọn ngày và bảng việc dưới lưới', () => {
  const D = '2026-12-16';
  beforeEach(() => {
    mm(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
    mm(false);
  });
  const cell = (day: number) => screen.getByRole('button', { name: new RegExp(`^Ngày ${day} tháng 12,`) });
  const five = (id: string, start: number, date = D) => mk(id, { title: 'Việc ' + id, date, start, duration: 30 });

  it('mặc định chọn hôm nay: bảng nêu thứ, ngày, số việc; tối đa 4 dòng rồi "+ N việc nữa"', () => {
    load([five('a', 540), five('b', 600), five('c', 660), five('d', 720), five('e', 780), five('f', 840)]);
    renderLich(`/lich?v=m&date=${D}`);
    expect(cell(16)).toHaveAttribute('aria-pressed', 'true');
    const sum = within(screen.getByRole('region', { name: /Việc ngày 16 tháng 12/ }));
    expect(sum.getByRole('heading')).toHaveTextContent('Thứ Tư 16/12 · 6 việc');
    expect(sum.getAllByText(/^Việc [a-f]$/)).toHaveLength(4);
    expect(sum.getByText('+ 2 việc nữa')).toBeInTheDocument();
    expect(sum.getByText('09:00')).toBeInTheDocument();
    expect(screen.queryByText(/Cây lớn dần/)).toBeNull();
  });

  it('bấm một ngày chỉ chọn (không rời Tháng); Mở ngày › mới mở Ngày', async () => {
    load([five('a', 540, '2026-12-18')]);
    const user = userEvent.setup();
    renderLich(`/lich?v=m&date=${D}`);
    await user.click(cell(18));
    expect(cell(18)).toHaveAttribute('aria-pressed', 'true');
    expect(cell(16)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('month')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Thứ Sáu 18\/12 · 1 việc/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mở ngày ›' }));
    expect(screen.queryByTestId('month')).toBeNull();
    expect(screen.getByTestId('grid')).toBeInTheDocument();
  });

  it('bấm đúp một ngày mở thẳng ngày', async () => {
    load([]);
    const user = userEvent.setup();
    renderLich(`/lich?v=m&date=${D}`);
    await user.dblClick(cell(20));
    expect(screen.queryByTestId('month')).toBeNull();
  });

  it('phím Enter trên ô ngày mở ngày đó', async () => {
    load([]);
    const user = userEvent.setup();
    renderLich(`/lich?v=m&date=${D}`);
    act(() => cell(21).focus());
    expect(cell(21)).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Enter}');
    expect(screen.queryByTestId('month')).toBeNull();
    expect(screen.getByTestId('grid')).toBeInTheDocument();
  });

  it('ngày trống: một dòng "Chưa có việc · Thêm việc", Thêm việc mở bảng thêm cho ngày đó', async () => {
    load([]);
    const user = userEvent.setup();
    renderLich(`/lich?v=m&date=${D}`);
    await user.click(cell(22));
    expect(screen.getByText(/Chưa có việc/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm việc' }));
    expect(screen.getByRole('dialog', { name: 'Thêm việc' })).toBeInTheDocument();
  });
});
