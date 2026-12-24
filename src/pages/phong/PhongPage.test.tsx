import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phongGia } from '../../lib/phongGia';
import { datMayPhong, layLinkCho, quenPhong, roiPhong, taiPhong, usePhong, vaoPhong } from '../../store/phong';
import { useStore } from '../../store/store';
import { loadRun, saveRun } from '../../store/focus';
import { PhongPage } from './PhongPage';

vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

const MA = 'ab12cd34ef56';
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
const go = (nhan: string, v: string) => fireEvent.change(screen.getByLabelText(nhan), { target: { value: v } });

describe('trang phòng học', () => {
  beforeEach(() => {
    localStorage.clear();
    saveRun(null);
    datMayPhong(null);
    quenPhong();
  });

  it('chưa đăng nhập mà mở link mời: mời đăng nhập và nhớ mã', async () => {
    mo(`/phong/${MA}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng nhập' }));
    expect(layLinkCho()).toBe(MA);
  });

  it('tạo phòng, một mình, bắt đầu học rồi dừng', async () => {
    datMayPhong(phongGia(4));
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: /Tạo phòng cho bạn bè/ }));
    await screen.findByRole('dialog', { name: 'Tạo phòng học' });
    go('Tên phòng', 'Ôn thi');
    go('Tên hiện trong phòng', 'Minh');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo phòng' }));
    expect(await screen.findByRole('heading', { name: 'Ôn thi' })).toBeInTheDocument();
    expect(screen.getByText('Còn 7 chỗ trống')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    expect(loadRun()?.work).toBe(25);
    fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
    expect(loadRun()).toBeNull();
  });

  it('gõ mã 6 số thì ra lời mời của phòng; sai hoặc sai nhiều lần thì nói rõ', async () => {
    datMayPhong(phongGia(4));
    mo('/phong');
    await screen.findByRole('dialog', { name: 'Bạn muốn học với ai?' });
    go('Có mã phòng của bạn bè?', '111 111');
    expect(await screen.findByText(/Không có phòng nào dùng mã này/)).toBeInTheDocument();
    go('Có mã phòng của bạn bè?', '000000');
    expect(await screen.findByText(/Đợi 10 phút/)).toBeInTheDocument();
    go('Có mã phòng của bạn bè?', '482 915');
    expect(await screen.findByRole('dialog', { name: 'Minh Anh mời bạn vào phòng “Ôn thi cuối kỳ”' })).toBeInTheDocument();
  });

  it('mời bạn bằng mã, và ảnh Google của bạn hiện trong phòng', async () => {
    const may = phongGia(1);
    datMayPhong(may);
    await vaoPhong(MA, 'Minh');
    may.doiPhong((p) => { p.ban[0]!.photo = 'https://lh3.googleusercontent.com/a/x=s96-c'; });
    await taiPhong();
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Mời bạn' }));
    expect(screen.getByRole('img', { name: 'Mã phòng 4 8 2 9 1 5' })).toBeInTheDocument();
    const anh = document.querySelector('.phg-ng .hg-ten s img')!;
    expect(anh).toHaveAttribute('src', 'https://lh3.googleusercontent.com/a/x=s256-c');
    fireEvent.error(anh);
    expect(document.querySelector('.phg-ng .hg-ten s img')).toBeNull();
  });

  it('bạn vào phòng thì có báo; người có sẵn lúc mở trang thì không', async () => {
    const may = phongGia(1);
    datMayPhong(may);
    await vaoPhong(MA, 'Minh');
    useStore.setState({ toast: null });
    mo('/phong');
    await screen.findByRole('button', { name: 'Bắt đầu' });
    await taiPhong();
    expect(useStore.getState().toast).toBeNull();
    may.doiPhong((p) => p.ban.push({ ...p.ban[0]!, id: 'ban-moi', name: 'Khoa' }));
    await waitFor(() => expect(useStore.getState().toast?.message).toBe('Khoa vừa vào phòng.'));
  });

  it('ngồi bàn mình xem toàn màn hình, Esc để thu nhỏ', async () => {
    datMayPhong(phongGia(1));
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Toàn màn hình' }));
    expect(screen.getByRole('button', { name: 'Thu nhỏ' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Toàn màn hình' })).toBeInTheDocument();
  });

  it('vào bằng link, cổ vũ một bạn đang học', async () => {
    datMayPhong(phongGia(4));
    mo(`/phong/${MA}`);
    await screen.findByText(/4 người trong phòng/);
    go('Tên hiện trong phòng', 'Minh');
    fireEvent.click(screen.getByRole('button', { name: 'Vào phòng' }));
    fireEvent.click(await screen.findByRole('button', { name: /Minh Anh/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cố lên!' }));
    await waitFor(() => expect(usePhong.getState().phong?.members.find((m) => m.name === 'Minh Anh')?.cheered).toBe(true));
  });

  it('bị mời ra thì được báo, tự rời thì không báo nhầm', async () => {
    const may = phongGia(4);
    datMayPhong(may);
    const vao = () => vaoPhong(MA, 'Minh');
    await vao();
    await may.goi('study_room_leave'); // máy chủ đã bỏ mình ra
    await taiPhong();
    expect(usePhong.getState().phong).toBeNull();
    expect(useStore.getState().toast?.message).toMatch(/không còn ở phòng “Ôn thi cuối kỳ”/);
    useStore.setState({ toast: null });
    await vao();
    await roiPhong();
    expect(useStore.getState().toast).toBeNull();
  });

  it('link hỏng, phòng đầy, máy chủ chưa có phòng: nói rõ từng trường hợp', async () => {
    datMayPhong(phongGia(4));
    const a = mo('/phong/dead00000000');
    expect(await screen.findByRole('dialog', { name: 'Link này không còn dùng được' })).toBeInTheDocument();
    a.unmount();
    const b = mo('/phong/fff000000000');
    expect(await screen.findByRole('dialog', { name: 'Phòng này đã đủ 8 người' })).toBeInTheDocument();
    b.unmount();
    datMayPhong({ goi: async () => ({ data: null, error: { code: 'PGRST202' } }), nghe: () => () => undefined });
    quenPhong();
    mo('/phong');
    expect(await screen.findByRole('dialog', { name: 'Phòng học chưa mở' })).toBeInTheDocument();
  });
});
