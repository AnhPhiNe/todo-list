import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRun } from '../../lib/focus';
import { phongGia } from '../../lib/phongGia';
import { loadRun, saveRun } from '../../store/focus';
import { datMayPhong, layLinkCho, quenPhong, usePhong, vaoPhong } from '../../store/phong';
import { capNhatMo, useMo } from '../../store/phongMo';
import { useStore } from '../../store/store';
import { PhongPage } from './PhongPage';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

const mo = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/phong" element={<PhongPage />} />
        <Route path="/phong/:code" element={<PhongPage />} />
        <Route path="/tap-trung" element={<p>Trang Tập trung</p>} />
      </Routes>
    </MemoryRouter>,
  );
function may(soMo: number | null) {
  const m = phongGia(4, soMo);
  const goi = vi.spyOn(m, 'goi');
  datMayPhong(m);
  return { m, dem: (ham: string) => goi.mock.calls.filter(([h]) => h === ham) };
}
const hoc = () => startRun({ phase: 'work', minutes: 25, title: 'Ôn chương 3 bí mật', labelId: 'canhan', work: 25, brk: 5 }, Date.now());

describe('phòng mở', () => {
  beforeEach(() => {
    localStorage.clear();
    saveRun(null);
    datMayPhong(null);
    quenPhong();
    useStore.setState({ toast: null });
  });
  afterEach(cleanup);

  it('Vào học ngay: có chỗ, thấy tên app đặt, học rồi ra thì trả chỗ còn đồng hồ vẫn chạy', async () => {
    const { dem } = may(5);
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: /Vào học ngay.*4 người đang học/ }));
    expect(await screen.findByRole('heading', { name: 'Học cùng mọi người' })).toBeInTheDocument();
    expect(screen.getByText('4 trong 6 người đang học')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bạn, chưa học' }));
    expect(await screen.findByRole('dialog', { name: 'Thuyền Xanh (bạn)' })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /Mời/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(useMo.getState().phong?.members.find((m) => m.me)?.state).toBe('study'));
    fireEvent.click(screen.getByRole('button', { name: 'Nhìn cả phòng' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ra ngoài' }));
    await waitFor(() => expect(dem('open_room_leave')).toHaveLength(1));
    expect(screen.getByText('Trang Tập trung')).toBeInTheDocument();
    expect(loadRun()?.work).toBe(25);
    expect(useMo.getState().phong).toBeNull();
  });

  it('không gửi tên việc, tên mình hay số phút', async () => {
    const { dem } = may(2);
    saveRun(hoc());
    mo('/phong/mo');
    await waitFor(() => expect(dem('open_room_status')).toHaveLength(1));
    expect(Object.keys(dem('open_room_status')[0][1]!).sort()).toEqual(['p_ends_at', 'p_rank', 'p_session_at', 'p_stars', 'p_state']);
    expect(dem('open_room_join')[0][1]).toBeUndefined();
  });

  it('vắng người, ít người thì không khoe con số', async () => {
    may(0);
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: /Vào học ngay.*Ngồi cùng/ }));
    expect(await screen.findByText('Bạn là người đầu tiên lúc này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mời bạn/ })).toBeNull();
  });

  it('cổ vũ người lạ; được cổ vũ thì chỉ biết số người', async () => {
    const { m } = may(4);
    saveRun(hoc());
    mo('/phong/mo');
    fireEvent.click(await screen.findByRole('button', { name: /Trăng Nhỏ/ }));
    expect(screen.queryByText('Tuần này')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Cố lên!' }));
    await waitFor(() => expect(useMo.getState().phong?.members.find((x) => x.name === 'Trăng Nhỏ')?.cheered).toBe(true));
    act(() => m.coVuMo());
    await waitFor(() => expect(useMo.getState()).toMatchObject({ sang: 1, phong: { soCoVu: 1, cheers: [] } }));
  });

  it('mất chỗ vì đóng app lâu thì tự vào lại; mất mạng thì vẫn thấy phòng', async () => {
    const { m, dem } = may(3);
    mo('/phong/mo');
    await screen.findByRole('heading', { name: 'Học cùng mọi người' });
    m.matCho();
    await act(() => capNhatMo());
    expect(dem('open_room_join')).toHaveLength(2);
    expect(useMo.getState().phong).not.toBeNull();
    m.mang = false;
    await act(() => capNhatMo());
    expect(screen.getByText('Mất mạng.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Học cùng mọi người' })).toBeInTheDocument();
    m.mang = true;
    await act(() => capNhatMo());
    expect(screen.queryByText('Mất mạng.')).toBeNull();
  });

  it('từ phòng bạn bè sang phòng mở thì chỗ trong phòng bạn bè vẫn giữ', async () => {
    const { dem } = may(3);
    await vaoPhong('ab12cd34ef56', 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Ra ngoài' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sang học cùng mọi người' }));
    expect(await screen.findByRole('heading', { name: 'Học cùng mọi người' })).toBeInTheDocument();
    expect(usePhong.getState().phong?.name).toBe('Ôn thi cuối kỳ');
    expect(dem('study_room_leave')).toHaveLength(0);
  });

  it('máy chủ chưa bật thì không hiện nút, vào thẳng phần tạo phòng', async () => {
    may(null);
    const a = mo('/phong');
    expect(await screen.findByRole('dialog', { name: 'Tạo phòng học' })).toBeInTheDocument();
    a.unmount();
    mo('/phong/mo');
    expect(await screen.findByRole('dialog', { name: 'Phần này chưa mở' })).toBeInTheDocument();
  });

  it('chưa đăng nhập: đăng nhập xong vào thẳng phòng mở', async () => {
    mo('/phong/mo');
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng nhập' }));
    expect(layLinkCho()).toBe('mo');
  });
});
