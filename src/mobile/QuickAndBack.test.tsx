import { fireEvent, render, screen, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from '../App';
import { MOBILE_Q } from '../lib/useMedia';
import { activeGoalCount } from '../lib/goals';
import { resetDraftsFromStorage } from '../store/journal';
import { emptyData, seedData } from '../store/seed';
import { useStore } from '../store/store';

const origMatchMedia = window.matchMedia;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('nhip-welcomed', '1');
  resetDraftsFromStorage();
  useStore.getState().resetDemo();
  window.matchMedia = vi.fn((q: string) => ({
    matches: q === MOBILE_Q,
    media: q,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = origMatchMedia;
});

describe('Thêm nhanh trên mobile', () => {
  it('hiện ngày dạng "T6, ..." và cho chọn Hẹn giờ để tạo việc đã xếp lịch, không đặt hạn chót', async () => {
    useStore.setState({ data: emptyData() });
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    window.history.replaceState(null, '', '/hom-nay');
    fireEvent.click(await screen.findByRole('button', { name: 'Gieo việc đầu tiên' }));
    const dialog = screen.getByRole('dialog', { name: 'Gieo một việc hôm nay' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nội dung việc mới' }), { target: { value: 'Họp nhóm thứ 6 lúc 9h' } });
    expect(within(dialog).getByText(/^(T\d|CN), \d{1,2}\/\d{1,2}$/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Hạn chót' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hẹn giờ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gieo việc' }));
    const t = useStore.getState().data.tasks.find((x) => x.title.startsWith('Họp nhóm'));
    expect(t?.status).toBe('scheduled');
    expect(t?.start).toBe(9 * 60);
    expect(t?.date).toBeTruthy();
    expect(t?.dueTime).toBeUndefined();
  });
});

describe('Phím Back với hub Thêm', () => {
  it('mở một mục trong Thêm không để lại bước lịch sử thừa', async () => {
    window.history.replaceState(null, '', '/hom-nay');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    const moreBtn = await screen.findByRole('button', { name: 'Thêm' });
    const before = window.history.length;
    fireEvent.click(moreBtn);
    expect(window.history.length).toBe(before + 1);
    const dlg = screen.getByRole('dialog', { name: 'Thêm' });
    fireEvent.click(within(dlg).getByRole('button', { name: /Mục tiêu/ }));
    expect(window.location.pathname).toBe('/muc-tieu');
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as { sheet?: number } | null)?.sheet).toBeUndefined();
  });
});

describe('Dữ liệu mẫu', () => {
  it('mục tiêu đang theo đuổi chỉ đếm mục chưa xong', () => {
    expect(activeGoalCount([{ done: false }, { done: true }, { done: false }])).toBe(2);
  });
  it('tâm trạng Nhật ký mẫu khớp nội dung vui: từ "Ổn" trở lên', () => {
    const j = seedData('2026-11-22').journal;
    expect(j.length).toBeGreaterThan(5);
    j.forEach((e) => expect(e.mood).toBeGreaterThanOrEqual(3));
  });
});
