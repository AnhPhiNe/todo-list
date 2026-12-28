import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { phongGia } from '../../lib/phongGia';
import { datMayPhong, layLinkCho, quenPhong, roiPhong, taiPhong, taoPhong, usePhong, vaoPhong } from '../../store/phong';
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

  it('mất mạng thì báo lỗi, có mạng lại thì tự mở, không bắt bấm Thử lại', async () => {
    const may = phongGia(4);
    may.mang = false;
    datMayPhong(may);
    mo('/phong');
    expect(await screen.findByText('Chưa mở được phòng')).toBeInTheDocument();
    may.mang = true;
    act(() => void window.dispatchEvent(new Event('online')));
    expect((await screen.findAllByRole('button', { name: 'Tạo phòng' }))[0]).toBeInTheDocument();
    expect(screen.queryByText('Chưa mở được phòng')).toBeNull();
  });

  it('tạo phòng, một mình, bắt đầu học rồi dừng', async () => {
    datMayPhong(phongGia(4));
    mo('/phong');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo phòng' }))[0]!);
    const hop = await screen.findByRole('dialog', { name: 'Tạo phòng' });
    go('Tên phòng', 'Ôn thi');
    go('Tên hiện trong phòng', 'Minh');
    fireEvent.click(within(hop).getByRole('button', { name: 'Tạo phòng' }));
    expect(await screen.findByRole('heading', { name: 'Ôn thi', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Còn 7 chỗ trống')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    expect(loadRun()?.work).toBe(25);
    // tạm dừng thì giữ nguyên giờ, học tiếp được; muốn thôi hẳn thì Kết thúc
    fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng' }));
    expect(screen.getByText('Đang tạm dừng')).toBeInTheDocument();
    expect(loadRun()?.left).toBeGreaterThan(24 * 60);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(loadRun()?.left).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc' }));
    expect(loadRun()).toBeNull();
  });

  it('gõ mã 6 số thì ra lời mời của phòng; sai hoặc sai nhiều lần thì nói rõ', async () => {
    datMayPhong(phongGia(4));
    mo('/phong');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nhập mã phòng' }))[0]!);
    await screen.findByRole('dialog', { name: 'Nhập mã phòng' });
    go('Có mã phòng?', '111 111');
    expect(await screen.findByText(/Không có phòng nào dùng mã này/)).toBeInTheDocument();
    go('Có mã phòng?', '000000');
    expect(await screen.findByText(/Đợi 10 phút/)).toBeInTheDocument();
    go('Có mã phòng?', '482 915');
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
    await screen.findByRole('button', { name: 'Học một mình' });
    await taiPhong();
    expect(useStore.getState().toast).toBeNull();
    may.doiPhong((p) => p.ban.push({ ...p.ban[0]!, id: 'ban-moi', name: 'Khoa' }));
    await waitFor(() => expect(useStore.getState().toast?.message).toBe('Khoa vừa vào phòng.'));
  });

  it.each([
    ['máy có toàn màn hình', true, 'Toàn màn hình', 'Thu nhỏ'],
    ['iPhone, app Android', false, 'Ẩn hết nút', 'Luôn hiện nút'],
  ])('đang học: về bàn mình, bấm là nút lặng ngay, Esc để thoát (%s)', async (_ten, co, bat, tat) => {
    const goc = document.documentElement as { requestFullscreen?: unknown };
    if (co) goc.requestFullscreen = () => Promise.resolve();
    datMayPhong(phongGia(1));
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Học một mình' }));
    fireEvent.click(screen.getByRole('button', { name: 'Về bàn mình' }));
    expect(screen.getByRole('button', { name: 'Nhìn cả phòng' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: bat }));
    expect(document.body).toHaveClass('phg-lang');
    fireEvent.pointerDown(document.body);
    expect(document.body).not.toHaveClass('phg-lang');
    expect(screen.getByRole('button', { name: tat })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: bat })).toBeInTheDocument();
    delete goc.requestFullscreen;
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

  it('đổi nhân vật: chạm là mặc ngay, máy chủ nhận đúng bộ', async () => {
    const may = phongGia(2);
    const goi = vi.spyOn(may, 'goi');
    datMayPhong(may);
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Bạn, Đổi nhân vật' }));
    await screen.findByRole('dialog', { name: 'Đổi nhân vật' });
    fireEvent.click(screen.getByRole('button', { name: 'Mèo' }));
    expect(screen.getByRole('button', { name: 'Mèo' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Mũ, kính' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nón lá' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xong' }));
    await waitFor(() => expect(goi.mock.calls.filter(([h]) => h === 'set_room_look')).toHaveLength(1), { timeout: 3000 });
    expect(goi.mock.calls.find(([h]) => h === 'set_room_look')![1]).toEqual({ p_look: expect.stringMatching(/^meo,\w+,la,/) });
  });

  it('rủ cả phòng rồi bắt đầu luôn: học chung, hết giờ cùng lúc', async () => {
    datMayPhong(phongGia(4));
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('radio', { name: '50 phút' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rủ cả phòng' }));
    expect(await screen.findByRole('heading', { name: 'Rủ cả phòng học 50 phút' })).toBeInTheDocument();
    expect(loadRun()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu luôn' }));
    await waitFor(() => expect(loadRun()?.work).toBe(50));
  });

  it('bạn rủ: vào muộn vẫn hết giờ cùng lúc; để sau thì không hỏi lại', async () => {
    const may = phongGia(4);
    datMayPhong(may);
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    await screen.findByRole('button', { name: 'Rủ cả phòng' });
    act(() => may.banRu(25));
    fireEvent.click(await screen.findByRole('button', { name: 'Để sau' }));
    expect(screen.queryByText('Minh Anh rủ học 25 phút')).toBeNull();
    await act(() => taiPhong());
    expect(screen.queryByText('Minh Anh rủ học 25 phút')).toBeNull();
    const that = Date.now;
    act(() => may.banRu(25));
    const luc = usePhong.getState().phong?.ru?.luc ?? 0;
    await screen.findByText('Minh Anh rủ học 25 phút');
    const batDau = usePhong.getState().phong!.ru!.luc;
    expect(batDau).toBeGreaterThanOrEqual(luc);
    Date.now = () => that() + 60_000;
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Vào cùng' }));
      await waitFor(() => expect(loadRun()?.work).toBe(25));
      expect(Math.abs(loadRun()!.end! - (batDau + 25 * 60_000))).toBeLessThan(1500);
    } finally {
      Date.now = that;
    }
  });

  it('máy ngủ trong lúc đếm lùi: nhóm học lâu rồi thì không bắt đầu phiên', async () => {
    datMayPhong(phongGia(4));
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Rủ cả phòng' }));
    await screen.findByRole('button', { name: 'Bắt đầu luôn' });
    const that = Date.now;
    Date.now = () => that() + 30 * 60_000;
    try {
      // thức dậy: bộ hẹn chạy lại với giờ đã trôi qua
      act(() => usePhong.setState((s) => ({ phong: { ...s.phong!, ru: { ...s.phong!.ru!, luc: s.phong!.ru!.luc - 1 } } })));
      await waitFor(() => expect(JSON.stringify(useStore.getState().toast)).toContain('Nhóm đã bắt đầu từ lâu'));
      expect(loadRun()).toBeNull();
    } finally {
      Date.now = that;
    }
  });

  it('Thôi rủ lúc mất mạng: giữ thẻ và nói rõ; có mạng thì thôi được', async () => {
    const may = phongGia(4);
    datMayPhong(may);
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Rủ cả phòng' }));
    const thoi = await screen.findByRole('button', { name: 'Thôi' });
    may.mang = false;
    fireEvent.click(thoi);
    await waitFor(() => expect(JSON.stringify(useStore.getState().toast)).toContain('Chưa gửi được'));
    may.mang = true;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Thôi' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Thôi' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Bắt đầu luôn' })).toBeNull());
    expect(usePhong.getState().phong!.ru).toBeNull();
    expect(loadRun()).toBeNull();
  });

  it('đổi link mời xong thì dòng báo vẫn còn khi hộp Mời bạn mở lại', async () => {
    datMayPhong(phongGia(0));
    await taoPhong('Ôn thi', 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: /Mời bạn/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi mã và link mời' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi' }));
    await screen.findByRole('button', { name: 'Đổi mã và link mời' });
    expect(useStore.getState().toast?.message).toBe('Đã đổi mã và link mời.');
  });

  it('hẹn giờ học cho cả phòng, rồi bỏ hẹn', async () => {
    datMayPhong(phongGia(4));
    await vaoPhong(MA, 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Hẹn giờ học' }));
    const o = await screen.findByLabelText('Giờ học');
    fireEvent.change(o, { target: { value: '25' } });
    expect(screen.getByRole('button', { name: /Giờ chưa đúng/ })).toBeDisabled();
    fireEvent.change(o, { target: { value: '19h30' } });
    fireEvent.click(screen.getByRole('button', { name: 'T4' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hẹn cả phòng 19:30' }));
    fireEvent.click(await screen.findByRole('button', { name: '19:30, T2 T6' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ hẹn' }));
    expect(await screen.findByRole('button', { name: 'Hẹn giờ học' })).toBeInTheDocument();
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
