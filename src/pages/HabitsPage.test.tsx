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
const habits = () => useStore.getState().data.habits;

describe('Trang Thói quen (mockup v2)', () => {
  it('đầu trang ghi tiến độ hôm nay và tuần; danh sách theo buổi, không còn ô ngày hay mũi tên', () => {
    view();
    const done = habits().filter((h) => h.log[today()]).length;
    expect(screen.getByText(new RegExp(`Hôm nay ${done}/${habits().length}`))).toBeInTheDocument();
    expect(document.querySelectorAll('.hrow').length).toBe(habits().length);
    expect(document.querySelector('.wk7, .day-btn, .legend')).toBeNull();
    expect(screen.getAllByText(/tuần này/).length).toBeGreaterThan(0);
  });

  it('vòng tích bật rồi bỏ hôm nay, có aria-pressed', () => {
    view();
    const h = habits().find((x) => !x.log[today()])!;
    const btn = screen.getByRole('button', { name: `Đánh dấu đã làm ${h.name}` });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(habits().find((x) => x.id === h.id)!.log[today()]).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Bỏ đánh dấu ${h.name}` }));
    expect(habits().find((x) => x.id === h.id)!.log[today()]).toBeFalsy();
  });

  it('nút Thói quen mới và phím N (keyup) mở form; không lọt chữ n vào ô Tên', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen mới' }));
    let dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    expect(within(dlg).getByLabelText('Tên thói quen')).toHaveValue('');
    expect(within(dlg).getByRole('group', { name: 'Số buổi mỗi tuần' })).toBeInTheDocument();
    expect(within(dlg).getByLabelText('Giờ nhắc')).toBeInTheDocument();
    expect(within(dlg).getByRole('radiogroup', { name: 'Nhãn' })).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.keyUp(document.body, { key: 'n' });
    dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    expect(within(dlg).getByLabelText('Tên thói quen')).toHaveValue('');
  });

  it('lưu: báo lỗi giờ sai, xóa giờ một chạm, giữ nhãn đã chọn và số buổi', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen mới' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: 'Uống đủ nước' } });
    fireEvent.change(within(dlg).getByLabelText('Giờ nhắc'), { target: { value: '99:99' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Bắt đầu thói quen' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Giờ nhắc chưa đúng');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Không nhắc' }));
    const pick = useStore.getState().data.labels.find((l) => l.id !== 'canhan')!;
    fireEvent.click(within(within(dlg).getByRole('radiogroup', { name: 'Nhãn' })).getByRole('radio', { name: pick.name }));
    fireEvent.click(within(within(dlg).getByRole('group', { name: 'Số buổi mỗi tuần' })).getByRole('button', { name: '3' }));
    expect(within(dlg).getByText('nghỉ được 4 ngày')).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Bắt đầu thói quen' }));
    const h = habits().find((x) => x.name === 'Uống đủ nước');
    expect(h).toMatchObject({ labelId: pick.id, perWeek: 3 });
    expect(h?.at).toBeUndefined();
  });

  it('gõ một câu là đủ; chạm tay thì thắng câu, xóa chữ thì về giá trị đã chạm', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Thói quen mới' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    const ten = within(dlg).getByLabelText('Tên thói quen');
    const buoi = (n: string) => within(within(dlg).getByRole('group', { name: 'Số buổi mỗi tuần' })).getByRole('button', { name: n });
    fireEvent.change(ten, { target: { value: 'Đọc sách 4 buổi một tuần 9h tối' } });
    expect(buoi('4')).toHaveAttribute('aria-pressed', 'true');
    expect(within(dlg).getByLabelText('Giờ nhắc')).toHaveValue('21:00');
    fireEvent.click(buoi('6'));
    expect(buoi('6')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(ten, { target: { value: 'Đọc sách 9h tối' } });
    expect(buoi('6')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Bắt đầu, nhắc lúc 21:00' }));
    expect(habits().find((x) => x.name === 'Đọc sách')).toMatchObject({ perWeek: 6, at: '21:00' });
  });

  it('trang trống mời thêm thói quen đầu tiên và gợi ý điền sẵn tên', () => {
    useStore.setState({ data: { ...seedData(today()), habits: [] } });
    view();
    fireEvent.click(screen.getByRole('button', { name: 'Uống đủ nước' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen mới' });
    expect(within(dlg).getByLabelText('Tên thói quen')).toHaveValue('Uống đủ nước');
  });

  it('chi tiết: vòng chuỗi kèm mốc, nút Xong hôm nay, tuần này tích bù, heatmap 12 tuần, Xóa hai bước và Hoàn tác', () => {
    view();
    const first = habits()[0];
    const n = habits().length;
    const detail = screen.getByRole('complementary', { name: new RegExp(`^Chi tiết thói quen ${first.name}`) });
    expect(within(detail).queryByRole('progressbar', { name: 'Tiến độ tới mốc kế tiếp' })).toBeNull();
    expect(detail.querySelector('.hdHero .msLine')?.textContent).toMatch(/[Mm]ốc/);
    expect(within(detail).getByRole('button', { name: /xong hôm nay$/i })).toBeInTheDocument();
    expect(within(detail).getByRole('group', { name: /Tuần này/ })).toBeInTheDocument();
    expect(within(detail).getAllByRole('button', { pressed: false }).length).toBeGreaterThan(0);
    const grid = within(detail).getByRole('group', { name: /12 tuần gần nhất/ });
    expect(grid.querySelectorAll('.hc').length).toBeGreaterThan(70);
    // cột phải luôn mở sẵn, không phải bấm mới thấy
    expect(within(detail).getByText('Hay làm vào thứ mấy')).toBeInTheDocument();
    expect(within(detail).getByRole('list', { name: 'Các mốc chuỗi ngày' })).toBeInTheDocument();

    fireEvent.click(within(detail).getByRole('button', { name: /^Xóa thói quen Thiền|^Xóa thói quen ./ }));
    expect(habits()).toHaveLength(n);
    fireEvent.click(within(within(detail).getByRole('alertdialog')).getByRole('button', { name: 'Giữ lại' }));
    fireEvent.click(within(detail).getByRole('button', { name: /^Xóa thói quen Thiền|^Xóa thói quen ./ }));
    fireEvent.click(within(within(detail).getByRole('alertdialog')).getByRole('button', { name: 'Xóa thói quen' }));
    expect(habits()).toHaveLength(n - 1);
    act(() => useStore.getState().undo());
    expect(habits()).toHaveLength(n);
  });

  it('tích bù một ngày đã qua ở ô heatmap', () => {
    view();
    const h = habits()[0];
    const detail = screen.getByRole('complementary', { name: new RegExp(`^Chi tiết thói quen ${h.name}`) });
    const cell = within(detail).getAllByRole('button', { name: /chưa làm \(chạm để tích bù\)/ }).find((b) => b.classList.contains('hc'))!;
    const before = Object.values(habits()[0].log).filter(Boolean).length;
    fireEvent.click(cell);
    expect(Object.values(habits()[0].log).filter(Boolean).length).toBe(before + 1);
  });

  it('sửa thói quen: đổi tên, giữ lịch sử; tên rỗng báo lỗi', () => {
    view();
    const h = habits()[0];
    const logBefore = { ...h.log };
    fireEvent.click(screen.getByRole('button', { name: `Sửa thói quen ${h.name}` }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa thói quen' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: '' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Đặt tên trước' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Cần có tên');
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen'), { target: { value: 'Tên mới' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(habits()[0].name).toBe('Tên mới');
    expect(habits()[0].log).toEqual(logBefore);
  });
});
