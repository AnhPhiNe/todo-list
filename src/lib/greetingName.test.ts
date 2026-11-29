import { describe, expect, it } from 'vitest';
import { greetingName } from './greetingName';

describe('greetingName', () => {
  it('ưu tiên tên tự đặt', () => {
    expect(greetingName({ displayName: '  Bé Na ' }, { displayName: 'Nguyễn Văn An' })).toBe('Bé Na');
  });
  it('tên Việt có dấu lấy chữ cuối', () => {
    expect(greetingName({}, { displayName: 'Nguyễn Văn An' })).toBe('An');
  });
  it('tên Latinh không dấu hai chữ lấy chữ đầu', () => {
    expect(greetingName({}, { displayName: 'An Nguyen' })).toBe('An');
  });
  it('một chữ thì giữ nguyên', () => {
    expect(greetingName({}, { displayName: 'Linh' })).toBe('Linh');
  });
  it('rỗng hoặc không có hồ sơ thì là bạn', () => {
    expect(greetingName({}, null)).toBe('bạn');
    expect(greetingName(undefined, { displayName: '   ' })).toBe('bạn');
    expect(greetingName({ displayName: '  ' }, { displayName: null })).toBe('bạn');
  });
  it('cắt tên dài ở 20 ký tự', () => {
    expect(greetingName({ displayName: 'a'.repeat(30) }, null)).toHaveLength(20);
  });
});

it('tên Việt không dấu vẫn lấy tên gọi ở cuối', () => {
  expect(greetingName(undefined, { displayName: 'Nguyen Van An' })).toBe('An');
  expect(greetingName(undefined, { displayName: 'Tran Minh' })).toBe('Minh');
  expect(greetingName(undefined, { displayName: 'John Smith' })).toBe('John');
});
