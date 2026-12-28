import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HopViecPage } from './HopViecPage';
import { QUICK_EXAMPLES } from '../../lib/quickTips';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/hop-viec']}>
      <Routes>
        <Route path="/hop-viec" element={<HopViecPage />} />
      </Routes>
    </MemoryRouter>,
  );
const box = () => screen.getByRole('textbox', { name: 'Ghi nhanh việc' }) as HTMLTextAreaElement;

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: emptyData(), history: [] } as never);
});
afterEach(() => vi.useRealTimers());

describe('ô ghi nhanh Hộp việc: placeholder xoay và nút "?"', () => {
  it('placeholder là ví dụ theo thứ tự tên việc, thời lượng, #nhãn, ngày, gấp; xoay 3 ví dụ; dừng khi focus', () => {
    vi.useFakeTimers();
    renderPage();
    expect(box().placeholder).toContain(QUICK_EXAMPLES[0]);
    act(() => void vi.advanceTimersByTime(3300));
    expect(box().placeholder).toContain(QUICK_EXAMPLES[1]);
    act(() => void vi.advanceTimersByTime(3300));
    expect(box().placeholder).toContain(QUICK_EXAMPLES[2]);
    act(() => box().focus());
    act(() => void vi.advanceTimersByTime(10000));
    expect(box().placeholder).toContain(QUICK_EXAMPLES[2]);
    act(() => box().blur());
    act(() => void vi.advanceTimersByTime(3300));
    expect(box().placeholder).toContain(QUICK_EXAMPLES[0]);
  });

  it('prefers-reduced-motion: placeholder không xoay', () => {
    vi.useFakeTimers();
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('prefers-reduced-motion'), media: q, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia;
    try {
      renderPage();
      act(() => void vi.advanceTimersByTime(10000));
      expect(box().placeholder).toContain(QUICK_EXAMPLES[0]);
    } finally {
      window.matchMedia = orig;
    }
  });

  it('nút "?" có tên "Cách gõ nhanh"; chạm mở thẻ 4 dòng đúng thứ tự', async () => {
    const user = userEvent.setup();
    renderPage();
    const q = screen.getByRole('button', { name: 'Cách gõ nhanh' });
    expect(q).toHaveAttribute('aria-expanded', 'false');
    await user.click(q);
    expect(q).toHaveAttribute('aria-expanded', 'true');
    const items = Array.from(screen.getByRole('group', { name: 'Cách gõ nhanh' }).querySelectorAll('button')).map((b) => b.textContent);
    expect(items).toEqual(['15 phútthời lượng', '#việcnhãn', 'mai · thứ sáungày', '9h · 8h tốigiờ làm', 'gấpđánh dấu gấp']);
    // đầu thẻ: tiêu đề và đúng ví dụ đang hiện ở placeholder, mỗi phần nhận ra được tô theo thứ tự
    expect(screen.getByText('Gõ một câu, Nhịp tự hiểu')).toBeInTheDocument();
    const ex = document.querySelector('.hv-tips-ex')!;
    expect(ex.textContent).toBe(QUICK_EXAMPLES[0]);
    expect(Array.from(ex.querySelectorAll('mark')).map((m) => m.textContent)).toEqual(['30 phút', '#học', 'thứ sáu']);
  });

  it('chạm một dòng chèn mẹo vào cuối câu đang gõ, đóng thẻ và đưa focus về ô gõ; câu được hiểu', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(box(), 'Ôn từ vựng');
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    await user.click(screen.getByRole('button', { name: /^15 phút/ }));
    expect(box().value).toBe('Ôn từ vựng 15 phút ');
    expect(screen.queryByRole('group', { name: 'Cách gõ nhanh' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    await user.click(screen.getByRole('button', { name: /^#việc/ }));
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    await user.click(screen.getByRole('button', { name: /^mai/ }));
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    await user.click(screen.getByRole('button', { name: /^gấp/ }));
    expect(box().value).toBe('Ôn từ vựng 15 phút #việc mai gấp ');
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    expect(box()).toHaveFocus();
    const prev = document.querySelector('.hv-prev')!;
    expect(prev.textContent).toMatch(/15 phút.*Gấp/);
  });

  it('Esc chỉ đóng thẻ mẹo (không xóa câu); chạm ra ngoài cũng đóng', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(box(), 'Giữ câu này');
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Cách gõ nhanh' })).toBeNull();
    expect(box().value).toBe('Giữ câu này');
    await user.click(screen.getByRole('button', { name: 'Cách gõ nhanh' }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group', { name: 'Cách gõ nhanh' })).toBeNull();
  });

  it('Enter vẫn thêm việc một dòng; dán nhiều dòng vẫn hiện xem trước từng dòng', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(box(), 'Gọi khách 15 phút #việc{Enter}');
    expect(useStore.getState().data.tasks[0]).toMatchObject({ title: 'Gọi khách', duration: 15, labelId: 'viec' });
    fireEvent.change(box(), { target: { value: 'Một\nHai\nBa' } });
    expect(screen.getByText(/Sẽ thêm 3 việc/)).toBeInTheDocument();
  });
});
