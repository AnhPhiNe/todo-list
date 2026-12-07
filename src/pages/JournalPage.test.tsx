import { act, fireEvent, render, screen } from '@testing-library/react';
import { resetDraftsFromStorage } from '../store/journal';
import { useStore } from '../store/store';
import { JournalPage } from './JournalPage';

const pin = (date: string, minute: number) => window.history.replaceState(null, '', `/nhat-ky?d=${date}&t=${minute}`);

beforeEach(() => {
  localStorage.clear();
  resetDraftsFromStorage();
  pin('2026-11-22', 1300);
  useStore.getState().resetDemo();
  useStore.setState({ data: { ...useStore.getState().data, journal: [] } });
});

describe('trang Nhật ký', () => {
  it('chưa có nhật ký nào: hiện trạng thái trống và vào thẳng phần viết', () => {
    render(<JournalPage />);
    expect(screen.getByText('Các trang bạn viết sẽ nằm ở đây.')).toBeInTheDocument();
    expect(screen.getByText('Buổi tối của bạn thế nào?')).toBeInTheDocument();
  });

  it('gọn chữ: không còn câu gợi ý thừa, phím tắt chỉ hiện khi đang gõ', () => {
    render(<JournalPage />);
    expect(screen.queryByText(/góc lặng/)).toBeNull();
    expect(screen.queryByText(/Chạm vào gương mặt/)).toBeNull();
    expect(screen.queryByText(/Enter để qua câu tiếp/)).toBeNull();
    const ta = screen.getByLabelText(/Điều nhỏ nào hôm nay/);
    act(() => ta.focus());
    expect(screen.getByText(/Enter để qua câu tiếp/)).toBeInTheDocument();
    act(() => ta.blur());
    expect(screen.queryByText(/Enter để qua câu tiếp/)).toBeNull();
    expect(screen.getByRole('group', { name: 'Cảm xúc hôm nay' })).toHaveAttribute('aria-describedby');
  });

  it('chọn cảm xúc, viết, khép lại, rồi hoàn tác thì chữ vẫn còn', () => {
    render(<JournalPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Ổn' }));
    expect(screen.getByText(/giữ đúng nhịp của riêng mình/)).toBeInTheDocument();
    const ta = screen.getByLabelText(/Điều nhỏ nào hôm nay/);
    fireEvent.change(ta, { target: { value: 'Xong việc sớm' } });
    // chưa khép: chưa vào nhật ký, mới là nháp
    expect(useStore.getState().data.journal).toHaveLength(0);
    expect(screen.getByText('Nháp tự lưu trên máy')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Khép lại hôm nay' }));
    expect(useStore.getState().data.journal).toEqual([{ date: '2026-11-22', mood: 3, answers: ['Xong việc sớm', '', ''] }]);
    expect(screen.getByText('Đã lưu ✓')).toBeInTheDocument();
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.journal).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Câu trước/ }));
    fireEvent.click(screen.getByRole('button', { name: /Câu trước/ }));
    expect(screen.getByLabelText(/Điều nhỏ nào hôm nay/)).toHaveValue('Xong việc sớm');
  });

  it('chưa chọn cảm xúc thì không lưu', () => {
    render(<JournalPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Muốn viết tự do?' }));
    fireEvent.change(screen.getByLabelText('Viết tự do'), { target: { value: 'chỉ chữ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Khép lại hôm nay' }));
    expect(useStore.getState().data.journal).toHaveLength(0);
    expect(useStore.getState().toast?.message).toMatch(/Chọn một gương mặt/);
  });

  it('Enter đang chốt chữ bằng bộ gõ không làm qua câu', () => {
    render(<JournalPage />);
    const ta = screen.getByLabelText(/Điều nhỏ nào hôm nay/);
    fireEvent.keyDown(ta, { key: 'Enter', keyCode: 229, isComposing: true });
    expect(screen.getByText('Câu 1 trên 3')).toBeInTheDocument();
    fireEvent.keyDown(ta, { key: 'Enter', keyCode: 13 });
    expect(screen.getByText('Câu 2 trên 3')).toBeInTheDocument();
  });

  it('qua nửa đêm: sang ngày mới, nháp của hôm qua vẫn còn trong danh sách', () => {
    render(<JournalPage />);
    expect(screen.getByText(/22 tháng 11/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hơi chán' }));
    fireEvent.change(screen.getByLabelText(/Điều nhỏ nào hôm nay/), { target: { value: 'dở dang' } });
    // sau nửa đêm nhưng trước 4 giờ sáng vẫn còn là trang hôm qua: đang gõ không bị đổi trang
    pin('2026-11-23', 5);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText(/22 tháng 11/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Điều nhỏ nào hôm nay/)).toHaveValue('dở dang');
    // qua 4 giờ sáng thì sang ngày mới
    pin('2026-11-23', 250);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByText(/23 tháng 11/)).toBeInTheDocument();
    expect(screen.getByText('Khuya rồi, hôm nay của bạn thế nào?')).toBeInTheDocument();
    expect(screen.getByText('Nháp chưa khép')).toBeInTheDocument();
    expect(screen.getByLabelText(/Điều nhỏ nào hôm nay/)).toHaveValue('');
    // mở lại nháp hôm qua: chữ còn nguyên
    fireEvent.click(screen.getByText('“dở dang”'));
    expect(screen.getByLabelText(/Điều nhỏ nào hôm đó/)).toHaveValue('dở dang');
  });
});
