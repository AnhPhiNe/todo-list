import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { AccountMenu, accountSubline } from './AccountMenu';
import { Rail } from './Rail';

const USER = { id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' } as User;
const profile = (over = {}) => ({ displayName: 'Minh Anh', avatarUrl: null, plan: 'free' as const, aiCredits: 5, aiUsed: 3, aiPaidCredits: 60, ...over });

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}
function setup(onSettings = vi.fn()) {
  render(
    <MemoryRouter initialEntries={['/hop-viec']}>
      <Routes>
        <Route path="*" element={<><AccountMenu onSettings={onSettings} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
  return onSettings;
}

beforeEach(() => {
  useAuth.setState({ user: USER, profile: profile(), syncState: 'synced', feedbackModalOpen: false, feedbackPurpose: 'general', authModalOpen: false });
});
afterEach(() => useAuth.setState({ user: null, profile: null }));

describe('Thẻ tài khoản ở thanh bên', () => {
  it('một hàng: tên và dòng phụ số lượt AI', () => {
    setup();
    const btn = screen.getByRole('button', { name: /Tài khoản Minh Anh/ });
    expect(btn).toHaveTextContent('Minh Anh');
    expect(btn).toHaveTextContent('Còn 62 lượt AI');
    expect(btn).toHaveAttribute('aria-haspopup', 'menu');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  it('dòng phụ: Không giới hạn khi miễn lượt hoặc Pro, trạng thái đồng bộ khi có sự cố', () => {
    expect(accountSubline(profile({ aiTrialExempt: true }), 'synced')).toBe('Không giới hạn');
    expect(accountSubline(profile({ plan: 'pro' }), 'synced')).toBe('Không giới hạn');
    expect(accountSubline(profile(), 'error')).toBe('Đồng bộ tạm gián đoạn');
    expect(accountSubline(null, 'idle')).toBe('Chờ đồng bộ');
  });

  it('bấm mở menu có đủ mục, Esc đóng và trả tiêu điểm về nút', () => {
    setup();
    const btn = screen.getByRole('button', { name: /Tài khoản Minh Anh/ });
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    const items = screen.getAllByRole('menuitem').map((e) => e.textContent);
    expect(items).toEqual(['Gói và lượt62 lượt', 'Bật tiếng sóng', 'Cài đặt', 'Góp ý', 'Hỗ trợ, báo lỗi gấp', 'Đăng xuất']);
    expect(screen.getByRole('menuitem', { name: /Gói và lượt/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(btn).toHaveFocus();
    expect(btn).toHaveAttribute('aria-expanded', 'false');
  });

  it('mũi tên di chuyển giữa các mục, vòng lại ở hai đầu', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Tài khoản Minh Anh/ }));
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: 'Bật tiếng sóng' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Đăng xuất' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(screen.getByRole('menuitem', { name: /Gói và lượt/ })).toHaveFocus();
  });

  it('mục Gói và lượt điều hướng tới /goi và đóng menu', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Tài khoản Minh Anh/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Gói và lượt/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/goi');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('Cài đặt, Góp ý và Báo lỗi gấp gọi đúng hành động', () => {
    const onSettings = setup();
    const open = () => fireEvent.click(screen.getByRole('button', { name: /Tài khoản Minh Anh/ }));
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cài đặt' }));
    expect(onSettings).toHaveBeenCalled();
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Góp ý' }));
    expect(useAuth.getState()).toMatchObject({ feedbackModalOpen: true, feedbackPurpose: 'general' });
    open();
    fireEvent.click(screen.getByRole('menuitem', { name: /báo lỗi gấp/ }));
    expect(useAuth.getState().feedbackPurpose).toBe('urgent-bug');
  });

  it('bấm ra ngoài thì đóng menu', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Tài khoản Minh Anh/ }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('chưa đăng nhập: hàng Đăng nhập, menu chỉ có Tiếng sóng, Cài đặt và Góp ý', () => {
    useAuth.setState({ user: null, profile: null });
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/ }));
    expect(useAuth.getState().authModalOpen).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /menu Cài đặt và Góp ý/ }));
    expect(screen.getAllByRole('menuitem').map((e) => e.textContent)).toEqual(['Bật tiếng sóng', 'Cài đặt', 'Góp ý']);
  });

  it('Bật tiếng sóng nằm trong menu; trình duyệt không mở được âm thanh thì báo bằng toast', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Tài khoản Minh Anh/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Bật tiếng sóng' }));
    // jsdom không có AudioContext
    await waitFor(() => expect(useStore.getState().toast?.message).toMatch(/Không bật được tiếng sóng/));
  });

  it('thanh bên không còn chip lượt, nút Cài đặt và Góp ý rời nhau', () => {
    render(<MemoryRouter><Rail onAsk={() => {}} onSettings={() => {}} /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: /Gói và lượt/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Góp ý' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cài đặt' })).toBeNull();
  });
});
