import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from '../App';
import { MOBILE_Q } from '../lib/useMedia';
import { resetDraftsFromStorage } from '../store/journal';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { addDays, today } from '../lib/time';

const origMatchMedia = window.matchMedia;

const mk = (over: Partial<Task> & { id: string; title: string }): Task => ({
  labelId: 'canhan',
  duration: 30,
  status: 'inbox',
  createdAt: today(),
  ...over,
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

function open(path: string) {
  window.history.replaceState(null, '', path);
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  );
}

const get = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id);

describe('Để sau & Đã xong', () => {
  it('đưa việc để sau về Hộp việc, xếp vào hôm nay, xóa; hoàn tác được', async () => {
    useStore.setState({
      data: { ...emptyData(), tasks: [mk({ id: 'a', title: 'Việc A', status: 'later' }), mk({ id: 'b', title: 'Việc B', status: 'later' }), mk({ id: 'c', title: 'Việc C', status: 'later' })] },
    });
    open('/de-sau');
    fireEvent.click(await screen.findByRole('button', { name: 'Đưa về Hộp việc: Việc A' }));
    expect(get('a')?.status).toBe('inbox');
    fireEvent.click(screen.getByRole('button', { name: 'Làm hôm nay: Việc B' }));
    expect(get('b')?.status).toBe('scheduled');
    expect(get('b')?.date).toBe(today());
    fireEvent.click(screen.getByRole('button', { name: 'Xóa: Việc C' }));
    expect(get('c')).toBeUndefined();
    act(() => useStore.getState().undo());
    expect(get('c')?.status).toBe('later');
  });

  it('mở lại việc đã xong: có ngày hiện tại/có giờ thì về lịch, quá khứ không giờ hoặc không ngày thì về Hộp việc', async () => {
    const d = today();
    const past = addDays(d, -5);
    useStore.setState({
      data: {
        ...emptyData(),
        tasks: [
          mk({ id: 'x', title: 'Xong X', status: 'done', doneAt: d, date: d }),
          mk({ id: 'y', title: 'Xong Y', status: 'done', doneAt: d }),
          mk({ id: 'z', title: 'Xong quá khứ không giờ', status: 'done', doneAt: past, date: past }),
        ],
      },
    });
    open('/de-sau');
    fireEvent.click(await screen.findByRole('button', { name: 'Đã xong' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại: Xong X' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại: Xong Y' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở lại: Xong quá khứ không giờ' }));
    expect(get('x')?.status).toBe('scheduled');
    expect(get('y')?.status).toBe('inbox');
    expect(get('z')?.status).toBe('inbox');
    expect(get('z')?.date).toBeUndefined();
  });

  it('tìm không dấu thấy việc có dấu, kể cả việc đã xong cũ hơn 30 ngày, và mở thẳng tab Đã xong', async () => {
    const oldDone = addDays(today(), -45);
    useStore.setState({
      data: {
        ...emptyData(),
        tasks: [
          mk({ id: 'p', title: 'Ôn chương 3', status: 'inbox' }),
          mk({ id: 'q', title: 'Ôn chương 1', status: 'done', doneAt: oldDone }),
        ],
      },
    });
    open('/hom-nay');
    fireEvent.click(await screen.findByRole('button', { name: 'Menu' }));
    const more = screen.getByRole('dialog', { name: 'Menu' });
    fireEvent.click(within(more).getByRole('button', { name: /Tìm nhanh/i }));
    const dlg = screen.getByRole('dialog', { name: 'Tìm nhanh' });
    fireEvent.change(within(dlg).getByLabelText('Tìm nhanh'), { target: { value: 'on chuong' } });
    const rows = within(dlg).getAllByRole('button', { name: /Ôn chương/ });
    expect(rows[0]).toHaveTextContent('Ôn chương 3');
    expect(rows[1]).toHaveTextContent('Đã xong');
    fireEvent.click(rows[1]);
    expect(window.location.pathname).toBe('/de-sau');
    expect(window.location.search).toContain('tab=done');
    expect(await screen.findByRole('button', { name: 'Mở lại: Ôn chương 1' })).toBeInTheDocument();
    const editor = await screen.findByRole('dialog', { name: 'Sửa việc' });
    expect(within(editor).getByLabelText('Tên việc')).toHaveValue('Ôn chương 1');
  });

  it('mở trình sửa việc từ cả tab Để sau và tab Đã xong', async () => {
    useStore.setState({
      data: {
        ...emptyData(),
        tasks: [
          mk({ id: 'a', title: 'Việc để sau', status: 'later' }),
          mk({ id: 'b', title: 'Việc đã xong', status: 'done', doneAt: today() }),
        ],
      },
    });
    open('/de-sau');
    fireEvent.click(await screen.findByRole('button', { name: 'Sửa: Việc để sau' }));
    const dlg = await screen.findByRole('dialog', { name: 'Sửa việc' });
    fireEvent.change(within(dlg).getByLabelText('Tên việc'), { target: { value: 'Việc đã đổi tên' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(get('a')?.title).toBe('Việc đã đổi tên');

    fireEvent.click(screen.getByRole('button', { name: 'Đã xong' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sửa: Việc đã xong' }));
    expect(await screen.findByRole('dialog', { name: 'Sửa việc' })).toBeInTheDocument();
  });

  it('vuốt ngang đổi qua lại giữa tab Để sau và Đã xong trên mobile', async () => {
    useStore.setState({
      data: {
        ...emptyData(),
        tasks: [
          mk({ id: 'a', title: 'Việc để sau', status: 'later' }),
          mk({ id: 'b', title: 'Việc đã xong', status: 'done', doneAt: today() }),
        ],
      },
    });
    open('/de-sau');
    const area = (await screen.findByText('Việc để sau')).closest('.m-scroll-area') as HTMLElement;
    fireEvent.pointerDown(area, { pointerId: 1, clientX: 280, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(area, { pointerId: 1, clientX: 140, clientY: 204 });
    expect(await screen.findByText('Việc đã xong')).toBeInTheDocument();

    fireEvent.pointerDown(area, { pointerId: 2, clientX: 120, clientY: 200, button: 0, isPrimary: true });
    fireEvent.pointerUp(area, { pointerId: 2, clientX: 260, clientY: 204 });
    expect(await screen.findByText('Việc để sau')).toBeInTheDocument();
  });
});
