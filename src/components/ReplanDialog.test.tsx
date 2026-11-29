import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as time from '../lib/time';
import { useStore } from '../store/store';
import type { Task } from '../store/types';
import { ReplanDialog } from './ReplanDialog';

const initial = useStore.getState();
const date = time.today();
const task = (id: string, start: number): Task => ({
  id, title: id, start, duration: 30, status: 'scheduled', labelId: 'canhan', date, createdAt: date,
});

beforeEach(() => {
  vi.spyOn(time, 'nowMinutes').mockReturnValue(600);
  useStore.setState({ data: { ...initial.data, tasks: [task('Việc A', 480), task('Việc B', 540)], memories: [] }, history: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useStore.setState(initial); });

it('chỉ dời việc được chọn và hoàn tác cả lượt trong một bước', async () => {
  const close = vi.fn();
  render(<ReplanDialog date={date} onClose={close} />);
  const b = await screen.findByRole('checkbox', { name: /Việc B/ });
  fireEvent.click(b);
  fireEvent.click(screen.getByRole('button', { name: 'Dời 1 việc đã chọn' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([600, 540]);
  expect(useStore.getState().history).toHaveLength(1);
  useStore.getState().undo();
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([480, 540]);
});

it('yêu cầu duyệt lại khi khung giờ đề xuất vừa bị chiếm', async () => {
  const close = vi.fn();
  render(<ReplanDialog date={date} onClose={close} />);
  const apply = await screen.findByRole('button', { name: 'Dời 2 việc đã chọn' });
  const data = useStore.getState().data;
  useStore.setState({ data: { ...data, tasks: [...data.tasks, task('Lịch mới', 600)] } });
  fireEvent.click(apply);
  expect(await screen.findByText('Lịch vừa thay đổi. Hãy xem lại các giờ được đề xuất.')).toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
  expect(useStore.getState().data.tasks[0].start).toBe(480);
});
