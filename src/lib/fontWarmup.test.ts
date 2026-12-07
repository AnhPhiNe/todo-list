import { describe, expect, it } from 'vitest';
import { fontQueries } from './fontWarmup';

describe('fontQueries', () => {
  it('mỗi mặt chữ một lần, bỏ ngoặc tên họ, lấy độ đậm đầu của dải', () => {
    const faces = [
      { family: '"Be Vietnam Pro"', style: 'normal', weight: '400' },
      { family: '"Be Vietnam Pro"', style: 'normal', weight: '400' },
      { family: 'Newsreader', style: 'italic', weight: '300 700' },
      { family: "'Inter'", style: '', weight: '' },
    ];
    expect(fontQueries(faces)).toEqual([
      'normal 400 16px "Be Vietnam Pro"',
      'italic 300 16px "Newsreader"',
      'normal 400 16px "Inter"',
    ]);
  });
});
