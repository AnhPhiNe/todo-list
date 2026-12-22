import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { HopViecPage } from './HopViecPage';
import { DeSauRedirect } from '../../lib/DeSauRedirect';
import { MOBILE_Q } from '../../lib/useMedia';
import { addDays, today } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';

const origMatchMedia = window.matchMedia;
const mq = (mobile: boolean) =>
  (window.matchMedia = vi.fn((q: string) => ({ matches: mobile && q === MOBILE_Q, media: q, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia);

const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({ id, title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: today(), ...extra });
const load = (tasks: Task[]) => useStore.setState({ data: { ...emptyData(), tasks }, history: [] } as never);
const Loc = () => <p data-testid="loc">{useLocation().pathname + useLocation().search}</p>;
const renderPage = (route = '/hop-viec') =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/de-sau" element={<DeSauRedirect />} />
        <Route path="/hop-viec" element={<><HopViecPage /><Loc /></>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  load([]);
});
afterEach(() => {
  window.matchMedia = origMatchMedia;
});

describe('/de-sau chuyển hướng', () => {
  it('vào Để sau, ?tab=done vào Đã xong, giữ ?id=', () => {
    renderPage('/de-sau?id=abc');
    expect(screen.getByTestId('loc').textContent).toBe('/hop-viec?id=abc&xem=de-sau');
  });
  it('?tab=done thành ?xem=da-xong', () => {
    renderPage('/de-sau?tab=done&id=abc');
    expect(screen.getByTestId('loc').textContent).toBe('/hop-viec?id=abc&xem=da-xong');
  });
});

describe('cột phải lịch nhỏ và bộ lọc (máy tính)', () => {
  beforeEach(() => {
    mq(false);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T10:00:00'));
  });
  afterEach(() => vi.useRealTimers());
  it('lịch nhỏ có việc đã xếp, tổng giờ trống từ lúc này, đổi được sang ngày mai', () => {
    load([
      task('s', 'Họp nhóm', { status: 'scheduled', date: '2026-12-15', start: 13 * 60, duration: 60 }),
      task('a', 'Việc A', { createdAt: '2026-12-15' }),
    ]);
    renderPage();
    const side = screen.getByRole('complementary', { name: 'Lịch nhỏ' });
    expect(within(side).getByRole('button', { name: /^Họp nhóm, 13:00–14:00/ })).toBeInTheDocument();
    expect(within(side).getByText(/Từ giờ đến 22:00 còn trống 10 giờ 45/)).toBeInTheDocument();
    fireEvent.click(within(side).getByRole('button', { name: 'Ngày mai' }));
    expect(within(side).queryByRole('button', { name: /^Họp nhóm/ })).toBeNull();
    // đủ 24 giờ như trang Lịch; số giờ trống tính theo khung 08:00 đến 22:00
    expect(within(side).getByText('00:00')).toBeInTheDocument();
    expect(within(side).getByText('24:00')).toBeInTheDocument();
    expect(within(side).getByText(/Từ 08:00 đến 22:00 còn trống 14 giờ/)).toBeInTheDocument();
  });
  it('kéo việc vào lịch nhỏ: thấy trước giờ sẽ đặt, thả thì vào khoảng gần nhất đủ dài và khối hiện ra; hoàn tác được', () => {
    load([
      task('s', 'Họp nhóm', { status: 'scheduled', date: '2026-12-15', start: 11 * 60, duration: 60 }),
      task('a', 'Việc A', { createdAt: '2026-12-15', duration: 60 }),
    ]);
    renderPage();
    const side = screen.getByRole('complementary', { name: 'Lịch nhỏ' });
    const cu = document.elementFromPoint;
    document.elementFromPoint = () => side.querySelector('[data-truc]');
    const o = { pointerId: 1, pointerType: 'mouse', button: 0 };
    fireEvent.pointerDown(screen.getByText('Việc A', { selector: '.hv-name' }), { ...o, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { ...o, clientX: 60, clientY: 60 }); // trỏ vào giờ đã qua; 10:15 chỉ còn 45 phút nên không nhận
    expect(within(side).getByText('12:00–13:00')).toBeInTheDocument();
    fireEvent.pointerUp(window, { ...o, clientX: 60, clientY: 60 });
    document.elementFromPoint = cu;
    expect(useStore.getState().data.tasks[1]).toMatchObject({ status: 'scheduled', date: '2026-12-15', start: 720 });
    expect(within(side).getByRole('button', { name: /^Việc A, 12:00–13:00/ })).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.tasks[1].status).toBe('inbox');
  });
  it('khối trong lịch nhỏ: kéo dời giờ, kéo mép dưới đổi độ dài, đưa ra danh sách là bỏ giờ, mũi tên dời 15 phút', () => {
    load([
      task('s', 'Họp nhóm', { status: 'scheduled', date: '2026-12-15', start: 12 * 60, duration: 60 }),
      task('k', 'Ăn tối', { status: 'scheduled', date: '2026-12-15', start: 18 * 60, duration: 60 }),
      task('a', 'Việc A', { createdAt: '2026-12-15' }),
    ]);
    renderPage();
    const side = screen.getByRole('complementary', { name: 'Lịch nhỏ' });
    const truc = side.querySelector('[data-truc]')!;
    const cu = document.elementFromPoint;
    const viec = () => useStore.getState().data.tasks[0];
    const khoi = () => within(side).getByRole('button', { name: /^Họp nhóm/ });
    const keo = (tu: Element, dich: Element, y: number) => {
      document.elementFromPoint = () => dich;
      const o = { pointerId: 1, pointerType: 'mouse', button: 0 };
      fireEvent.pointerDown(tu, { ...o, clientX: 10, clientY: 0 });
      fireEvent.pointerMove(window, { ...o, clientX: 60, clientY: y });
      fireEvent.pointerUp(window, { ...o, clientX: 60, clientY: y });
    };
    keo(khoi(), truc, 15 * 44);
    expect(viec()).toMatchObject({ start: 900, duration: 60 });
    keo(khoi().parentElement!.querySelector('.hv-mep')!, truc, 17 * 44);
    expect(viec()).toMatchObject({ start: 900, duration: 120 });
    keo(khoi().parentElement!.querySelector('.hv-mep')!, truc, 20 * 44); // không đè lên Ăn tối lúc 18:00
    expect(viec()).toMatchObject({ start: 900, duration: 180 });
    fireEvent.keyDown(khoi(), { key: 'ArrowUp' });
    expect(viec()).toMatchObject({ start: 885, duration: 180 });
    keo(khoi(), document.querySelector('.hv-main')!, 100);
    expect(viec()).toMatchObject({ status: 'inbox', start: undefined });
    document.elementFromPoint = cu;
  });
  it('Đã xong lọc được theo nhãn, bấm lại nhãn thì bỏ lọc', () => {
    load([task('d1', 'Giải đề toán', { status: 'done', labelId: 'hoc', doneAt: today() }), task('d2', 'Nộp học phí', { status: 'done', labelId: 'viec', doneAt: today() })]);
    renderPage('/hop-viec?xem=da-xong');
    fireEvent.click(screen.getByRole('button', { name: 'Lọc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Học tập' }));
    expect(screen.queryByText('Nộp học phí')).toBeNull();
    expect(screen.getByRole('button', { name: 'Lọc, đang chọn Học tập' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Học tập' }));
    expect(screen.getByText('Nộp học phí')).toBeInTheDocument();
  });
});

describe.each([['máy tính', false], ['điện thoại', true]] as const)('Hộp việc trên %s', (_n, mobile) => {
  beforeEach(() => mq(mobile));

  it.runIf(mobile)('điện thoại: một dòng "Thêm việc…" thay ô ghi nhanh, không còn nút ? và thẻ mẹo; chạm dòng mở bảng Thêm việc dùng chung', () => {
    const open = vi.fn();
    window.addEventListener('nhip:add', open);
    renderPage();
    expect(screen.queryByRole('textbox', { name: 'Ghi nhanh việc' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cách gõ nhanh' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm việc' }));
    expect(open).toHaveBeenCalledTimes(1);
    window.removeEventListener('nhip:add', open);
  });

  it.runIf(!mobile)('dán 3 dòng thì xem trước, một lần thêm hết, một lần hoàn tác', () => {
    renderPage();
    const box = screen.getByRole('textbox', { name: 'Ghi nhanh việc' });
    fireEvent.change(box, { target: { value: '- Gửi email cho thầy 15p\n• Mua sữa\n1. Đọc paper 60p' } });
    expect(screen.getByText(/Sẽ thêm 3 việc/)).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    const titles = useStore.getState().data.tasks.map((t) => t.title);
    expect(titles).toHaveLength(3);
    expect(titles.join('|')).not.toMatch(/^[-•]|1\./);
    expect(box).toHaveValue('');
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(useStore.getState().data.tasks).toHaveLength(0);
  });

  it('chọn nhiều rồi Để sau một lần, hoàn tác cả nhóm', () => {
    load([task('a', 'Việc A'), task('b', 'Việc B'), task('c', 'Việc C')]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chọn nhiều' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Việc A' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Việc B' }));
    expect(screen.getByText('2 đã chọn')).toBeInTheDocument();
    // điện thoại: Để sau nằm trong "Thêm…" (bảng đáy); máy tính: nút trên thanh
    if (screen.queryByRole('button', { name: 'Thêm…' })) {
      fireEvent.click(screen.getByRole('button', { name: 'Thêm…' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Để sau' }));
    } else fireEvent.click(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Để sau' }));
    const st = () => useStore.getState().data.tasks.map((t) => t.status).join();
    expect(st()).toBe('later,later,inbox');
    useStore.getState().undo();
    expect(st()).toBe('inbox,inbox,inbox');
  });

  it('Dọn bằng phím: 5 là Xong rồi, 4 là Để sau, mỗi phím một việc', async () => {
    load([task('a', 'Việc cũ A', { createdAt: addDays(today(), -12) }), task('b', 'Việc cũ B', { createdAt: addDays(today(), -10) })]);
    renderPage();
    if (mobile) {
      fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Từng việc' }));
    } else {
      fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
      fireEvent.click(screen.getByRole('menuitem', { name: /^Dọn/ }));
    }
    expect(screen.getByRole('heading', { level: 3, name: 'Việc cũ A' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: '5' });
    await waitFor(() => expect(useStore.getState().data.tasks[0].status).toBe('done'));
    await screen.findByRole('heading', { level: 3, name: 'Việc cũ B' });
    fireEvent.keyDown(document, { key: '4' });
    await waitFor(() => expect(useStore.getState().data.tasks[1].status).toBe('later'));
    expect(await screen.findByText('Mặt hồ gọn hơn rồi.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác cả lượt' }));
    expect(useStore.getState().data.tasks.map((t) => t.status)).toEqual(['inbox', 'inbox']);
  });

  it('Đã xong: bấm nút mở lại, toast nói việc đi đâu', () => {
    const td = today();
    load([task('d1', 'Việc xong', { status: 'done', date: td, doneAt: td })]);
    renderPage('/hop-viec?xem=da-xong');
    fireEvent.click(screen.getByRole('button', { name: /^Mở lại: Việc xong/ }));
    return waitFor(() => {
      expect(useStore.getState().data.tasks[0].status).not.toBe('done');
      expect(useStore.getState().toast?.message ?? '').toMatch(/Đã mở lại/);
    });
  });

  it('Để sau: nút Về Hộp việc đưa việc về chờ và chuyển được giữa 3 mục', () => {
    load([task('l1', 'Việc để sau', { status: 'later' })]);
    renderPage('/hop-viec?xem=de-sau');
    fireEvent.click(screen.getByRole('button', { name: /^Về Hộp việc: Việc để sau/ }));
    return waitFor(() => expect(useStore.getState().data.tasks[0].status).toBe('inbox'));
  });

  it('điện thoại: chọn nhiều có đầu trang "Đã chọn N · Chọn hết M" và thanh Nhãn/Ngày/Xong/Thêm…', () => {
    if (!mobile) return;
    load([task('a', 'Việc A'), task('b', 'Việc B'), task('c', 'Việc C')]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chọn nhiều' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Việc A' }));
    expect(screen.getByText('Đã chọn 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn hết 3' }));
    expect(screen.getByText('Đã chọn 3')).toBeInTheDocument();
    const bar = within(screen.getByRole('toolbar'));
    for (const n of ['Nhãn', 'Ngày', 'Xong', 'Thêm…']) expect(bar.getByRole('button', { name: n })).toBeInTheDocument();
    expect(bar.queryByRole('button', { name: 'Xóa' })).toBeNull();
  });

  it('chọn nhiều: Nhãn và Ngày bung ngay trên thanh (không mở bảng), một mục một lúc, chọn xong thu lại', () => {
    if (!mobile) return;
    load([task('a', 'Việc A'), task('b', 'Việc B')]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chọn nhiều' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Việc A' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn Việc B' }));
    const bar = () => within(screen.getByRole('toolbar'));
    expect(bar().getByRole('button', { name: 'Nhãn' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(bar().getByRole('button', { name: 'Nhãn' }));
    expect(bar().getByRole('button', { name: 'Nhãn' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(bar().getByRole('button', { name: 'Ngày' }));
    expect(screen.queryByRole('group', { name: /Đổi nhãn cho 2 việc/ })).toBeNull();
    fireEvent.click(bar().getByRole('button', { name: 'Nhãn' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Đổi nhãn cho 2 việc' })).getByRole('button', { name: 'Học tập' }));
    expect(useStore.getState().data.tasks.map((t) => t.labelId)).toEqual(['hoc', 'hoc']);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('nút Lọc mở hàng mốc rảnh và nhãn; chọn nhãn lọc danh sách', () => {
    load([task('a', 'Việc A'), task('b', 'Việc B', { labelId: 'hoc' })]);
    renderPage();
    expect(screen.queryByRole('group', { name: 'Lọc theo nhãn' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lọc' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Lọc theo nhãn' })).getByRole('button', { name: 'Học tập' }));
    expect(screen.queryByText('Việc A')).toBeNull();
    expect(screen.getByText('Việc B')).toBeInTheDocument();
  });
});
