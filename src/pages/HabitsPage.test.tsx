import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HabitsPage } from './HabitsPage';
import { today } from '../lib/time';
import { seedData } from '../store/seed';
import { useStore } from '../store/store';

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: seedData(today()) });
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
  });

  it('chú giải hiện sẵn một dòng gọn, không còn nút "?"', () => {
    view();
    const legend = screen.getByRole('group', { name: 'Chú giải ô màu' });
    for (const t of ['Đã làm', 'Nghỉ hợp lệ', 'Chưa làm', 'Hôm nay', 'Chưa tới']) expect(within(legend).getByText(t)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chú giải ô màu và phím tắt' })).not.toBeInTheDocument();
  });

  it('không còn ô gõ nhanh tạo thói quen ngầm; cuối danh sách là ô nét đứt mở cùng cửa sổ với nút "+ Thói quen"', () => {
    view();
    expect(screen.queryByLabelText('Tên thói quen mới')).not.toBeInTheDocument();
    const before = useStore.getState().data.habits.length;
    fireEvent.click(screen.getByRole('button', { name: /^Thêm thói quen/ }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    // đủ tên, nhãn, số buổi, giờ nhắc ở một chỗ
    expect(within(dlg).getByLabelText('Tên')).toBeInTheDocument();
    expect(within(dlg).getByRole('group', { name: 'Nhãn' })).toBeInTheDocument();
    expect(within(dlg).getByRole('group', { name: 'Số lần mỗi tuần' })).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Giờ nhắc')).toBeInTheDocument();
    expect(useStore.getState().data.habits.length).toBe(before);
  });

  it('nút "+ Thói quen" trên đầu trang và phím N đều mở cửa sổ thêm thói quen', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen' }));
    expect(screen.getByRole('dialog', { name: 'Thói quen mới' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(screen.getByRole('dialog', { name: 'Thói quen mới' })).toBeInTheDocument();
  });

  it('lưu từ cửa sổ: thói quen mới có đúng nhãn đã chọn', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: /^Thêm thói quen/ }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    fireEvent.change(within(dlg).getByLabelText('Tên'), { target: { value: 'Uống đủ nước' } });
    const labels = useStore.getState().data.labels;
    const pick = labels.find((l) => l.id !== 'canhan')!;
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Nhãn' })).getByRole('button', { name: pick.name }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    const h = useStore.getState().data.habits.find((x) => x.name === 'Uống đủ nước');
    expect(h?.labelId).toBe(pick.id);
  });

  it('trang trống: nút thêm thói quen nổi bật và mở cùng cửa sổ', () => {
    useStore.setState({ data: { ...seedData(today()), habits: [] } });
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thói quen' }));
    expect(screen.getByRole('dialog', { name: 'Thói quen mới' })).toBeInTheDocument();
  });

  it('có thẻ Hành trình với bản đồ 26 tuần và mốc kế tiếp; bấm mốc thì chọn thói quen đó', () => {
    view();
    const card = screen.getByRole('region', { name: 'Hành trình' });
    expect(card.querySelector('[role="img"]')).toHaveAccessibleName(/26 tuần gần nhất/);
    expect(screen.getByText('Mốc kế tiếp')).toBeInTheDocument();
    const ms = card.querySelectorAll<HTMLButtonElement>('.jr-ms li button');
    expect(ms.length).toBeGreaterThan(0);
    const name = ms[ms.length - 1].querySelector('em')!.textContent!;
    fireEvent.click(ms[ms.length - 1]);
    expect(screen.getByRole('complementary', { name: new RegExp(`^Chi tiết thói quen ${name}`) })).toBeInTheDocument();
  });
});
