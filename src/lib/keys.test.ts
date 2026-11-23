import { isRealEnter } from './keys';

const ev = (key: string, isComposing = false, keyCode = 13) => ({ key, nativeEvent: { isComposing, keyCode } }) as unknown as Parameters<typeof isRealEnter>[0];

describe('phím Enter và bộ gõ', () => {
  it('Enter thường là Enter thật', () => expect(isRealEnter(ev('Enter'))).toBe(true));
  it('Enter đang chốt chữ của bộ gõ thì bỏ qua', () => {
    expect(isRealEnter(ev('Enter', true))).toBe(false);
    expect(isRealEnter(ev('Enter', false, 229))).toBe(false);
  });
  it('phím khác không phải Enter', () => expect(isRealEnter(ev('a'))).toBe(false));
});
