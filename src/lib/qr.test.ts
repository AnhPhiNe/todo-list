import { describe, expect, it } from 'vitest';
import { QR_CO, duongQr, maQr } from './qr';

describe('mã QR link mời', () => {
  it('đủ ba góc, có đường SVG, quá dài thì không vẽ', () => {
    const o = maQr('https://nhip.io.vn/phong/0123456789ab')!;
    expect(o).toHaveLength(QR_CO);
    for (const [y, x] of [[0, 0], [0, QR_CO - 7], [QR_CO - 7, 0]]) expect(o[y][x] && o[y + 3][x + 3] && !o[y + 1][x + 1]).toBe(true);
    expect(duongQr(o)).toContain('M0 0h1v1h-1z');
    expect(maQr('x'.repeat(79))).toBeNull();
  });
});
