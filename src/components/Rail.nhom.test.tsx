import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { Rail } from './Rail';
import { RAIL_GROUPS, ROUTES } from './routes';

it('thanh bên có đủ mọi trang, mỗi trang nằm đúng một nhóm', () => {
  const keys = RAIL_GROUPS.flatMap((g) => g.keys);
  expect([...keys].sort()).toEqual(ROUTES.map((r) => r.key).sort());
});

it('nhóm có tên; Trợ lý Nhịp nằm trong nhóm việc hằng ngày', () => {
  render(
    <MemoryRouter initialEntries={['/hom-nay']}>
      <Rail onSettings={() => undefined} />
    </MemoryRouter>,
  );
  expect(within(screen.getByRole('group', { name: 'Hằng ngày' })).getByRole('link', { name: 'Trợ lý Nhịp' })).toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'Học tập' })).getByRole('link', { name: 'Tập trung' })).toBeInTheDocument();
  expect(within(screen.getByRole('group', { name: 'Tiến bộ' })).getAllByRole('link')).toHaveLength(4);
});
