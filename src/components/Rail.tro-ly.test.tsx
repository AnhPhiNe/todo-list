import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAssistant } from '../store/assistant';
import { Rail } from './Rail';

const Cho = () => <output data-testid="cho">{useLocation().pathname}</output>;
const mo = (tai: string) =>
  render(
    <MemoryRouter initialEntries={[tai]}>
      <Rail onSettings={() => undefined} />
      <Cho />
    </MemoryRouter>,
  );

describe('Thanh bên · Trợ lý Nhịp', () => {
  beforeEach(() => useAssistant.getState().setPanel(false));

  it('ở Hôm nay: mở khung chat cạnh hồ, không rời trang; bấm lần nữa thì đóng', () => {
    mo('/hom-nay');
    const link = screen.getByRole('link', { name: 'Trợ lý Nhịp' });
    fireEvent.click(link);
    expect(useAssistant.getState().panelOpen).toBe(true);
    expect(screen.getByTestId('cho')).toHaveTextContent('/hom-nay');
    fireEvent.click(link);
    expect(useAssistant.getState().panelOpen).toBe(false);
  });

  it('ở trang khác: mở trang Trợ lý', () => {
    mo('/hop-viec');
    fireEvent.click(screen.getByRole('link', { name: 'Trợ lý Nhịp' }));
    expect(screen.getByTestId('cho')).toHaveTextContent('/tro-ly');
    expect(useAssistant.getState().panelOpen).toBe(false);
  });
});
