import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MOBILE_Q } from '../../lib/useMedia';
import { addDays, today } from '../../lib/time';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { LichPage } from '../LichPage';

/* Đợt A "điện thoại gọn": bảng Dời việc 5 lựa chọn và Menu Lịch của việc (mockup mobile-goi). */
class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}
const TOMORROW = () => addDays(today(), 1);
const mk = (id: string, o: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'hoc', duration: 60, status: 'scheduled', date: TOMORROW(), start: 600, createdAt: today(), ...o });
const load = (tasks: Task[]) => useStore.setState({ data: { ...emptyData(), tasks }, history: [], toast: null });
const tk = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id)!;
const renderLich = () => {
  Object.defineProperty(window, 'matchMedia', { writable: true, value: (q: string) => ({ matches: q === MOBILE_Q, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) });
  return render(
    <MemoryRouter initialEntries={[`/lich?v=d&date=${TOMORROW()}`]}>
      <LichPage />
    </MemoryRouter>,
  );
};
const openDetail = (id: string) => fireEvent.click(document.querySelector<HTMLElement>(`.pg-lich .ev[data-id="${id}"]`)!);

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
});
afterEach(() => vi.unstubAllGlobals());

describe('Lịch trên điện thoại: Dời việc', () => {
  it('hiện 5 lựa chọn một danh sách; Hôm sau dời một ngày và giữ giờ', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich();
    openDetail('a');
    await user.click(screen.getByRole('button', { name: /^Dời$/ }));
    const dlg = within(screen.getByRole('dialog', { name: 'Dời việc' }));
    for (const n of [/Giờ trống kế tiếp/, /15 phút sau/, /Tối/, /Hôm sau/, /Chọn giờ khác/]) expect(dlg.getByRole('button', { name: n })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: /Hôm sau/ }));
    expect(tk('a').date).toBe(addDays(TOMORROW(), 1));
    expect(tk('a').start).toBe(600);
  });

  it('Chọn giờ khác… có ô ngày, ô giờ với nút sớm/muộn 15 phút', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich();
    openDetail('a');
    await user.click(screen.getByRole('button', { name: /^Dời$/ }));
    await user.click(screen.getByRole('button', { name: /Chọn giờ khác/ }));
    const dlg = within(screen.getByRole('dialog', { name: 'Dời việc' }));
    expect(dlg.getByRole('button', { name: 'Sớm hơn 15 phút' })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: 'Muộn hơn 15 phút' }));
    await user.click(dlg.getByRole('button', { name: 'Dời tới 10:15' }));
    expect(tk('a').start).toBe(615);
  });
});

describe('Lịch trên điện thoại: Menu Lịch của việc', () => {
  it('trùng giờ: có cảnh báo một dòng và nút lớn Đẩy việc sau xuống; hàng Dời… / Xong / Tập trung', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 }), mk('b', { title: 'Việc B', start: 630, duration: 60 })]);
    const user = userEvent.setup();
    renderLich();
    openDetail('a');
    const dlg = within(screen.getByRole('dialog'));
    expect(dlg.getByText(/Trùng giờ với/)).toBeInTheDocument();
    for (const n of [/^Dời$/, /^Xong/, /^Tập trung/, /^Chưa xếp$/, /Sửa chi tiết/, /^Xóa/]) expect(dlg.getByRole('button', { name: n })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: /Đẩy việc sau xuống/ }));
    expect(tk('b').start).toBe(660);
  });
});

describe('Lịch trên điện thoại: 3 ngày', () => {
  afterEach(() => vi.useRealTimers());
  it('bấm 3 ngày từ Ngày hôm nay: bắt đầu từ ngày đang chọn (16, 17, 18), vuốt dời 3 ngày', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
    load([]);
    Object.defineProperty(window, 'matchMedia', { writable: true, value: (q: string) => ({ matches: q === MOBILE_Q, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }) });
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <LichPage />
      </MemoryRouter>,
    );
    expect(document.querySelector('.range')!.textContent).toBe('16/12 · hôm nay');
    fireEvent.click(screen.getByRole('tab', { name: '3 ngày' }));
    expect(document.querySelector('.range')!.textContent).toBe('16 – 18 tháng 12');
    // dải tuần: đúng 3 ngày 16, 17, 18 nằm trong một dải nền liền, ngày chọn (16) được đánh dấu
    const strip = document.querySelector<HTMLElement>('.strip7')!;
    const pressed = [...strip.querySelectorAll('button[aria-pressed=true] b')].map((b) => b.textContent);
    expect(pressed).toEqual(['16', '17', '18']);
    const band = strip.querySelector<HTMLElement>('.selBand')!;
    expect(band.style.getPropertyValue('--span')).toBe('3');
    expect(strip.querySelectorAll('.selBand')).toHaveLength(1);
    expect(strip.querySelector('button.isSel')!.textContent).toContain('16');
    // vuốt/mũi tên dời đúng 3 ngày
    fireEvent.touchStart(document.querySelector('.pg-lich')!, { touches: [{ clientX: 250, clientY: 300, identifier: 1 }] });
    fireEvent.touchEnd(document.querySelector('.pg-lich')!, { changedTouches: [{ clientX: 100, clientY: 305, identifier: 1 }] });
    expect(document.querySelector('.range')!.textContent).toBe('19 – 21 tháng 12');
  });
});
