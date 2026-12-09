import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addMonthsKeepDay } from '../lib/goals';
import { today } from '../lib/time';
import { useStore } from '../store/store';
import { MobileGoals } from './MobileGoals';
import { MobileHabits } from './MobileHabits';

const data = () => useStore.getState().data;

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

const renderGoals = () =>
  render(
    <MemoryRouter>
      <MobileGoals />
    </MemoryRouter>,
  );

describe('Mobile · Mục tiêu mới gọn', () => {
  it('ví dụ điền sẵn, phần chi tiết thu gọn có tóm tắt; tạo được mục tiêu', () => {
    renderGoals();
    fireEvent.click(screen.getByRole('button', { name: /^\s*Mục tiêu\s*$/ }));
    const dlg = screen.getByRole('dialog', { name: 'Mục tiêu mới' });
    const more = within(dlg).getByRole('button', { name: /Thêm chi tiết/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveTextContent('3 giờ/tuần · Học tập');
    expect(within(dlg).queryByLabelText('Giờ / tuần')).toBeNull();
    expect(within(dlg).queryByLabelText('Lý do')).toBeNull();

    fireEvent.click(within(dlg).getByRole('button', { name: 'Thi TOEIC' }));
    const name = within(dlg).getByLabelText('Tên mục tiêu') as HTMLInputElement;
    expect(name.value).toBe('Thi TOEIC');
    expect(document.activeElement).toBe(name);
    expect(name.selectionStart).toBe('Thi TOEIC'.length);
    expect(within(dlg).getByLabelText('Đích cụ thể')).toHaveValue('750 điểm');
    expect(more).toHaveTextContent('5 giờ/tuần · Học tập');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ mục tiêu' })).toBeNull();

    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(dlg).getByLabelText('Giờ / tuần')).toHaveValue(5);
    fireEvent.change(within(dlg).getByLabelText('Lý do'), { target: { value: 'Để xin học bổng' } });

    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals[0]).toMatchObject({ title: 'Thi TOEIC', doneWhen: '750 điểm', hours: 5, labelId: 'hoc', why: 'Để xin học bổng', due: addMonthsKeepDay(today(), 3) });
    expect(data().goals[0].milestones).toHaveLength(0);
  });

  it('xem đủ mọi chặng, thêm/sửa/xóa chặng trực tiếp trên Mobile', () => {
    renderGoals();
    const g = data().goals[0];
    // hiện đủ chặng đầu (đã xong) lẫn chặng sắp tới
    expect(screen.getByText(g.milestones[0].title)).toBeInTheDocument();
    expect(screen.getByText(g.milestones[2].title)).toBeInTheDocument();

    // thêm chặng mới
    fireEvent.click(screen.getByRole('button', { name: /Thêm chặng/ }));
    const addDlg = screen.getByRole('dialog', { name: 'Thêm chặng mới' });
    fireEvent.change(within(addDlg).getByLabelText('Tên chặng mới'), { target: { value: 'Tổng ôn trước thi' } });
    fireEvent.click(within(addDlg).getByRole('button', { name: 'Thêm chặng' }));
    expect(data().goals[0].milestones.at(-1)?.title).toBe('Tổng ôn trước thi');

    // sửa rồi xóa chặng vừa thêm
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn chặng Tổng ôn trước thi' }));
    const editDlg = screen.getByRole('dialog', { name: 'Chỉnh sửa chặng' });
    fireEvent.change(within(editDlg).getByLabelText('Tên chặng'), { target: { value: 'Nghỉ ngơi & thi thật' } });
    fireEvent.click(within(editDlg).getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].milestones.at(-1)?.title).toBe('Nghỉ ngơi & thi thật');

    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn chặng Nghỉ ngơi & thi thật' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Chỉnh sửa chặng' })).getByRole('button', { name: 'Xóa chặng' }));
    expect(data().goals[0].milestones).toHaveLength(g.milestones.length);
  });

  it('hoàn thành và mở lại mục tiêu, xóa hạn chặng, đưa 1 việc vào Hộp việc và hiện CTA ở trạng thái trống', () => {
    const { unmount } = renderGoals();
    const g = data().goals[0];

    // xóa hạn chặng trong BottomSheet
    fireEvent.click(screen.getByRole('button', { name: `Tùy chọn chặng ${g.milestones[1].title}` }));
    const msDlg = screen.getByRole('dialog', { name: 'Chỉnh sửa chặng' });
    fireEvent.click(within(msDlg).getByRole('button', { name: 'Xóa hạn chặng' }));
    fireEvent.click(within(msDlg).getByRole('button', { name: 'Lưu' }));
    expect(data().goals[0].milestones[1].due).toBeUndefined();

    // xếp lịch trực tiếp 1 việc lên Hôm nay và gỡ khỏi Lịch (không còn nút Hộp việc)
    expect(screen.queryByText(/vào Hộp việc/)).toBeNull();
    const beforeTasks = data().tasks.length;
    const fifthTitle = g.milestones[1].tasks[4].title;
    fireEvent.click(screen.getByRole('button', { name: `Xếp lịch việc ${fifthTitle}` }));
    const schedDlg = screen.getByRole('dialog', { name: 'Xếp vào Lịch' });
    fireEvent.click(within(schedDlg).getByRole('button', { name: /Làm hôm nay/ }));
    expect(data().tasks.length).toBe(beforeTasks + 1);
    expect(data().tasks[0]).toMatchObject({ title: fifthTitle, status: 'scheduled', date: today() });

    fireEvent.click(screen.getByRole('button', { name: `Đổi lịch việc ${fifthTitle}` }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Xếp vào Lịch' })).getByRole('button', { name: 'Gỡ khỏi Lịch' }));
    expect(data().tasks.length).toBe(beforeTasks);

    // đánh dấu hoàn thành rồi mở lại ngay trên Mobile
    fireEvent.click(screen.getByRole('button', { name: /Đánh dấu hoàn thành mục tiêu/ }));
    expect(data().goals.find((x) => x.id === g.id)?.done).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Mở lại/ }));
    expect(data().goals.find((x) => x.id === g.id)?.done).toBe(false);
    unmount();

    // trạng thái trống có CTA tạo mục tiêu trực tiếp
    useStore.setState((s) => ({ data: { ...s.data, goals: [] } }));
    renderGoals();
    fireEvent.click(screen.getByRole('button', { name: /Tạo mục tiêu/ }));
    expect(screen.getByRole('dialog', { name: 'Mục tiêu mới' })).toBeInTheDocument();
  });
});

