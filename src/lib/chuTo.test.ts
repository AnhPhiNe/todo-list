import { describe, expect, it } from 'vitest';
import { mucChu } from './chuTo';

describe('mức phóng chữ của máy', () => {
  it('chỉ tính khi máy phóng chữ thật', () => {
    expect([mucChu(600, 600), mucChu(601, 600), mucChu(780, 600), mucChu(540, 600), mucChu(0, 600), mucChu(600, 0)]).toEqual([1, 1, 1.3, 1, 1, 1]);
  });
});
