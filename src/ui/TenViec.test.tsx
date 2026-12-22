import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TenViec } from './TenViec';

const rong = (scroll: number, client: number) => {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scroll);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(client);
};
afterEach(() => vi.restoreAllMocks());

it('tên bị cắt: chạm hoặc Enter để xem đủ, chạm lại thì gọn', () => {
  rong(300, 200);
  render(<TenViec ten="Gửi email cho thầy hướng dẫn về đề cương" />);
  const nut = screen.getByRole('button', { name: 'Gửi email cho thầy hướng dẫn về đề cương' });
  expect(nut).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(nut);
  expect(nut).toHaveAttribute('aria-expanded', 'true');
  fireEvent.keyDown(nut, { key: 'Enter' });
  expect(nut).toHaveAttribute('aria-expanded', 'false');
});

it('tên vừa chỗ thì không phải nút', () => {
  rong(200, 200);
  render(<TenViec ten="Đi chợ" />);
  expect(screen.queryByRole('button')).toBeNull();
});
