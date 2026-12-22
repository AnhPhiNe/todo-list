import { fireEvent, render, screen } from '@testing-library/react';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import { today } from '../../lib/time';
import { dongXepNhanh, moXepNhanh } from './mo';
import { XepNhanhHost } from './XepNhanh';

const viec = (id: string) => ({ id, title: id, labelId: 'canhan', duration: 30, status: 'inbox' as const, createdAt: today() });
beforeEach(() => {
  dongXepNhanh();
  useStore.setState({ data: { ...emptyData(), tasks: [viec('Gọi mẹ'), viec('Đọc sách')] }, history: [], toast: null });
});

it('xem trước chưa đổi lịch; bỏ tích một việc, xếp rồi hoàn tác được', () => {
  moXepNhanh();
  render(<XepNhanhHost />);
  fireEvent.click(screen.getByRole('button', { name: 'Ngày mai' }));
  expect(useStore.getState().data.tasks.every((t) => t.status === 'inbox')).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Đọc sách' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xếp 1 việc vào lịch' }));
  const [a, b] = useStore.getState().data.tasks;
  expect([a!.status, a!.start !== undefined, b!.status]).toEqual(['scheduled', true, 'inbox']);
  expect(screen.queryByRole('dialog')).toBeNull();
  useStore.getState().undo();
  expect(useStore.getState().data.tasks.every((t) => t.status === 'inbox')).toBe(true);
});

it('đổi giờ ngay trong danh sách; giờ sai thì báo', () => {
  moXepNhanh();
  render(<XepNhanhHost />);
  fireEvent.click(screen.getByRole('button', { name: 'Ngày mai' }));
  fireEvent.click(screen.getByRole('button', { name: /^Đổi giờ Gọi mẹ/ }));
  const o = screen.getByRole('textbox', { name: 'Bắt đầu' });
  fireEvent.change(o, { target: { value: 'abc' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Giờ chưa đúng');
  fireEvent.change(o, { target: { value: '15h' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
  expect(screen.getByRole('button', { name: /^Đổi giờ Gọi mẹ, đang là 15:00/ })).toBeInTheDocument();
});

it('không còn việc nào chờ thì nói rõ', () => {
  useStore.setState((s) => ({ data: { ...s.data, tasks: [] } }));
  moXepNhanh();
  render(<XepNhanhHost />);
  expect(screen.getByText('Mọi việc đã có giờ, không còn gì cần xếp.')).toBeInTheDocument();
});
