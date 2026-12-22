import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from './Avatar';
import { DayMark } from './DayMark';
import { List, Row } from './List';
import { Panel } from './Panel';

describe('List / Row', () => {
  it('hàng bấm được là button hoặc a, kích hoạt bằng bàn phím; hàng tĩnh là li trơn', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <List aria-label="Danh sách">
        <Row onClick={onClick}>Một</Row>
        <Row href="/lich">Hai</Row>
        <Row>Ba</Row>
      </List>,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Một' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);
    await user.tab();
    expect(screen.getByRole('link', { name: 'Hai' })).toHaveAttribute('href', '/lich');
    expect(screen.getByRole('link', { name: 'Hai' })).toHaveFocus();
  });
});

describe('Panel, Avatar, DayMark', () => {
  it('Panel là khối kính, Avatar lấy chữ cái đầu, DayMark hiện số ngày', () => {
    render(
      <Panel data-testid="p">
        <Avatar name="an" />
        <DayMark>13</DayMark>
      </Panel>,
    );
    expect(screen.getByTestId('p')).toHaveClass('u-panel');
    expect(screen.getByText('A')).toHaveClass('u-avatar');
    expect(screen.getByText('13')).toHaveClass('u-daymark');
  });
});
