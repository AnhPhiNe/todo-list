import { act, renderHook } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { useAuth } from './auth';
import { useCoBang, useCoPhong } from './daMo';
import { usePhong } from './phong';
import { useXepHang } from './xepHang';

const vao = () => useAuth.setState({ user: { id: 'u1' } as User });
beforeEach(() => {
  localStorage.clear();
  useAuth.setState({ user: null });
  usePhong.setState({ tai: 'chua', gia: false });
  useXepHang.setState({ tai: 'chua', gia: false });
});
afterAll(() => useAuth.setState({ user: null }));

it('đã đăng nhập mà máy chủ chưa có bảng: lối vào không hiện ra lúc nào, kể cả lần mở sau', () => {
  vao();
  const p = renderHook(() => [useCoPhong(), useCoBang()]);
  expect(p.result.current).toEqual([false, false]);
  act(() => {
    usePhong.setState({ tai: 'chuaMo' });
    useXepHang.setState({ tai: 'chuaMo' });
  });
  expect(p.result.current).toEqual([false, false]);
  // đăng xuất, mở lại app, mất mạng: vẫn nhớ là chưa có
  act(() => {
    useAuth.setState({ user: null });
    usePhong.setState({ tai: 'chua' });
    useXepHang.setState({ tai: 'loi' });
  });
  expect(p.result.current).toEqual([false, false]);
});

it('máy chủ có bảng: hiện khi biết chắc, lần sau hiện ngay từ đầu', () => {
  vao();
  const p = renderHook(() => [useCoPhong(), useCoBang()]);
  act(() => {
    usePhong.setState({ tai: 'xong' });
    useXepHang.setState({ tai: 'xong' });
  });
  expect(p.result.current).toEqual([true, true]);
  act(() => {
    usePhong.setState({ tai: 'chua' });
    useXepHang.setState({ tai: 'chua' });
  });
  expect(p.result.current).toEqual([true, true]);
});

it('khách chưa đăng nhập vẫn thấy lối vào', () => {
  expect(renderHook(() => [useCoPhong(), useCoBang()]).result.current).toEqual([true, true]);
});
