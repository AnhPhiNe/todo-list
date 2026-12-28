import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from '../App';
import { MOBILE_Q } from '../lib/useMedia';
import { activeGoalCount } from '../lib/goals';
import { addDays, today } from '../lib/time';
import { resetDraftsFromStorage } from '../store/journal';
import { emptyData, seedData } from '../store/seed';
import { useStore } from '../store/store';

const origMatchMedia = window.matchMedia;

// Load the real lazy chunk before the interaction clock starts on cold CI workers.
beforeAll(async () => {
  await import('./MobileRoutes');
});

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

describe('Phím Back với menu phụ', () => {
  it('tab Tất cả là một trang: mở Mục tiêu từ đó không để lại bước bảng đáy nào', async () => {
    window.history.replaceState(null, '', '/hom-nay');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    const nav = await screen.findByRole('navigation', { name: 'Điều hướng chính' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Tất cả' }));
    await waitFor(() => expect(window.location.pathname).toBe('/khac'));
    const list = await screen.findByRole('list', { name: 'Các trang' });
    fireEvent.click(within(list).getByRole('button', { name: /^Mục tiêu/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/muc-tieu'));
    expect((window.history.state as { sheet?: number } | null)?.sheet).toBeUndefined();
  });

  it('Back vẫn đóng bảng mới ngay sau khi bảng trước tự lùi lịch sử khi hủy', async () => {
    window.history.replaceState(null, '', '/lich');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    // nút "+" nổi đã bỏ khỏi Lịch (S2b): mở bảng thêm qua menu ⋯
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm tùy chọn' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Thêm việc' }));
    const form = screen.getByRole('dialog', { name: 'Thêm việc' });
    fireEvent.click(within(form).getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(window.history.state?.sheetKey).toBeUndefined());

    fireEvent.click(screen.getByRole('button', { name: /^Chưa xếp/ }));
    expect(screen.getByRole('dialog', { name: /chưa xếp giờ$/i })).toBeInTheDocument();
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /chưa xếp giờ$/i })).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/lich');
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
