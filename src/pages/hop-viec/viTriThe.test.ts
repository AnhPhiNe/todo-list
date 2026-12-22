import { describe, expect, it } from 'vitest';
import { viTriThe } from './viTriThe';

describe('viTriThe', () => {
  const { innerWidth: w, innerHeight: h } = window;
  it('giữa màn hình: nằm bên phải, dưới con trỏ', () => expect(viTriThe({ x: 100, y: 100 })).toEqual({ left: 112, top: 112 }));
  it('sát góc phải dưới: lật sang trái và lên trên', () => expect(viTriThe({ x: w - 40, y: h - 20 })).toEqual({ right: 52, bottom: 32 }));
});
