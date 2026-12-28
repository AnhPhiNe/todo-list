import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { focusUrl, parseFocusParams, parseStoredRun, startRun, taskOfFocus } from '../../lib/focus';
import { today } from '../../lib/time';
import { stateOf } from '../../lib/todayState';
import { completeWorkToBreak, loadRun, saveRun } from '../../store/focus';
import { emptyData } from '../../store/seed';
import { useStore } from '../../store/store';
import type { Task } from '../../store/types';
import { FocusPage } from '../FocusPage';

const D = today();
const viec = (id: string, start: number, more: Partial<Task> = {}): Task => ({ id, title: 'Ôn bài', labelId: 'hoc', duration: 50, status: 'scheduled', date: D, start, createdAt: D, ...more });
const mo = (url: string) => render(<MemoryRouter initialEntries={[url]}><FocusPage /></MemoryRouter>);
const trangThai = () => Object.fromEntries(useStore.getState().data.tasks.map((t) => [t.id, t.status]));

beforeEach(() => {
  localStorage.clear();
  useStore.setState({ data: { ...emptyData(), tasks: [viec('a', 480), viec('b', 1200)] }, history: [] });
});

it('đường dẫn luôn mang mã việc và đọc lại được', () => {
  const url = focusUrl({ title: 'Ôn bài & thi', taskId: 'b:1', minutes: 50, labelId: 'hoc' });
  expect(parseFocusParams(new URLSearchParams(url.split('?')[1]))).toEqual({ title: 'Ôn bài & thi', taskId: 'b:1', labelId: 'hoc', work: 50 });
});

it('hai việc trùng tên: xong phiên chỉ gạch đúng việc đã chọn', () => {
  const truoc = mo(focusUrl({ title: 'Ôn bài', taskId: 'b' }) + '&go=1');
  expect(loadRun()).toMatchObject({ title: 'Ôn bài', taskId: 'b' });
  const run = { ...loadRun()!, end: Date.now() - 1000, ended: true };
  screen.getByRole('timer');
  truoc.unmount();
  saveRun(run);
  mo('/tap-trung');
  fireEvent.click(screen.getByRole('button', { name: 'Xong việc này' }));
  expect(trangThai()).toEqual({ a: 'scheduled', b: 'done' });
});

it('bấm Bắt đầu tập trung ở màn nhắc khi đang có phiên khác: giữ phiên đó và nói rõ', () => {
  saveRun(startRun({ phase: 'work', minutes: 25, title: 'Việc khác', labelId: 'hoc', work: 25, brk: 5 }, Date.now()));
  mo(focusUrl({ title: 'Ôn bài', taskId: 'b' }) + '&go=1');
  expect(loadRun()).toMatchObject({ title: 'Việc khác' });
  expect(useStore.getState().toast?.message).toBe('Đang có một phiên chạy, chưa đổi việc.');
});

it('phiên cũ chỉ có tên mà tên bị trùng thì không gạch việc nào', () => {
  saveRun({ ...startRun({ phase: 'work', minutes: 25, title: 'Ôn bài', labelId: 'hoc', work: 25, brk: 5 }, Date.now() - 3600000), ended: true });
  mo('/tap-trung');
  expect(screen.queryByRole('button', { name: 'Xong việc này' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
  expect(trangThai()).toEqual({ a: 'scheduled', b: 'scheduled' });
});

it('tìm việc: có mã thì không rơi về tên; chỉ có tên thì phải duy nhất', () => {
  const tasks = [viec('a', 480), viec('b', 1200), viec('c', 600, { title: 'Đọc' }), viec('d', 600, { title: 'Đọc', date: '2020-01-01' })];
  expect(taskOfFocus(tasks, { title: 'Ôn bài', taskId: 'b' }, D)?.id).toBe('b');
  expect(taskOfFocus(tasks, { title: 'Ôn bài', taskId: 'đã xóa' }, D)).toBeUndefined();
  expect(taskOfFocus([viec('a', 480, { status: 'done' }), viec('b', 1200)], { title: 'Ôn bài', taskId: 'a' }, D)).toBeUndefined();
  expect(taskOfFocus(tasks, { title: ' đọc ' }, D)?.id).toBe('c');
  expect(taskOfFocus(tasks, { title: '' }, D)).toBeUndefined();
});

it('mã việc còn nguyên khi lưu, khi sang nghỉ, và Hôm nay nổi đúng việc đó', () => {
  const run = startRun({ phase: 'work', minutes: 25, title: 'Ôn bài', taskId: 'b', labelId: 'hoc', work: 25, brk: 5 }, Date.now() - 1500000);
  expect(parseStoredRun(JSON.parse(JSON.stringify(run)))?.taskId).toBe('b');
  saveRun(run);
  expect(completeWorkToBreak(run)?.taskId).toBe('b');
  const tasks = [{ id: 'a', title: 'Ôn bài', start: 480, duration: 50, done: false }, { id: 'b', title: 'Ôn bài', start: 1200, duration: 50, done: false }];
  expect(stateOf({ tasks, now: 600, session: { title: 'Ôn bài', taskId: 'b' } } as never).chosen?.id).toBe('b');
});
