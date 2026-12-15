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
  it('hiện 5 lựa chọn một danh sách; Ngày mai dời sang hôm sau và giữ giờ', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich();
    openDetail('a');
    await user.click(screen.getByRole('button', { name: /^Dời…/ }));
    const dlg = within(screen.getByRole('dialog', { name: 'Dời việc' }));
    for (const n of [/Giờ trống kế tiếp/, /15 phút sau/, /Tối/, /Ngày mai/, /Chọn giờ khác/]) expect(dlg.getByRole('button', { name: n })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: /Ngày mai/ }));
    expect(tk('a').date).toBe(addDays(TOMORROW(), 1));
    expect(tk('a').start).toBe(600);
  });

  it('Chọn giờ khác… vẫn còn sớm/muộn 15 phút và hôm trước/hôm sau', async () => {
    load([mk('a', { title: 'Việc A', start: 600, duration: 60 })]);
    const user = userEvent.setup();
    renderLich();
    openDetail('a');
    await user.click(screen.getByRole('button', { name: /^Dời…/ }));
    await user.click(screen.getByRole('button', { name: /Chọn giờ khác/ }));
    const dlg = within(screen.getByRole('dialog', { name: 'Dời việc' }));
    for (const n of ['Sớm 15 phút', 'Muộn 15 phút', 'Hôm trước', 'Hôm sau']) expect(dlg.getByRole('button', { name: n })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: 'Muộn 15 phút' }));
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
    for (const n of [/^Dời…/, /^Xong/, /^Tập trung/, /Về chưa xếp giờ/, /Sửa chi tiết/, /^Xóa/]) expect(dlg.getByRole('button', { name: n })).toBeInTheDocument();
    await user.click(dlg.getByRole('button', { name: /Đẩy việc sau xuống/ }));
    expect(tk('b').start).toBe(660);
  });
});
