import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { GopYPage } from './GopYPage';
import { UPDATES, hasUnseenUpdate, coTinMoi, markUpdatesSeen } from '../lib/updates';
import { isFresh, type MyFeedback } from '../lib/feedbackInbox';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';

const renderPage = (path = '/gop-y') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <GopYPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ user: null });
  useStore.setState({ toast: null });
});

describe('Trang Góp ý', () => {
  it('khách: gửi được góp ý (lưu trên máy khi chưa gắn Supabase), xóa ô viết và cảm ơn', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Góp ý' })).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Viết vài chữ để gửi' });
    fireEvent.click(send);
    expect(document.getElementById('gy-msg')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: /Báo lỗi/ }));
    expect(screen.getByLabelText('Lỗi bạn gặp')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Lỗi bạn gặp'), { target: { value: 'Nút Xếp lịch không bấm được' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ổn' }));
    fireEvent.click(send);
    await waitFor(() => expect(useStore.getState().toast?.message).toMatch(/góp ý/));
    expect(screen.getByLabelText('Lỗi bạn gặp')).toHaveValue('');
    const saved = JSON.parse(localStorage.getItem('nhip-local-feedback') || '[]');
    expect(saved[0]).toMatchObject({ kind: 'bug', mood: 3, message: 'Nút Xếp lịch không bấm được' });
  });

  it('khách không thấy nút thêm ảnh mà có ô liên hệ', () => {
    renderPage();
    expect(screen.queryByRole('button', { name: /Thêm ảnh/ })).toBeNull();
    expect(screen.getByLabelText('Liên hệ (không bắt buộc)')).toBeInTheDocument();
  });

  it('dòng "Mới" mở hộp thoại cập nhật; đóng thì tắt chấm báo', () => {
    renderPage();
    expect(hasUnseenUpdate()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Nhịp vừa cập nhật: / }));
    const dlg = screen.getByRole('dialog', { name: 'Nhịp vừa cập nhật' });
    expect(within(dlg).getAllByRole('listitem')).toHaveLength(UPDATES.length);
    fireEvent.click(within(dlg).getByRole('button', { name: 'Đóng' }));
    expect(hasUnseenUpdate()).toBe(false);
    expect(screen.queryByRole('dialog', { name: 'Nhịp vừa cập nhật' })).toBeNull();
  });

  it('đường dẫn ?moi=1 mở sẵn hộp thoại cập nhật', () => {
    renderPage('/gop-y?moi=1');
    expect(screen.getByRole('dialog', { name: 'Nhịp vừa cập nhật' })).toBeInTheDocument();
  });
});

describe('Thông báo bản mới và góp ý vừa đổi', () => {
  it('nút Có gì mới ở Hôm nay: người chưa qua màn chào không thấy; người cũ thấy tới khi xem', () => {
    localStorage.clear();
    expect(coTinMoi()).toBe(false);
    localStorage.setItem('nhip-welcomed', '1');
    expect(coTinMoi()).toBe(true);
    markUpdatesSeen();
    expect(coTinMoi()).toBe(false);
  });

  it('góp ý chỉ là "mới" khi đổi sau lần gửi và sau lần xem trước', () => {
    const f: MyFeedback = { id: 1, kind: 'idea', mood: null, message: 'x', created_at: '2026-12-10T00:00:00Z', status: 'done', reply: 'ok', replied_at: '2026-12-12T00:00:00Z', image_path: null, updated_at: '2026-12-12T00:00:00Z' };
    expect(isFresh(f, '')).toBe(true);
    expect(isFresh(f, '2026-12-13T00:00:00Z')).toBe(false);
    expect(isFresh({ ...f, updated_at: f.created_at }, '')).toBe(false);
  });
});
