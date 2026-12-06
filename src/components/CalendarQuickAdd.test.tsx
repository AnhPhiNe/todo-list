import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Label } from '../store/types';
import { CalendarQuickAdd } from './CalendarQuickAdd';

const labels: Label[] = [
  { id: 'canhan', name: 'Cá nhân', color: '#f9c' },
  { id: 'hoctap', name: 'Học tập', color: '#9cf' },
];
const slot = { date: '2026-12-06', start: 540, duration: 30 };

describe('CalendarQuickAdd', () => {
  it('thời lượng ngoài bộ chip thì "Khác" sáng và hiện ô nhập', async () => {
    const user = userEvent.setup();
    render(<CalendarQuickAdd slot={{ ...slot, duration: 50 }} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Khác' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Thời lượng (phút)')).toHaveValue(50);
    await user.click(screen.getByRole('button', { name: '30p' }));
    expect(screen.getByRole('button', { name: '30p' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('chọn nhãn bằng chip và tóm tắt Tùy chọn lịch', async () => {
    const user = userEvent.setup();
    render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    await user.click(screen.getByText('Tùy chọn lịch'));
    await user.click(screen.getByRole('button', { name: 'Học tập' }));
    expect(screen.getByRole('button', { name: 'Học tập' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Học tập · Không lặp/)).toBeInTheDocument();
  });

  it('chạm ra ngoài giữ bản nháp, Hủy thì bỏ', async () => {
    const user = userEvent.setup();
    const first = render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    await user.type(screen.getByLabelText('Tên việc mới'), 'Họp nhóm');
    first.unmount(); // đóng bằng cách chạm nền hoặc Esc
    const second = render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Tên việc mới')).toHaveValue('Họp nhóm');
    expect(screen.getByRole('status')).toHaveTextContent('khôi phục');
    await user.click(screen.getByRole('button', { name: 'Hủy' }));
    second.unmount();
    render(<CalendarQuickAdd slot={slot} labels={labels} variant="dialog" onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Tên việc mới')).toHaveValue('');
  });
});
