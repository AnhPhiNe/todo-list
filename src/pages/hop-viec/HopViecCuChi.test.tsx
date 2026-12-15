import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HopViecPage } from './HopViecPage';
import { MOBILE_Q } from '../../lib/useMedia';
import { addDays } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';

// Ghim ngày giờ để "đã N ngày" và nhóm việc không trôi theo đồng hồ thật.
const TD = '2026-12-15';
const origMatchMedia = window.matchMedia;
const mq = (mobile: boolean) =>
  (window.matchMedia = vi.fn((q: string) => ({ matches: mobile && q === MOBILE_Q, media: q, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia);
const task = (id: string, title: string, extra: Partial<Task> = {}): Task => ({ id, title, labelId: 'canhan', duration: 30, status: 'inbox', createdAt: TD, ...extra });
const load = (tasks: Task[]) => useStore.setState({ data: { ...emptyData(), tasks }, history: [] } as never);
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/hop-viec']}>
      <Routes>
        <Route path="/hop-viec" element={<HopViecPage />} />
      </Routes>
    </MemoryRouter>,
  );
const old = (id: string, title: string, days = 12) => task(id, title, { createdAt: addDays(TD, -days) });
const row = (title: string) => screen.getByText(title, { selector: '.hv-name' }).closest('li') as HTMLElement;
const moreBtn = () => screen.getByRole('button', { name: /^Thêm thao tác cho Hộp việc/ });
const status = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)?.status;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TD}T10:00:00`));
  localStorage.clear();
  load([]);
});
afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = origMatchMedia;
});

describe('Dọn: Hoàn tác cả lượt, Esc', () => {
  beforeEach(() => mq(false));
  it('Hoàn tác cả lượt trả đúng từng việc (Mai, Xóa, Xong) về trạng thái ban đầu', async () => {
    const before = [old('a', 'Việc A', 14), old('b', 'Việc B', 11), old('c', 'Việc C', 9)];
    load(before);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Dọn' }));
    fireEvent.keyDown(document, { key: '3' });
    await screen.findByRole('heading', { level: 3, name: 'Việc B' });
    expect(status('a')).toBe('scheduled');
    fireEvent.keyDown(document, { key: '6' });
    await screen.findByRole('heading', { level: 3, name: 'Việc C' });
    expect(useStore.getState().data.tasks.map((t) => t.id)).not.toContain('b');
    fireEvent.keyDown(document, { key: '5' });
    await screen.findByText('Mặt hồ gọn hơn rồi.');
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác cả lượt' }));
    const after = useStore.getState().data.tasks;
    expect(after.map((t) => t.id).sort()).toEqual(['a', 'b', 'c']);
    for (const t of before) expect(after.find((x) => x.id === t.id)).toEqual(t);
    expect(screen.queryByText('Mặt hồ gọn hơn rồi.')).toBeNull();
  });

  it('Esc thoát Dọn về Danh sách như nút Dừng', () => {
    load([old('a', 'Việc A')]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Dọn' }));
    expect(screen.getByRole('button', { name: 'Dừng' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Dừng' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Ghi nhanh việc' })).toBeInTheDocument();
  });

  it('Esc không thoát Dọn khi một bảng trượt đang mở', () => {
    load([old('a', 'Việc A')]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Dọn' }));
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    fireEvent.keyDown(document, { key: 'Escape' });
    modal.remove();
    expect(screen.getByRole('button', { name: 'Dừng' })).toBeInTheDocument();
  });
});

describe('Bảng: thả thẻ sang cột khác', () => {
  beforeEach(() => mq(false));
  it('kéo thẻ sang cột Học tập đổi nhãn và có hoàn tác', () => {
    load([task('a', 'Việc A', { labelId: 'canhan' }), task('b', 'Việc B', { labelId: 'hoc' })]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng' }));
    const target = document.querySelector<HTMLElement>('[data-col="hoc"]')!;
    const orig = document.elementFromPoint;
    document.elementFromPoint = () => target;
    const card = screen.getByText('Việc A', { selector: '.hv-name' }).closest('li') as HTMLElement;
    fireEvent.pointerDown(card, { pointerId: 1, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 200, clientY: 60 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 200, clientY: 60 });
    document.elementFromPoint = orig;
    expect(useStore.getState().data.tasks[0].labelId).toBe('hoc');
    expect(useStore.getState().data.tasks[1].labelId).toBe('hoc');
    expect(useStore.getState().toast?.message ?? '').toMatch(/Đã chuyển sang/);
    useStore.getState().undo();
    expect(useStore.getState().data.tasks[0].labelId).toBe('canhan');
  });

  it('bấm vào thẻ (kể cả chỗ trống) mở cùng menu việc như ở Danh sách; không còn dòng gợi ý kéo thẻ', () => {
    load([task('a', 'Việc A', { labelId: 'canhan' })]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng' }));
    expect(screen.queryByText(/Kéo thẻ sang cột khác/)).toBeNull();
    fireEvent.click(document.querySelector('.hv-bcard .hv-meta')!);
    const dlg = within(screen.getByRole('dialog'));
    expect(dlg.getByRole('button', { name: /^Xếp lịch/ })).toBeInTheDocument();
    expect(dlg.getByRole('button', { name: /Sửa chi tiết/ })).toBeInTheDocument();
  });

  it('kéo từ ngay trên tên việc cũng đổi nhãn, và lần click sau khi thả không mở menu', () => {
    load([task('a', 'Việc A', { labelId: 'canhan' }), task('b', 'Việc B', { labelId: 'hoc' })]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng' }));
    const target = document.querySelector<HTMLElement>('[data-col="hoc"]')!;
    const orig = document.elementFromPoint;
    document.elementFromPoint = () => target;
    const name = screen.getByText('Việc A', { selector: '.hv-name' });
    fireEvent.pointerDown(name, { pointerId: 2, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 30, clientY: 40 });
    fireEvent.click(name);
    document.elementFromPoint = orig;
    expect(useStore.getState().data.tasks[0].labelId).toBe('hoc');
    expect(screen.queryByRole('dialog')).toBeNull();
    // bấm lại không kéo thì mở menu
    const again = screen.getByText('Việc A', { selector: '.hv-name' });
    fireEvent.pointerDown(again, { pointerId: 3, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(window, { pointerId: 3, clientX: 11, clientY: 10 });
    fireEvent.click(again);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('thả vào khe giữa hai cột hoặc khoảng trống dưới cột vẫn tính theo cột gần nhất', () => {
    load([task('a', 'Việc A', { labelId: 'canhan' }), task('b', 'Việc B', { labelId: 'hoc' })]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng' }));
    const hoc = document.querySelector<HTMLElement>('[data-col="hoc"]')!;
    const board = document.querySelector<HTMLElement>('.hv-board')!;
    board.getBoundingClientRect = () => ({ left: 0, right: 1000, top: 0, bottom: 400, width: 1000, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    hoc.getBoundingClientRect = () => ({ left: 300, right: 460, top: 0, bottom: 300, width: 160, height: 300, x: 300, y: 0, toJSON() {} }) as DOMRect;
    const orig = document.elementFromPoint;
    document.elementFromPoint = () => board; // trúng nền bảng, không trúng cột nào
    const card = screen.getByText('Việc A', { selector: '.hv-name' }).closest('li') as HTMLElement;
    fireEvent.pointerDown(card, { pointerId: 4, button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 463, clientY: 350 });
    fireEvent.pointerUp(window, { pointerId: 4, clientX: 463, clientY: 350 });
    document.elementFromPoint = orig;
    expect(useStore.getState().data.tasks[0].labelId).toBe('hoc');
  });

  it('bàn phím: mũi tên phải trên thẻ chuyển sang cột nhãn kế bên', () => {
    load([task('a', 'Việc A', { labelId: 'canhan' }), task('b', 'Việc B', { labelId: 'hoc' })]);
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bảng' }));
    const order = Array.from(document.querySelectorAll<HTMLElement>('[data-col]')).map((c) => c.dataset.col);
    const at = order.indexOf('canhan');
    const key = at < order.length - 1 ? 'ArrowRight' : 'ArrowLeft';
    fireEvent.keyDown(screen.getByText('Việc A', { selector: '.hv-name' }), { key });
    expect(useStore.getState().data.tasks[0].labelId).toBe(order[at + (key === 'ArrowRight' ? 1 : -1)]);
  });
});

describe('Chip lọc "Mình rảnh": bấm lại chip đang bật thì bỏ lọc, Esc cũng bỏ; không còn dòng "Bỏ lọc" hiện ra', () => {
  beforeEach(() => mq(false));
  it('bật rồi tắt bằng chính chip; Esc bỏ lọc', () => {
    load([task('a', 'Việc ngắn', { duration: 15 }), task('b', 'Việc dài', { duration: 90 })]);
    renderPage();
    const chip = () => screen.getByRole('button', { name: /^Rảnh 30 phút/ });
    fireEvent.click(chip());
    expect(chip()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Việc dài', { selector: '.hv-name' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Bỏ lọc' })).toBeNull();
    expect(screen.getByRole('status', { hidden: true }).className).toContain('sr-only');
    fireEvent.click(chip());
    expect(chip()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Việc dài', { selector: '.hv-name' })).toBeInTheDocument();
    fireEvent.click(chip());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(chip()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Việc dài', { selector: '.hv-name' })).toBeInTheDocument();
  });
});

describe('Điện thoại: menu việc, chấm Dọn, huy hiệu, vuốt', () => {
  beforeEach(() => mq(true));

  it('chạm chỗ trống của hàng mở menu việc; đang chọn nhiều thì chạm là chọn', () => {
    load([task('a', 'Việc A'), task('b', 'Việc B')]);
    renderPage();
    fireEvent.click(row('Việc A').querySelector('.hv-dur')!);
    expect(screen.getByRole('button', { name: /Sửa chi tiết/ })).toBeInTheDocument();
  });

  it('menu việc: Nhãn và Thời lượng bung ngay dưới hàng, một hàng mở một lúc, chọn xong thu lại và menu vẫn mở', () => {
    load([task('a', 'Việc A', { duration: 30 })]);
    renderPage();
    fireEvent.click(row('Việc A').querySelector('.hv-dur')!);
    const dlg = () => within(screen.getByRole('dialog'));
    expect(dlg().getByRole('button', { name: /^Xếp lịch/ })).toBeInTheDocument();
    expect(dlg().getByRole('button', { name: /^Tập trung/ })).toBeInTheDocument();
    expect(dlg().getByRole('button', { name: /^Xong/ })).toBeInTheDocument();
    const durRow = () => dlg().getByRole('button', { name: /^Thời lượng/ });
    const labRow = () => dlg().getByRole('button', { name: /^Nhãn/ });
    expect(durRow()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(durRow());
    expect(durRow()).toHaveAttribute('aria-expanded', 'true');
    expect(dlg().queryByRole('button', { name: 'Quay lại' })).toBeNull();
    fireEvent.click(dlg().getByRole('button', { name: '1 giờ' }));
    expect(useStore.getState().data.tasks[0].duration).toBe(60);
    expect(durRow()).toHaveAttribute('aria-expanded', 'false');
    expect(durRow()).toHaveTextContent('1 giờ');
    fireEvent.click(labRow());
    fireEvent.click(durRow());
    expect(labRow()).toHaveAttribute('aria-expanded', 'false');
    expect(durRow()).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(labRow());
    expect(dlg().getByRole('group', { name: 'Nhãn' })).toBeInTheDocument();
    expect(dlg().queryByRole('group', { name: 'Thời lượng' })).toBeNull();
    fireEvent.click(dlg().getByRole('button', { name: 'Học tập' }));
    expect(useStore.getState().data.tasks[0].labelId).toBe('hoc');
    expect(labRow()).toHaveTextContent('Học tập');
    expect(labRow()).toHaveAttribute('aria-expanded', 'false');
    expect(dlg().getByRole('button', { name: /^Xếp lịch/ })).toBeInTheDocument();
  });

  it('chạm vòng tick chỉ đánh dấu xong, không mở menu', async () => {
    load([task('a', 'Việc A')]);
    renderPage();
    fireEvent.click(within(row('Việc A')).getByRole('button', { name: /^Hoàn thành/ }));
    await waitFor(() => expect(status('a')).toBe('done'));
    expect(screen.queryByRole('button', { name: /Sửa chi tiết/ })).toBeNull();
  });

  it('chấm ⋯ và mục Dọn chỉ có khi có việc chưa đụng hơn 7 ngày; mục Dọn mở Từng việc', () => {
    load([task('a', 'Việc mới')]);
    const { unmount } = renderPage();
    expect(moreBtn().className).not.toMatch(/has-dot/);
    fireEvent.click(moreBtn());
    expect(screen.queryByRole('menuitem', { name: /chưa đụng/ })).toBeNull();
    unmount();
    load([old('a', 'Việc cũ A'), old('b', 'Việc cũ B', 9), task('c', 'Việc mới')]);
    renderPage();
    expect(moreBtn().className).toMatch(/has-dot/);
    expect(moreBtn()).toHaveAccessibleName(/có 2 việc chưa đụng hơn một tuần/);
    fireEvent.click(moreBtn());
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveTextContent('Dọn 2 việc chưa đụng');
    fireEvent.click(items[0]);
    expect(screen.getByRole('heading', { level: 3, name: 'Việc cũ A' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dừng' })).toBeInTheDocument();
  });

  it('huy hiệu "đã N ngày" nằm ở dòng nhỏ của hàng việc cũ, việc mới không có', () => {
    load([old('a', 'Việc cũ A', 12), task('b', 'Việc mới')]);
    renderPage();
    expect(row('Việc cũ A').querySelector('.hv-mini .hv-stale')).toHaveTextContent('đã 12 ngày');
    expect(row('Việc mới').querySelector('.hv-stale')).toBeNull();
  });

  const swipe = (li: HTMLElement, dx: number, end: 'up' | 'cancel') => {
    fireEvent.pointerDown(li, { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 100 });
    fireEvent.pointerMove(li, { pointerId: 2, pointerType: 'touch', clientX: 100 + dx, clientY: 102 });
    if (end === 'up') fireEvent.pointerUp(li, { pointerId: 2, pointerType: 'touch', clientX: 100 + dx, clientY: 102 });
    else fireEvent.pointerCancel(li, { pointerId: 2, pointerType: 'touch', clientX: 100 + dx, clientY: 102 });
  };

  it('vuốt phải đánh dấu Xong và hoàn tác được', async () => {
    load([task('a', 'Việc A')]);
    renderPage();
    swipe(row('Việc A'), 110, 'up');
    await waitFor(() => expect(status('a')).toBe('done'));
    useStore.getState().undo();
    expect(status('a')).toBe('inbox');
  });

  it('vuốt trái mở Xếp lịch, không đổi việc', () => {
    load([task('a', 'Việc A')]);
    renderPage();
    swipe(row('Việc A'), -110, 'up');
    expect(status('a')).toBe('inbox');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('pointercancel giữa chừng: hàng về chỗ cũ, không làm gì, không nuốt lần chạm kế', () => {
    load([task('a', 'Việc A')]);
    renderPage();
    const li = row('Việc A');
    swipe(li, 110, 'cancel');
    expect(li.style.transform).toBe('');
    expect(status('a')).toBe('inbox');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(li.querySelector('.hv-dur')!);
    expect(screen.getByRole('button', { name: /Sửa chi tiết/ })).toBeInTheDocument();
  });

  it('giữ 450ms vào chọn nhiều, rồi chạm hàng khác là chọn', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${TD}T10:00:00`));
    load([task('a', 'Việc A'), task('b', 'Việc B')]);
    renderPage();
    fireEvent.pointerDown(row('Việc A'), { pointerId: 3, pointerType: 'touch', clientX: 50, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(460);
    });
    fireEvent.pointerUp(row('Việc A'), { pointerId: 3, pointerType: 'touch', clientX: 50, clientY: 50 });
    expect(screen.getByText('1 đã chọn')).toBeInTheDocument();
    fireEvent.click(row('Việc B').querySelector('.hv-dur')!);
    expect(screen.getByText('2 đã chọn')).toBeInTheDocument();
  });
});
