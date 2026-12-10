import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HabitsPage } from './HabitsPage';
import { today } from '../lib/time';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: seedData(today()), history: [], toast: null });
});

const view = () =>
  render(
    <MemoryRouter initialEntries={['/thoi-quen']}>
      <HabitsPage />
    </MemoryRouter>,
  );

describe('Trang Thói quen (máy tính)', () => {
  it('vòng đầu trang là tiến độ hôm nay, không còn viên chuỗi trùng', () => {
    view();
    const habits = useStore.getState().data.habits;
    const done = habits.filter((h) => h.log[today()]).length;
    const ring = screen.getByRole('progressbar', { name: 'Thói quen đã làm hôm nay' });
    expect(ring).toHaveAttribute('aria-valuenow', String(done));
    expect(ring).toHaveAttribute('aria-valuemax', String(habits.length));
    expect(document.querySelector('.wbest')).toBeNull();
    expect(document.querySelector('.gh')).not.toHaveClass('stuck');
    expect(document.querySelector('.gh-count')).toHaveTextContent(`${habits.length} thói quen`);
  });

  it('chú giải hiện sẵn một dòng gọn, bỏ ô thêm thói quen thừa ở cuối và thẻ Hành trình lặp lại', () => {
    view();
    const legend = screen.getByRole('group', { name: 'Chú giải ô màu' });
    for (const t of ['Đã làm', 'Nghỉ hợp lệ', 'Chưa làm', 'Hôm nay', 'Chưa tới']) expect(within(legend).getByText(t)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chú giải ô màu và phím tắt' })).not.toBeInTheDocument();
    expect(document.querySelector('.addtile')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Hành trình' })).not.toBeInTheDocument();
  });

  it('nút "+ Thói quen" và phím N (keyup) mở hộp thoại kính căn giữa đầy đủ, không lọt chữ "n" vào ô Tên', () => {
    view();
    const before = useStore.getState().data.habits.length;
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen' }));
    let dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    expect(dlg).toHaveAttribute('aria-modal', 'true');
    expect(within(dlg).getByLabelText('Tên')).toHaveValue('');
    expect(within(dlg).getByRole('group', { name: 'Nhãn' })).toBeInTheDocument();
    expect(within(dlg).getByRole('group', { name: 'Số lần mỗi tuần' })).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Giờ nhắc')).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Giúp đạt mục tiêu')).toBeInTheDocument();
    expect(useStore.getState().data.habits.length).toBe(before);

    fireEvent.click(within(dlg).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: 'n' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.keyUp(document.body, { key: 'n' });
    dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    expect(within(dlg).getByLabelText('Tên')).toHaveValue('');
  });

  it('lưu từ hộp thoại: giữ đúng nhãn, xóa giờ 1 chạm và báo lỗi khi nhập giờ sai', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    fireEvent.change(within(dlg).getByLabelText('Tên'), { target: { value: 'Uống đủ nước' } });

    // nhập giờ sai rồi bấm Lưu ngay → báo lỗi rõ ràng
    fireEvent.change(within(dlg).getByLabelText('Giờ nhắc'), { target: { value: '99:99' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Giờ nhắc chưa đúng');

    // bấm xóa giờ 1 chạm rồi chọn nhãn và lưu
    fireEvent.click(within(dlg).getByRole('button', { name: 'Xóa giờ nhắc' }));
    const labels = useStore.getState().data.labels;
    const pick = labels.find((l) => l.id !== 'canhan')!;
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Nhãn' })).getByRole('button', { name: pick.name }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));

    const h = useStore.getState().data.habits.find((x) => x.name === 'Uống đủ nước');
    expect(h?.labelId).toBe(pick.id);
    expect(h?.at).toBeUndefined();
  });

  it('trang trống: nút thêm thói quen nổi bật và mở cùng hộp thoại', () => {
    useStore.setState({ data: { ...seedData(today()), habits: [] } });
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thói quen' }));
    expect(screen.getByRole('dialog', { name: 'Thói quen mới' })).toBeInTheDocument();
  });

  it('cột chi tiết tích hợp Mốc kế tiếp và xác nhận xóa 2 bước ngay tại chỗ (Hoàn tác được)', () => {
    view();
    const first = useStore.getState().data.habits[0];
    const countBefore = useStore.getState().data.habits.length;
    const detail = screen.getByRole('complementary', { name: new RegExp(`^Chi tiết thói quen ${first.name}`) });
    expect(within(detail).getByRole('progressbar', { name: 'Tiến độ tới mốc kế tiếp' })).toBeInTheDocument();

    // bấm xóa lần 1 chỉ mở xác nhận 2 bước, chưa xóa ngay
    fireEvent.click(within(detail).getByRole('button', { name: `Xóa thói quen ${first.name}` }));
    expect(useStore.getState().data.habits).toHaveLength(countBefore);
    const confirm = within(detail).getByRole('alertdialog', { name: 'Xác nhận xóa thói quen' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Giữ lại' }));
    expect(within(detail).queryByRole('alertdialog')).toBeNull();
    expect(useStore.getState().data.habits).toHaveLength(countBefore);

    // xác nhận xóa thực sự + hoàn tác
    fireEvent.click(within(detail).getByRole('button', { name: `Xóa thói quen ${first.name}` }));
    fireEvent.click(within(detail).getByRole('button', { name: 'Xóa thói quen' }));
    expect(useStore.getState().data.habits).toHaveLength(countBefore - 1);
    act(() => useStore.getState().undo());
    expect(useStore.getState().data.habits).toHaveLength(countBefore);
  });
});
