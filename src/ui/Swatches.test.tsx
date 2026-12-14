import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../lib/palette';
import { Swatches } from './Swatches';

function Demo() {
  const [v, setV] = useState<string | undefined>(PALETTE[2].hex);
  return <Swatches aria-label="Màu" value={v} onChange={setV} />;
}

describe('Swatches', () => {
  it('radiogroup 6 ô, ô đang chọn có aria-checked và dấu ✓', () => {
    const { container } = render(<Demo />);
    expect(screen.getByRole('radiogroup', { name: 'Màu' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByRole('radio', { name: 'Nắng' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Hồng' })).toHaveAttribute('aria-checked', 'false');
    expect(container.querySelectorAll('.u-sw-ck')).toHaveLength(1);
  });

  it('mũi tên đổi ô và Tab chỉ dừng ở ô đang chọn', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.tab();
    expect(screen.getByRole('radio', { name: 'Nắng' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Đào' })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Đào' })).toHaveAttribute('aria-checked', 'true');
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});
