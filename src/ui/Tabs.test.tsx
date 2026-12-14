import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Tabs } from './Tabs';

const ITEMS = [
  { key: 'a', label: 'Đang chờ', count: 8 },
  { key: 'b', label: 'Để sau', count: 6 },
  { key: 'c', label: 'Đã xong' },
] as const;

function Demo() {
  const [v, setV] = useState<'a' | 'b' | 'c'>('a');
  return <Tabs aria-label="Bộ lọc" items={ITEMS} value={v} onChange={setV} />;
}

describe('Tabs', () => {
  it('role tablist/tab, aria-selected đúng mục và số đếm mờ', () => {
    render(<Demo />);
    expect(screen.getByRole('tablist', { name: 'Bộ lọc' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Đang chờ/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Để sau/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /Đang chờ/ })).toHaveTextContent('8');
  });

  it('chỉ một điểm dừng Tab; mũi tên chuyển mục, chuyển cả focus và vòng tròn', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    await user.tab();
    expect(screen.getByRole('tab', { name: /Đang chờ/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Để sau/ })).toHaveFocus();
    expect(screen.getByRole('tab', { name: /Để sau/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Đang chờ/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: /Đã xong/ })).toHaveAttribute('aria-selected', 'true');
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('bấm chuột đổi mục', async () => {
    render(<Demo />);
    await userEvent.setup().click(screen.getByRole('tab', { name: /Đã xong/ }));
    expect(screen.getByRole('tab', { name: /Đã xong/ })).toHaveAttribute('aria-selected', 'true');
  });
});
