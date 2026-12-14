import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Sheet } from './Sheet';

describe('Sheet (desktop)', () => {
  it('là hộp thoại có tên, focus vào trong, Esc đóng, chân hộp hiện nút chính', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <Sheet open onClose={onClose} title="Mục tiêu mới" footer={<Button>Tạo mục tiêu</Button>}>
        <input aria-label="Tên" />
      </Sheet>,
    );
    const dlg = screen.getByRole('dialog', { name: 'Mục tiêu mới' });
    expect(dlg).toHaveAttribute('aria-modal', 'true');
    expect(dlg.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('button', { name: 'Tạo mục tiêu' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('không vẽ gì khi đóng', () => {
    render(<Sheet open={false} onClose={() => undefined} title="X">y</Sheet>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Tab không thoát khỏi hộp thoại', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button>ngoài</button>
        <Sheet open onClose={() => undefined} title="Hộp" footer={<Button>OK</Button>}>
          <input aria-label="Ô" />
        </Sheet>
      </>,
    );
    const dlg = screen.getByRole('dialog');
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dlg.contains(document.activeElement)).toBe(true);
    }
  });
});
