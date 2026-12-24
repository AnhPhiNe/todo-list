import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { bietMeo, MeoNho } from './MeoNho';

describe('MeoNho', () => {
  beforeEach(() => localStorage.clear());

  it('bấm Đã hiểu thì mất và lần sau không hiện lại', () => {
    const { unmount } = render(<MeoNho id="hop-viec-vuot">Vuốt sang phải</MeoNho>);
    fireEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }));
    expect(screen.queryByRole('note')).toBeNull();
    unmount();
    render(<MeoNho id="hop-viec-vuot">Vuốt sang phải</MeoNho>);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('tự làm được thao tác thì mẹo tự mất', () => {
    render(<MeoNho id="lich-keo">Chạm rồi kéo</MeoNho>);
    expect(screen.getByRole('note')).toBeTruthy();
    act(() => bietMeo('lich-keo'));
    expect(screen.queryByRole('note')).toBeNull();
  });
});
