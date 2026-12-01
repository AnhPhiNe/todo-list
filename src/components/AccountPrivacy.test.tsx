import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuth } from '../store/auth';
import { DeleteAccount, PrivacyNote, matchesDeleteWord } from './AccountPrivacy';

const api = vi.hoisted(() => ({
  deleteAccount: vi.fn(async (): Promise<{ ok: boolean; error?: string }> => ({ ok: true })),
  finishAccountDeletion: vi.fn(async (_id: string) => {}),
}));
vi.mock('../lib/agentClient', () => ({ deleteAccount: api.deleteAccount }));
vi.mock('../lib/cloudSync', () => ({ finishAccountDeletion: api.finishAccountDeletion }));

beforeEach(() => {
  api.deleteAccount.mockClear();
  api.finishAccountDeletion.mockClear();
  useAuth.setState({ user: { id: 'u1' } as User });
});
afterEach(() => {
  cleanup();
  useAuth.setState({ user: null });
});

it('chỉ hiện nút Xóa tài khoản khi đã đăng nhập', () => {
  useAuth.setState({ user: null });
  const { container } = render(<DeleteAccount />);
  expect(container).toBeEmptyDOMElement();
});

it('nhận XÓA không phân biệt hoa thường và dấu cách thừa', () => {
  expect(matchesDeleteWord('XÓA')).toBe(true);
  expect(matchesDeleteWord(' xóa ')).toBe(true);
  expect(matchesDeleteWord('XOA')).toBe(false);
  expect(matchesDeleteWord('')).toBe(false);
});

it('chỉ cho xóa khi gõ đúng chữ XÓA, rồi đăng xuất và dọn dữ liệu trên máy', async () => {
  const done = vi.fn();
  render(<DeleteAccount onDone={done} />);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa tài khoản…' }));
  const confirm = screen.getByRole('button', { name: 'Xóa vĩnh viễn' });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Gõ XÓA để xác nhận/), { target: { value: 'XOA' } });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Gõ XÓA để xác nhận/), { target: { value: 'XÓA' } });
  fireEvent.click(confirm);
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  expect(api.deleteAccount).toHaveBeenCalledOnce();
  expect(api.finishAccountDeletion).toHaveBeenCalledWith('u1');
});

it('máy chủ từ chối thì giữ nguyên tài khoản và dữ liệu, báo lỗi', async () => {
  api.deleteAccount.mockResolvedValueOnce({ ok: false, error: 'Chưa xóa được tài khoản.' });
  render(<DeleteAccount />);
  fireEvent.click(screen.getByRole('button', { name: 'Xóa tài khoản…' }));
  fireEvent.change(screen.getByLabelText(/Gõ XÓA để xác nhận/), { target: { value: 'XÓA' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xóa vĩnh viễn' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa xóa được tài khoản.');
  expect(api.finishAccountDeletion).not.toHaveBeenCalled();
});

it('đoạn Quyền riêng tư nói rõ dữ liệu nào lên đám mây', () => {
  render(<PrivacyNote />);
  const note = screen.getByLabelText('Quyền riêng tư');
  expect(note).toHaveTextContent('chưa được mã hóa đầu-cuối');
  expect(note).toHaveTextContent('Nhật ký không được gửi cho Trợ lý AI');
  expect(note).toHaveTextContent('thông tin liên hệ');
  expect(note).toHaveTextContent('mã băm một chiều');
  expect(note).toHaveTextContent('lượt dùng thử');
});
