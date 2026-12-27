import { renderHook, act } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const dungCanh = vi.fn();
vi.mock('./canh', () => ({ dungCanh: (...a: unknown[]) => dungCanh(...a) }));
const canh = () => ({ T: { bo: false }, san: async () => undefined, huy: vi.fn() });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  dungCanh.mockReset();
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.stubGlobal('DecompressionStream', class {});
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const cho = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('tải hụt một lần thì thử lại, không rơi về phòng cũ', async () => {
  const { muon, useCoBa } = await import('./kho');
  dungCanh.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(canh());
  const { result } = renderHook(() => useCoBa());
  const co = vi.fn();
  muon(co);
  await cho(1000);
  expect(co).toHaveBeenCalledTimes(1);
  expect(result.current).toBe(true);
});

it('tải hỏng hẳn thì dùng hình cũ, mở lại sau một lúc thì thử tiếp', async () => {
  const { muon, useCoBa } = await import('./kho');
  dungCanh.mockRejectedValue(new TypeError('Failed to fetch'));
  const { result } = renderHook(() => useCoBa());
  muon(vi.fn());
  await cho(4000);
  expect(result.current).toBe(false);
  expect(renderHook(() => useCoBa()).result.current).toBe(false);
  await cho(21_000);
  expect(result.current).toBe(false); // đang xem thì không đổi giữa chừng
  expect(renderHook(() => useCoBa()).result.current).toBe(true);
});

it('trong phòng chậm thì hình nhỏ vẫn là thư viện', async () => {
  const { baoHong, useCoBa } = await import('./kho');
  act(() => baoHong('cham'));
  expect(renderHook(() => useCoBa()).result.current).toBe(true);
  expect(renderHook(() => useCoBa(true)).result.current).toBe(false);
});

it('máy không có WebGL thì dùng hình cũ luôn, không thử lại', async () => {
  const { muon, useCoBa } = await import('./kho');
  dungCanh.mockRejectedValue(new Error('Error creating WebGL context.'));
  muon(vi.fn());
  await cho(100);
  expect(dungCanh).toHaveBeenCalledTimes(1);
  await cho(600_000);
  expect(renderHook(() => useCoBa()).result.current).toBe(false);
});
