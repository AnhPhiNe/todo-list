import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import type { Label } from '../store/types';
import { CalendarQuickAdd } from './CalendarQuickAdd';

const labels: Label[] = [
  { id: 'canhan', name: 'Cá nhân', color: '#f9c' },
  { id: 'hoctap', name: 'Học tập', color: '#9cf' },
];
const slot = { date: '2026-12-06', start: 540, duration: 30 };

beforeEach(() => {
  sessionStorage.clear();
  useStore.setState({ data: { ...emptyData(), labels: [...labels] }, history: [], toast: null });
});

describe('CalendarQuickAdd', () => {
  it('có sẵn 5 mốc 15p–2g và mở dropdown chọn giờ 15 phút (kèm gợi ý thời lượng ở ô Kết thúc)', async () => {
    const user = userEvent.setup();
    render(<CalendarQuickAdd slot={{ ...slot, duration: 50 }} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    // Đã có dropdown Kết thúc nên không còn nút "Khác" thừa khi đặt lịch có giờ
    expect(screen.queryByRole('button', { name: 'Khác' })).toBeNull();
    expect(screen.getByRole('button', { name: '2g' })).toBeInTheDocument();

    // Bấm ô Giờ kết thúc mở listbox bước 15 phút có kèm gợi ý thời lượng (1g30 -> 10:30)
    await user.click(screen.getByLabelText('Giờ kết thúc'));
    const listbox = screen.getByRole('listbox', { name: /giờ kết thúc/i });
    await user.click(within(listbox).getByRole('option', { name: /10:30\s*1g30/ }));
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('10:30');

    await user.click(screen.getByRole('button', { name: '30p' }));
    expect(screen.getByRole('button', { name: '30p' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Giờ kết thúc')).toHaveValue('09:30');
  });

  it('chọn nhãn qua dropdown Icon-Rail và tạo nhãn nhanh ngay trong menu', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    function Wrapper() {
      const storeLabels = useStore((s) => s.data.labels);
      return <CalendarQuickAdd slot={slot} labels={storeLabels} variant="dialog" onSave={onSave} onClose={vi.fn()} />;
    }
    render(<Wrapper />);
    // Mở dropdown chọn nhãn chuẩn Google Calendar
    await user.click(screen.getByRole('button', { name: 'Nhãn: Cá nhân' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Học tập' }));
    expect(screen.getByRole('button', { name: 'Nhãn: Học tập' })).toBeInTheDocument();

    // Tạo nhãn nhanh ngay trong menu và tự chọn nhãn vừa tạo
    await user.click(screen.getByRole('button', { name: 'Nhãn: Học tập' }));
    await user.click(screen.getByRole('menuitem', { name: 'Tạo nhãn mới' }));
    await user.type(screen.getByLabelText('Tên nhãn mới'), 'Đồ án{Enter}');
    expect(screen.getByRole('button', { name: 'Nhãn: Đồ án' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên việc mới'), 'Viết chương 1');
    await user.click(screen.getByRole('button', { name: 'Lưu vào Lịch' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'Viết chương 1' }));
    const created = useStore.getState().data.labels.find((l) => l.name === 'Đồ án');
    expect(created).toBeDefined();
    expect(onSave.mock.calls[0][0].labelId).toBe(created?.id);
  });

  it('hiển thị đủ nhiều nhãn trong dropdown và mở Ghi chú / Lặp lại trực tiếp theo trục dọc Icon-Rail', async () => {
    const user = userEvent.setup();
    const manyLabels: Label[] = [
      { id: 'l1', name: 'Học tập', color: '#7CE3B0' },
      { id: 'l2', name: 'Công việc', color: '#FFB45C' },
      { id: 'l3', name: 'Thể thao', color: '#8FB7FF' },
      { id: 'l4', name: 'Cá nhân', color: '#FF9AC6' },
      { id: 'l5', name: 'Đọc sách', color: '#C6A4FF' },
      { id: 'l6', name: 'Gia đình', color: '#6CD7E8' },
    ];
    render(<CalendarQuickAdd slot={slot} labels={manyLabels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);

    // Mở dropdown nhãn thấy đủ cả 6 nhãn không bị tràn hàng
    await user.click(screen.getByRole('button', { name: 'Nhãn: Học tập' }));
    expect(screen.getByRole('menuitemradio', { name: 'Gia đình' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitemradio', { name: 'Gia đình' }));
    expect(screen.getByRole('button', { name: 'Nhãn: Gia đình' })).toBeInTheDocument();

    // Ghi chú chỉ hiện ô nhập khi bấm vào dòng Thêm ghi chú
    expect(screen.queryByLabelText('Ghi chú')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thêm ghi chú' }));
    await waitFor(() => expect(screen.getByLabelText('Ghi chú')).toHaveFocus());

    // Bấm Lặp lại mở menu và đổi dòng sang Lặp mỗi tuần + hiện hàng chọn thứ
    await user.click(screen.getByRole('button', { name: 'Lặp lại: Không lặp lại' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Lặp mỗi tuần' }));
    expect(screen.getByRole('button', { name: 'Lặp lại: Lặp mỗi tuần' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Ngày lặp trong tuần' })).toBeInTheDocument();
  });

  it('chạm ra ngoài giữ bản nháp, Hủy thì bỏ', async () => {
    const user = userEvent.setup();
    const first = render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Tên việc mới'), 'Họp nhóm');
    first.unmount();
    const second = render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Tên việc mới')).toHaveValue('Họp nhóm');
    expect(screen.getByRole('status')).toHaveTextContent('khôi phục');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    second.unmount();
    render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Tên việc mới')).toHaveValue('');
  });
});