describe('Mobile · thói quen giúp đạt mục tiêu', () => {
  it('tạo thói quen mới gắn sẵn với mục tiêu, thấy tiến độ tuần, bỏ gắn được; trang Thói quen có thẻ mục tiêu', () => {
    const { unmount } = renderGoals();
    const g = data().goals[0];
    expect(screen.getByText('Thói quen đi kèm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    const pickDlg = screen.getByRole('dialog', { name: 'Thói quen đi kèm' });
    fireEvent.click(within(pickDlg).getByRole('button', { name: /Tạo thói quen mới/ }));
    const dlg = screen.getByRole('dialog', { name: 'Tạo thói quen mới' });
    fireEvent.change(within(dlg).getByLabelText('Tên thói quen mới'), { target: { value: 'Luyện nghe' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '4' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Thêm' }));
    const h = data().habits.at(-1)!;
    expect(h).toMatchObject({ name: 'Luyện nghe', perWeek: 4, goalId: g.id, labelId: g.labelId });
    expect(screen.getByText('0/4 buổi tuần này')).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <MobileHabits />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: new RegExp(`^Luyện nghe, .*giúp đạt ${g.title}, xem 12 tuần`) })).toBeInTheDocument();
  });

  it('gắn thói quen có sẵn rồi bỏ gắn', () => {
    renderGoals();
    const g = data().goals[0];
    fireEvent.click(screen.getByRole('button', { name: 'Thêm' }));
    const dlg = screen.getByRole('dialog', { name: 'Thói quen đi kèm' });
    fireEvent.click(within(dlg).getByRole('button', { name: /Thể dục/ }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBe(g.id);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ gắn Thể dục' }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBeUndefined();
  });
});
