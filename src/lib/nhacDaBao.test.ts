import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { giuNhac } from './nhacDaBao';

const nhan = (...keys: string[]) => {
  let got: string[] = [];
  giuNhac(keys, (mine) => (got = [...mine]));
  return got;
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('mỗi nhắc chỉ được nhận một lần, kể cả tab khác hay sau khi tải lại', () => {
  expect(nhan('a', 'b')).toEqual(['a', 'b']);
  expect(nhan('a', 'b', 'c')).toEqual(['c']);
});

it('dấu cũ quá một ngày được dọn; dữ liệu hỏng không làm mất nhắc', () => {
  vi.useFakeTimers();
  nhan('a');
  vi.advanceTimersByTime(25 * 3600000);
  nhan('b');
  expect(Object.keys(JSON.parse(localStorage.getItem('nhip-reminded')!))).toEqual(['b']);
  localStorage.setItem('nhip-reminded', '[hỏng');
  expect(nhan('c')).toEqual(['c']);
});

it('không lưu được thì vẫn báo', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('đầy');
  });
  expect(nhan('a')).toEqual(['a']);
});

it('có Web Locks thì nhận trong khóa; khóa hỏng thì vẫn báo đúng một lần', async () => {
  const request = vi.fn((_n: string, fn: () => void) => Promise.resolve(fn()));
  vi.stubGlobal('navigator', { locks: { request } });
  expect(nhan('a')).toEqual(['a']);
  expect(request).toHaveBeenCalledOnce();
  request.mockImplementation(() => Promise.reject(new Error('hỏng')));
  const then = vi.fn();
  giuNhac(['b'], then);
  await vi.waitFor(() => expect(then).toHaveBeenCalledWith(new Set(['b'])));
  expect(then).toHaveBeenCalledOnce();
});
