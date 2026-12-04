import type { Session } from '@supabase/supabase-js';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as time from '../lib/time';
import { useAuth } from '../store/auth';
import { useGoogleCalendar } from '../lib/googleCalendar';
import { useStore } from '../store/store';
import { setWorkspaceAccount } from '../store/workspace';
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
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useStore.setState(initial);
  useAuth.getState().setSession(null);
  setWorkspaceAccount(null);
  useGoogleCalendar.setState({ ownerId: null, blocks: [], status: 'idle', error: null, updatedAt: null });
});

it('chỉ dời việc được chọn và hoàn tác cả lượt trong một bước', async () => {
  const close = vi.fn();
  render(<ReplanDialog date={date} onClose={close} />);
  const b = await screen.findByRole('checkbox', { name: /Việc B/ });
  fireEvent.click(b);
  fireEvent.click(screen.getByRole('button', { name: 'Dời 1 việc' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([600, 540]);
  expect(useStore.getState().history).toHaveLength(1);
  useStore.getState().undo();
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([480, 540]);
});

it('cho chọn ngày giờ khi hôm nay đã hết chỗ mà không thay đổi việc trước khi lưu', async () => {
  vi.mocked(time.nowMinutes).mockReturnValue(21 * 60 + 21);
  const longTask = { ...task('Học TOEIC', 17 * 60 + 15), duration: 135 };
  useStore.setState({ data: { ...initial.data, tasks: [longTask, { ...task('Việc khác', 930), duration: 90 }], memories: [] } });
  render(<ReplanDialog date={date} onClose={() => {}} />);
  const other = await screen.findByRole('button', { name: 'Chỉnh lịch Học TOEIC' });
  expect(screen.queryByRole('button', { name: /Dời 0 việc/ })).not.toBeInTheDocument();
  expect(screen.getByText('08:00–09:30')).toBeInTheDocument();
  expect(screen.getByText('09:45–12:00')).toBeInTheDocument();
  fireEvent.click(other);
  expect(screen.getByRole('dialog', { name: 'Lên lịch' })).toBeInTheDocument();
  expect(useStore.getState().data.tasks[0]).toEqual(longTask);
});

it('yêu cầu duyệt lại khi khung giờ đề xuất vừa bị chiếm', async () => {
  const close = vi.fn();
  render(<ReplanDialog date={date} onClose={close} />);
  const apply = await screen.findByRole('button', { name: 'Dời 2 việc' });
  const data = useStore.getState().data;
  useStore.setState({ data: { ...data, tasks: [...data.tasks, task('Lịch mới', 600)] } });
  fireEvent.click(apply);
  expect(await screen.findByText('Lịch vừa thay đổi. Hãy xem lại các giờ được đề xuất.')).toBeInTheDocument();
  expect(close).not.toHaveBeenCalled();
  expect(useStore.getState().data.tasks[0].start).toBe(480);
});

it('thu gọn các việc chưa xếp được khi còn việc dời trong ngày', async () => {
  vi.mocked(time.nowMinutes).mockReturnValue(21 * 60 + 21);
  const data = { ...initial.data, tasks: [{ ...task('Học TOEIC', 1035), duration: 135 }, task('Đọc sách', 1080)], memories: [] };
  useStore.setState({ data });
  render(<ReplanDialog date={date} onClose={() => {}} />);
  const summary = await screen.findByText('Cần xếp lại · 1');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  expect(screen.getByRole('button', { name: 'Dời 1 việc' })).toBeVisible();
  fireEvent.click(summary);
  expect(summary.closest('details')).toHaveAttribute('open');
  expect(screen.getByRole('button', { name: 'Chỉnh lịch Học TOEIC' })).toBeInTheDocument();
  expect(useStore.getState().data.tasks).toEqual(data.tasks);
});

it('Google lỗi vẫn cho xếp lại, bỏ qua giờ bận cũ và báo rõ', async () => {
  useAuth.getState().setSession({ user: { id: 'u1' } } as Session);
  setWorkspaceAccount('u1');
  useGoogleCalendar.setState({ ownerId: 'u1', status: 'error', error: 'Chưa đọc được giờ bận.', blocks: [{ date, start: 660, duration: 60 }] });
  const data = useStore.getState().data;
  useStore.setState({ data: { ...data, tasks: [...data.tasks, task('Việc C', 660)] } });
  const close = vi.fn();
  render(<ReplanDialog date={date} onClose={close} />);
  expect(await screen.findByText('Không đọc được Google Calendar, Nhịp xếp lại không tính giờ bận Google.')).toBeInTheDocument();
  expect(screen.queryByText(/Trùng lịch Google/)).not.toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: /Việc C/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Dời 2 việc' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([600, 630, 660]);
});
