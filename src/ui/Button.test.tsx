import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { IconButton } from './IconButton';

describe('Button', () => {
  it('kích hoạt bằng chuột, Enter và Space; nhận focus bằng Tab', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Thêm việc</Button>);
    await user.tab();
    const btn = screen.getByRole('button', { name: 'Thêm việc' });
    expect(btn).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it('có ba biến thể và biểu tượng đứng trước chữ', () => {
    render(
      <>
        <Button variant="primary" icon="plus">A</Button>
        <Button variant="text">B</Button>
        <Button variant="quiet">C</Button>
      </>,
    );
    const a = screen.getByRole('button', { name: 'A' });
    expect(a).toHaveClass('u-btn--primary');
    expect(a.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(screen.getByRole('button', { name: 'B' })).toHaveClass('u-btn--text');
    expect(screen.getByRole('button', { name: 'C' })).toHaveClass('u-btn--quiet');
  });

  it('đang chạy: khóa nút, đổi chữ mà không bỏ chữ cũ để giữ bề rộng', () => {
    const { rerender } = render(<Button chuDang="Đang lưu…">Lưu</Button>);
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeEnabled();
    rerender(<Button dang chuDang="Đang lưu…">Lưu</Button>);
    expect(screen.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled();
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
  });

  it('disabled thì không kích hoạt', async () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Lưu</Button>);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Lưu' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('IconButton', () => {
  it('có tên truy cập từ aria-label và kích hoạt bằng bàn phím', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<IconButton icon="x" aria-label="Đóng" onClick={onClick} />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Đóng' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

/** Độ tương phản WCAG giữa hai màu #rrggbb. */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('chữ trên nút chính đạt tương phản ≥ 4.5 ở cả 5 cảnh', () => {
  const css = readFileSync('src/styles/canh.css', 'utf8');
  for (const canh of ['dawn', 'day', 'sunset', 'rain', 'night']) {
    it(canh, () => {
      const line = css.split('\n').find((l) => l.startsWith(`:root[data-canh=${canh}]`) || (canh === 'sunset' && l.startsWith(':root,:root[data-canh=sunset]')))!;
      const acc = /--acc:(#[0-9a-f]{6})/.exec(line)![1];
      const ink = /--accInk:(#[0-9a-f]{6})/.exec(line)![1];
      expect(contrast(acc, ink)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
