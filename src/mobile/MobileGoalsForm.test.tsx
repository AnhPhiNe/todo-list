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
    const dlg = screen.getByRole('dialog', { name: 'Tạo mục tiêu mới' });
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
    expect(within(dlg).getByLabelText('Xong khi đạt')).toHaveValue('750 điểm');
    expect(more).toHaveTextContent('5 giờ/tuần · Học tập');
    expect(within(dlg).queryByRole('group', { name: 'Ví dụ mục tiêu' })).toBeNull();

    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(dlg).getByLabelText('Giờ / tuần')).toHaveValue(5);
    fireEvent.change(within(dlg).getByLabelText('Lý do'), { target: { value: 'Để xin học bổng' } });

    fireEvent.click(within(dlg).getByRole('button', { name: 'Tạo mục tiêu' }));
    expect(data().goals[0]).toMatchObject({ title: 'Thi TOEIC', doneWhen: '750 điểm', hours: 5, labelId: 'hoc', why: 'Để xin học bổng', due: addMonthsKeepDay(today(), 3) });
  });
});

describe('Mobile · thói quen giúp đạt mục tiêu', () => {
  it('tạo thói quen mới gắn sẵn với mục tiêu, thấy tiến độ tuần, bỏ gắn được; trang Thói quen có thẻ mục tiêu', () => {
    const { unmount } = renderGoals();
    const g = data().goals[0];
    expect(screen.getByText('Chưa có thói quen nào đi kèm.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tạo thói quen mới/ }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Gắn thói quen có sẵn' }));
    const dlg = screen.getByRole('dialog', { name: 'Gắn thói quen có sẵn' });
    fireEvent.click(within(dlg).getByRole('button', { name: /Thể dục/ }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBe(g.id);
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ gắn Thể dục' }));
    expect(data().habits.find((h) => h.name === 'Thể dục')?.goalId).toBeUndefined();
  });
});
