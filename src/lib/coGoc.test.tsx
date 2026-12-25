import { renderHook } from '@testing-library/react';
import { useCoGoc } from './coGoc';

const css = import.meta.glob('../**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

it('bật tắt lớp trên thẻ html, rời trang thì gỡ', () => {
  const co = () => document.documentElement.classList.contains('thu');
  const { rerender, unmount } = renderHook(({ b }) => useCoGoc('thu', b), { initialProps: { b: false } });
  expect(co()).toBe(false);
  rerender({ b: true });
  expect(co()).toBe(true);
  unmount();
  expect(co()).toBe(false);
});

it('không có luật :has() gắn vào cả trang (mỗi lần thêm một phần tử là cả trang phải tính lại)', () => {
  expect(Object.keys(css).length).toBeGreaterThan(20);
  const xau = Object.entries(css).flatMap(([f, s]) => (s.replace(/\/\*[\s\S]*?\*\//g, '').match(/(?:body|html|:root)[^\s,{}>+~]*:has\([^{]*/g) ?? []).map((x) => `${f}: ${x}`));
  expect(xau).toEqual([]);
});
