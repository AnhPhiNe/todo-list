import { fireEvent, render, screen } from '@testing-library/react';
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

  it('chú giải ẩn mặc định, chỉ hiện khi bấm "?"', () => {
    view();
    expect(screen.queryByText('Nghỉ hợp lệ')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chú giải ô màu và phím tắt' }));
    expect(screen.getByText('Nghỉ hợp lệ')).toBeInTheDocument();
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
