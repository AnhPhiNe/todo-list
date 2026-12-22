import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GUIDE_AUTOHIDE_MS, GUIDE_DONE_KEY, GUIDE_KEY, guideFinishedAt, markAskedAssistant, startGuide } from '../lib/onboarding';
import { setGuestImportOpen } from '../lib/guestImportOpen';
import { useAssistant } from '../store/assistant';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Habit, Task } from '../store/types';
import { BatDauStrip } from './BatDauStrip';

const task = (over: Partial<Task> = {}): Task => ({ id: 'a', title: 'Việc', labelId: 'hoc', duration: 30, status: 'inbox', createdAt: '2026-12-08', ...over });
const habit: Habit = { id: 'h', name: 'Chạy', labelId: 'sk', perWeek: 3, log: {} };

const strip = () => screen.queryByRole('region', { name: 'Bắt đầu' });
const load = (over: Partial<ReturnType<typeof emptyData>> = {}) => useStore.setState({ data: { ...emptyData(), ...over }, history: [], toast: null });
const mount = () =>
  render(
    <MemoryRouter>
      <BatDauStrip />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  load();
});

describe('Dải Bắt đầu ở Hôm nay', () => {
  it('chưa bật thì không hiện; bật thì có 4 bông hoa và bước tiếp', () => {
    mount();
    expect(strip()).toBeNull();
    act(() => startGuide());
    const s = strip()!;
    expect(s).toHaveTextContent('0/4');
    expect(within(s).getByRole('button', { name: /Bước tiếp: Thêm việc/ })).toHaveTextContent('Bắt đầu 0/4·Thêm việc');
    // chạm dòng mở bảng 4 bước có nút làm bước tiếp và ẩn hướng dẫn
    fireEvent.click(within(s).getByRole('button', { name: /Mở bảng/ }));
    const dlg = screen.getByRole('dialog', { name: 'Bắt đầu' });
    expect(within(dlg).getAllByRole('listitem')).toHaveLength(4);
    expect(within(dlg).getByRole('button', { name: 'Làm bước tiếp: Thêm việc' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Ẩn hướng dẫn' })).toBeInTheDocument();
  });

  it('tiến độ suy từ dữ liệu: có việc thì sang bước Xếp giờ, có thói quen thì đếm thêm', () => {
    localStorage.setItem(GUIDE_KEY, 'on');
    load({ tasks: [task()], habits: [habit] });
    mount();
    const s = strip()!;
    expect(s).toHaveTextContent('2/4');
    expect(within(s).getByRole('button', { name: /Bước tiếp: Xếp giờ/ })).toBeInTheDocument();
  });

  it('bỏ qua bước hỏi Trợ lý: hỏi rồi vẫn 0/4, và "Thử hỏi Trợ lý" chỉ là lối phụ', () => {
    localStorage.setItem(GUIDE_KEY, 'on');
    act(() => markAskedAssistant());
    mount();
    const s = strip()!;
    expect(s).toHaveTextContent('0/4');
    // mở Trợ lý bằng kho assistant (cùng đường với nút cú), không mở bảng lệnh
    useAssistant.getState().setPanel(false);
    fireEvent.click(within(s).getByRole('button', { name: /Mở bảng/ }));
    fireEvent.click(screen.getByRole('button', { name: /Thử hỏi Trợ lý/ }));
    expect(useAssistant.getState().panelOpen).toBe(true);
    useAssistant.getState().setPanel(false);
  });

  it('ẩn bằng × kèm thông báo; Hoàn tác bật lại dải', () => {
    localStorage.setItem(GUIDE_KEY, 'on');
    mount();
    fireEvent.click(within(strip()!).getByRole('button', { name: 'Ẩn hướng dẫn' }));
    expect(strip()).toBeNull();
    expect(localStorage.getItem(GUIDE_KEY)).toBe('off');
    expect(useStore.getState().toast).toMatchObject({ message: 'Đã ẩn. Mở lại trong Cài đặt.', undoable: true });
    act(() => useStore.getState().undo());
    expect(localStorage.getItem(GUIDE_KEY)).toBe('on');
    expect(strip()).toBeInTheDocument();
  });

  it('4/4: hiện câu kết, ghi lúc xong; quá 24 giờ thì tự ẩn', () => {
    localStorage.setItem(GUIDE_KEY, 'on');
    load({ tasks: [task({ status: 'done', date: '2026-12-08', start: 540 })], habits: [habit] });
    mount();
    expect(strip()).toHaveTextContent('Xong rồi, giờ cứ ghi việc và làm thôi.');
    expect(screen.queryByRole('button', { name: /Bước tiếp/ })).toBeNull();
    const at = guideFinishedAt();
    expect(at).not.toBeNull();
    // còn trong 24 giờ
    localStorage.setItem(GUIDE_DONE_KEY, String(Date.now() - GUIDE_AUTOHIDE_MS + 60_000));
    const { unmount } = mount();
    expect(screen.getAllByRole('region', { name: 'Bắt đầu' }).length).toBeGreaterThan(0);
    unmount();
    // quá 24 giờ
    localStorage.setItem(GUIDE_DONE_KEY, String(Date.now() - GUIDE_AUTOHIDE_MS - 60_000));
    document.body.innerHTML = '';
    mount();
    expect(strip()).toBeNull();
  });

  it('hộp nhập dữ liệu trên máy đang mở thì dải ẩn, đóng hộp thì dải hiện lại', () => {
    localStorage.setItem(GUIDE_KEY, 'on');
    mount();
    expect(strip()).not.toBeNull();
    act(() => setGuestImportOpen(true));
    expect(strip()).toBeNull();
    act(() => setGuestImportOpen(false));
    expect(strip()).not.toBeNull();
  });
});
