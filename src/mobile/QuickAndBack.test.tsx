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
  it('mở một mục trong Menu không để lại bước lịch sử thừa', async () => {
    window.history.replaceState(null, '', '/hom-nay');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    const moreBtn = await screen.findByRole('button', { name: 'Menu' });
    fireEvent.click(moreBtn);
    await waitFor(() => expect(window.history.state?.sheet).toBe(1));
    const withMenu = window.history.length;
    const dlg = screen.getByRole('dialog', { name: 'Menu' });
    fireEvent.click(within(dlg).getByRole('button', { name: /Mục tiêu/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/muc-tieu'));
    expect(window.history.length).toBe(withMenu);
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
    expect(screen.getByRole('dialog', { name: 'Chưa xếp giờ' })).toBeInTheDocument();
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Chưa xếp giờ' })).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/lich');
  });
});

describe('Thêm nhanh trên mobile', () => {
  it('"Họp 9h mai" mặc định là Hẹn giờ, hiện chip ngày "T... d/m" và lưu thành việc đã xếp lịch', async () => {
    useStore.setState({ data: emptyData() });
    window.history.replaceState(null, '', '/hop-viec');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc nhanh' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm việc nhanh' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nội dung việc mới' }), { target: { value: 'Họp 9h mai' } });
    expect(within(dialog).getByText(/^(T\d|CN) \d{1,2}\/\d{1,2}(\/\d{4})?$/)).toBeInTheDocument();
    expect(within(dialog).getByText('09:00')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Hẹn giờ' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Hạn chót' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu vào Lịch' }));
    const t = useStore.getState().data.tasks.find((x) => x.title === 'Họp');
    expect(t).toMatchObject({
      status: 'scheduled',
      date: addDays(today(), 1),
      start: 9 * 60,
    });
    expect(t?.due).toBeUndefined();
    expect(t?.dueTime).toBeUndefined();
  });

  it('bật công tắc "Hạn chót" cho "Họp 9h mai" thì lưu vào Hộp việc với due và dueTime', async () => {
    useStore.setState({ data: emptyData() });
    window.history.replaceState(null, '', '/hop-viec');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc nhanh' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm việc nhanh' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nội dung việc mới' }), { target: { value: 'Họp 9h mai' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hạn chót' }));
    expect(within(dialog).getByRole('button', { name: 'Hạn chót' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText(/^Hạn (T\d|CN) \d{1,2}\/\d{1,2}(\/\d{4})?$/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm vào Hộp việc' }));
    const t = useStore.getState().data.tasks.find((x) => x.title === 'Họp');
    expect(t).toMatchObject({
      status: 'inbox',
      due: addDays(today(), 1),
      dueTime: 9 * 60,
    });
    expect(t?.date).toBeUndefined();
    expect(t?.start).toBeUndefined();
  });

  it('"Học mỗi ngày 20h" hiện chip lặp, ẩn công tắc Hẹn giờ/Hạn chót và tạo chuỗi lặp', async () => {
    useStore.setState({ data: emptyData() });
    window.history.replaceState(null, '', '/hop-viec');
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc nhanh' }));
    const dialog = screen.getByRole('dialog', { name: 'Thêm việc nhanh' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Nội dung việc mới' }), { target: { value: 'Học mỗi ngày 20h' } });
    expect(within(dialog).getByText('Hằng ngày')).toBeInTheDocument();
    expect(within(dialog).getByText('20:00')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Hạn chót' })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo việc lặp' }));
    const { data } = useStore.getState();
    expect(data.taskSeries).toHaveLength(1);
    expect(data.taskSeries?.[0]).toMatchObject({
      title: 'Học',
      cadence: 'daily',
      start: 20 * 60,
    });
    expect(data.tasks.filter((t) => t.repeatSeriesId === data.taskSeries?.[0].id).length).toBeGreaterThanOrEqual(7);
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
