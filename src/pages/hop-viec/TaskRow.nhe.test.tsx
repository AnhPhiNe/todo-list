import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HopViecPage } from './HopViecPage';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';

// đếm số lần từng hàng được dựng: mỗi lần dựng, TaskRow gọi fmtDuration với đúng thời lượng của việc đó
const dem = vi.hoisted(() => new Map<number, number>());
vi.mock('../../lib/time', async (goc) => {
  const g = await goc<typeof import('../../lib/time')>();
  return { ...g, fmtDuration: (m: number) => (dem.set(m, (dem.get(m) ?? 0) + 1), g.fmtDuration(m)) };
});

const TD = '2026-12-15';
const viec = (id: string, duration: number): Task => ({ id, title: `Việc ${id}`, labelId: 'canhan', duration, status: 'inbox', createdAt: TD });

afterEach(() => vi.useRealTimers());

it('tích xong một việc thì các hàng khác không dựng lại', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TD}T10:00:00`));
  localStorage.clear();
  useStore.setState({ data: { ...emptyData(), tasks: [viec('a', 31), viec('b', 32), viec('c', 33)] }, history: [] } as never);
  render(<MemoryRouter><HopViecPage /></MemoryRouter>);
  await act(async () => {});
  expect(dem.get(32)).toBeGreaterThan(0);
  dem.clear();
  const hang = screen.getByText('Việc a', { selector: '.hv-name' }).closest('li') as HTMLElement;
  fireEvent.click(hang.querySelector('.hv-tick') as HTMLElement);
  await waitFor(() => expect(useStore.getState().data.tasks.find((t) => t.id === 'a')?.status).toBe('done'));
  expect(dem.get(32) ?? 0).toBe(0);
  expect(dem.get(33) ?? 0).toBe(0);
});
