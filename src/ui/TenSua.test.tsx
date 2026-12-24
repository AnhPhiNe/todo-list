import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Sheet } from './Sheet';

describe('Đổi tên ngay trên đầu bảng', () => {
  const dung = () => {
    const luu = vi.fn();
    const dong = vi.fn();
    render(<Sheet open onClose={dong} title="Đọc sách" onDoiTen={luu}>nội dung</Sheet>);
    fireEvent.click(screen.getByRole('button', { name: 'Đọc sách, chạm để đổi tên' }));
    return { luu, dong, o: screen.getByRole('textbox', { name: 'Tên việc' }) };
  };
  it('Enter thì lưu tên đã gọn', () => {
    const { luu, o } = dung();
    fireEvent.change(o, { target: { value: '  Đọc   báo ' } });
    fireEvent.keyDown(o, { key: 'Enter' });
    expect(luu).toHaveBeenCalledWith('Đọc báo');
  });
  it('Esc chỉ bỏ sửa, bảng vẫn mở; để trống thì giữ tên cũ', () => {
    const { luu, dong, o } = dung();
    fireEvent.change(o, { target: { value: 'Khác' } });
    fireEvent.keyDown(o, { key: 'Escape' });
    expect(dong).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đọc sách, chạm để đổi tên' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Tên việc' }), { target: { value: '  ' } });
    fireEvent.blur(screen.getByRole('textbox', { name: 'Tên việc' }));
    expect(luu).not.toHaveBeenCalled();
  });
});
