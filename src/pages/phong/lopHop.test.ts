import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/pages/phong/phong.css', 'utf8');
const lop = (chon: string) => Number(css.split(`${chon}{`)[1]?.match(/^z-index:(\d+)/)?.[1]);

it('hộp mở từ khung app nằm trên phòng học và nút loa, không mở ngầm bên dưới', () => {
  const loa = Number(readFileSync('src/components/am-thanh/am-thanh.css', 'utf8').match(/\.at-noi\{[^}]*z-index:(\d+)/)?.[1]);
  const nen = lop(':root body.nhip-phong .m-sheet-backdrop');
  const hop = lop(':root body.nhip-phong .m-sheet-surface');
  expect(nen).toBeGreaterThan(Math.max(70, loa));
  expect(hop).toBeGreaterThan(nen);
  // khung app là một lớp riêng nằm dưới phòng, nên hộp đăng nhập phải đặt thẳng vào trang
  expect(readFileSync('src/components/AuthModal.tsx', 'utf8')).toContain('document.body');
});
