import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useStore } from '../store/store';
import { LichPage } from './LichPage';

class RO {
  observe() {}
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', RO);
  useStore.getState().resetDemo();
});
afterEach(() => vi.unstubAllGlobals());

describe('Lịch: tiêu đề ngày trong tuần', () => {
  it('là nút có tên, focus được bằng Tab và mở xem Ngày bằng Enter hoặc Space', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <LichPage />
      </MemoryRouter>,
    );
    const heads = screen.getAllByRole('button', { name: /^Xem ngày / });
    expect(heads).toHaveLength(7);
    expect(heads.every((h) => h.tagName === 'BUTTON' && h.tabIndex >= 0)).toBe(true);
    expect(screen.queryByRole('region', { name: 'Ngày' })).toBeNull();

    heads[2]!.focus();
    expect(heads[2]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'Ngày' })).toBeInTheDocument();
  });

  it('Space cũng mở xem Ngày', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/lich']}>
        <LichPage />
      </MemoryRouter>,
    );
    const head = screen.getAllByRole('button', { name: /^Xem ngày / })[4]!;
    head.focus();
    await user.keyboard(' ');
    expect(screen.getByRole('region', { name: 'Ngày' })).toBeInTheDocument();
  });
});
