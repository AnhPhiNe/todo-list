import { greetFor } from './greeting';

it('lời chào theo giờ', () => {
  expect(greetFor(120)).toBe('Đêm khuya rồi');
  expect(greetFor(6 * 60)).toBe('Bình minh an lành');
  expect(greetFor(10 * 60)).toBe('Chào buổi sáng');
  expect(greetFor(12 * 60)).toBe('Chào buổi trưa');
  expect(greetFor(15 * 60)).toBe('Chiều tốt lành');
  expect(greetFor(18 * 60)).toBe('Hoàng hôn dịu êm');
  expect(greetFor(20 * 60)).toBe('Buổi tối an lành');
  expect(greetFor(23 * 60 + 48)).toBe('Đêm khuya rồi');
});
