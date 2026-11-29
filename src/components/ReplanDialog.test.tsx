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
  fireEvent.click(screen.getByRole('button', { name: 'Dời 2 việc đã chọn' }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(useStore.getState().data.tasks.map((t) => t.start)).toEqual([600, 630, 660]);
});
