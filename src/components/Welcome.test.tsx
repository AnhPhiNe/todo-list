import { fireEvent, render, screen } from '@testing-library/react';
import { useStore } from '../store/store';
import { isWelcomed, Welcome, WELCOMED_KEY } from './Welcome';

beforeEach(() => {
  localStorage.clear();
  useStore.getState().resetDemo();
});

describe('màn hình chào', () => {
  it('mặc định bắt đầu từ trang trắng: xóa dữ liệu mẫu, đặt mục tiêu, nhớ đã chào', () => {
    const done = vi.fn();
    expect(isWelcomed()).toBe(false);
    render(<Welcome onDone={done} />);
    fireEvent.click(screen.getByRole('button', { name: '3 giờ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    const d = useStore.getState().data;
    expect(d.tasks).toHaveLength(0);
    expect(d.habits).toHaveLength(0);
    expect(d.goals).toHaveLength(0);
    expect(d.journal).toHaveLength(0);
    expect(d.labels.length).toBeGreaterThan(0);
    expect(d.settings.focusGoalMinutes).toBe(180);
    expect(localStorage.getItem(WELCOMED_KEY)).toBe('1');
    expect(isWelcomed()).toBe(true);
    expect(done).toHaveBeenCalled();
  });

  it('chọn dữ liệu mẫu thì giữ nguyên dữ liệu', () => {
    const n = useStore.getState().data.tasks.length;
    render(<Welcome onDone={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: /dữ liệu mẫu/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    expect(useStore.getState().data.tasks).toHaveLength(n);
    expect(localStorage.getItem(WELCOMED_KEY)).toBe('1');
  });
});
