import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRun } from '../../lib/focus';
import { docNhanVat } from '../../lib/nhanVat';
import { phongGia } from '../../lib/phongGia';
import { loadRun, saveRun } from '../../store/focus';
import { datMayPhong, doiDo, layLinkCho, nhanVatToi, quenPhong, useDo, usePhong, vaoPhong } from '../../store/phong';
import { capNhatMo, roiMo, useMo, vaoMo } from '../../store/phongMo';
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

  it('Vào Phòng chung: có chỗ, thấy tên app đặt, học rồi ra thì trả chỗ còn đồng hồ vẫn chạy', async () => {
    const { dem } = may(5);
    mo('/phong');
    expect(await screen.findByText('5 người, còn 3 chỗ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vào học: Phòng chung' }));
    expect(await screen.findByRole('heading', { name: 'Phòng chung' })).toBeInTheDocument();
    // mã phòng nằm ngay dưới tên, bấm vào là hộp mời; phòng người lạ không có chuông cửa và nút đổi mã
    fireEvent.click(await screen.findByRole('button', { name: 'Mã phòng 615 208' }));
    expect(screen.getByRole('img', { name: 'Mã phòng 6 1 5 2 0 8' })).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /Chuông/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }));
    expect(screen.getByText('4 trong 6 người đang học')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bạn, Đổi nhân vật' }));
    expect(await screen.findByText(/mọi người gọi bạn là Thuyền Xanh/)).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /Mời|Rủ|Hẹn/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu' }));
    await waitFor(() => expect(useMo.getState().phong?.members.find((m) => m.me)?.state).toBe('study'));
    fireEvent.click(screen.getByRole('button', { name: 'Ra ngoài' }));
    await waitFor(() => expect(dem('open_room_leave')).toHaveLength(1));
    expect(screen.getByText('Trang Tập trung')).toBeInTheDocument();
    expect(loadRun()?.work).toBe(25);
    expect(useMo.getState().phong).toBeNull();
  });

  it('bấm vào chữ trên hàng cũng vào phòng, và chỉ vào một lần', async () => {
    const { dem } = may(5);
    mo('/phong');
    fireEvent.click(await screen.findByRole('heading', { name: 'Phòng chung' }));
    expect(await screen.findByText('4 trong 6 người đang học')).toBeInTheDocument();
    expect(dem('open_room_join')).toHaveLength(1);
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
    expect(await screen.findByText('Lúc nào cũng mở')).toBeInTheDocument();
    expect(screen.getByText('Ngồi học cạnh nhau, không chat')).toBeInTheDocument();
    expect(screen.queryByText(/\d người đang học/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Vào học: Phòng chung' }));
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
    await screen.findByRole('heading', { name: 'Phòng chung' });
    m.matCho();
    await act(() => capNhatMo());
    expect(dem('open_room_join')).toHaveLength(2);
    expect(useMo.getState().phong).not.toBeNull();
    m.mang = false;
    await act(() => capNhatMo());
    expect(screen.getByText('Mất mạng.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Phòng chung' })).toBeInTheDocument();
    m.mang = true;
    await act(() => capNhatMo());
    expect(screen.queryByText('Mất mạng.')).toBeNull();
  });

  it('từ phòng bạn bè sang phòng mở thì chỗ trong phòng bạn bè vẫn giữ', async () => {
    const { dem } = may(3);
    await vaoPhong('ab12cd34ef56', 'Minh');
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Ra ngoài' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Chọn phòng khác' }));
    expect(await screen.findByRole('button', { name: 'Về phòng: Ôn thi cuối kỳ' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vào học: Phòng chung' }));
    expect(await screen.findByRole('heading', { name: 'Phòng chung' })).toBeInTheDocument();
    expect(usePhong.getState().phong?.name).toBe('Ôn thi cuối kỳ');
    expect(dem('study_room_leave')).toHaveLength(0);
  });

  it('máy chủ chưa bật thì không hiện nút, vào thẳng phần tạo phòng', async () => {
    may(null);
    const a = mo('/phong');
    expect(await screen.findByRole('dialog', { name: 'Tạo phòng' })).toBeInTheDocument();
    a.unmount();
    mo('/phong/mo');
    expect(await screen.findByRole('dialog', { name: 'Phần này chưa mở' })).toBeInTheDocument();
  });

  it('chọn một phòng trong danh sách: ngồi đúng phòng đó, không ảnh, chưa học mà ra thì về lại danh sách', async () => {
    const { dem } = may(4);
    mo('/phong');
    fireEvent.click(await screen.findByRole('button', { name: 'Vào học: Lập trình' }));
    expect(await screen.findByRole('heading', { name: 'Lập trình', level: 1 })).toBeInTheDocument();
    expect(dem('open_room_sit')[0][1]).toEqual({ p_room: 'cua-1' });
    expect(dem('open_room_join')).toHaveLength(0);
    expect(useMo.getState().phong?.members.every((m) => m.photo === undefined)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /^Mây Trôi/ }));
    expect(screen.queryByRole('button', { name: /^Mời .* ra khỏi phòng/ })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Ra ngoài' }));
    expect(await screen.findByRole('heading', { name: 'Chọn phòng' })).toBeInTheDocument();
    await waitFor(() => expect(dem('open_room_leave')).toHaveLength(1));
  });

  it('đợi có danh sách rồi mới hiện màn, để không đổi hình hai lần; đợi lâu quá thì vẫn hiện với phòng chung', async () => {
    const m = phongGia(4, 5);
    let tha = () => {};
    const cua = new Promise<void>((r) => (tha = r));
    datMayPhong({ ...m, goi: async (h, t) => (h === 'open_room_list' && (await cua), m.goi(h, t)) });
    mo('/phong');
    const man = () => document.querySelector('.phg')!;
    await waitFor(() => expect(document.querySelector('.phg-chonp')).not.toBeNull());
    expect(man()).toHaveClass('doi');
    expect(document.body).not.toHaveClass('nhip-phong');
    await waitFor(() => expect(man()).not.toHaveClass('doi'), { timeout: 2000 });
    expect(screen.getByRole('button', { name: 'Vào học: Phòng chung' })).toBeEnabled();
    tha();
    expect(await screen.findByText('5 người, còn 3 chỗ')).toBeInTheDocument();
  });

  it('mở phòng theo chủ đề: làm chủ, mời ra được', async () => {
    const { m, dem } = may(4);
    mo('/phong');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo phòng' }))[0]!);
    const hop = within(await screen.findByRole('dialog', { name: 'Tạo phòng' }));
    fireEvent.click(hop.getByRole('button', { name: /^Ai cũng vào được/ }));
    expect(hop.queryByRole('textbox')).toBeNull();
    fireEvent.click(hop.getByRole('button', { name: 'Đọc sách' }));
    fireEvent.click(hop.getByRole('button', { name: 'Tạo phòng' }));
    expect(await screen.findByRole('heading', { name: 'Đọc sách', level: 1 })).toBeInTheDocument();
    expect(dem('open_room_create')[0][1]).toEqual({ p_topic: 5 });
    act(() => m.vaoMo());
    fireEvent.click(await screen.findByRole('button', { name: /^Sóng Êm/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mời Sóng Êm ra khỏi phòng' }));
    expect(await screen.findByText(/không vào lại phòng này được/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mời ra' }));
    await waitFor(() => expect(useMo.getState().phong?.members).toHaveLength(1));
    expect(dem('study_room_kick')).toHaveLength(0);
  });

  it('phòng đã đóng: nói rõ rồi về màn chọn phòng', async () => {
    const { m } = may(4);
    mo('/phong/mo?p=cua-0');
    await screen.findByRole('heading', { name: 'Ôn thi', level: 1 });
    m.dongCua();
    await act(() => capNhatMo());
    expect(await screen.findByRole('heading', { name: 'Chọn phòng' })).toBeInTheDocument();
    expect(JSON.stringify(useStore.getState().toast)).toContain('Phòng đó đã đóng');
  });

  it('vào phòng theo chủ đề lúc mất mạng: Thử lại vẫn vào đúng phòng đã chọn', async () => {
    const { m, dem } = may(4);
    m.mang = false;
    mo('/phong/mo?p=cua-1');
    const nut = await screen.findByRole('button', { name: 'Thử lại' });
    m.mang = true;
    fireEvent.click(nut);
    expect(await screen.findByRole('heading', { name: 'Lập trình', level: 1 })).toBeInTheDocument();
    expect(dem('open_room_join')).toHaveLength(0);
  });

  it('đổi phòng khi phòng trước chưa trả lời: câu trả lời cũ không làm mất chỗ ở phòng mới', async () => {
    const { m } = may(4);
    const that = m.goi;
    let tra = () => {};
    m.goi = (ham, t) => (ham === 'open_room_sit' && t?.p_room === 'da-dong' ? new Promise((x) => (tra = () => x({ data: 'gone', error: null }))) : that(ham, t));
    const cu = vaoMo('da-dong');
    await waitFor(() => expect(tra.toString()).toContain('gone'));
    void roiMo();
    const moi = vaoMo('cua-1');
    tra();
    await Promise.all([cu, moi]);
    expect(useMo.getState()).toMatchObject({ het: null, tai: 'xong', phong: { id: 'cua-1' } });
    await roiMo();
  });

  it('máy chủ không cho mời ra thì không báo là đã mời', async () => {
    const { m } = may(4);
    mo('/phong');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo phòng' }))[0]!);
    const hop = within(await screen.findByRole('dialog', { name: 'Tạo phòng' }));
    fireEvent.click(hop.getByRole('button', { name: /^Ai cũng vào được/ }));
    fireEvent.click(hop.getByRole('button', { name: 'Tạo phòng' }));
    await screen.findByRole('heading', { name: 'Ôn thi', level: 1 });
    act(() => m.vaoMo());
    const that = m.goi;
    m.goi = (ham, t) => (ham === 'open_room_kick' ? Promise.resolve({ data: 'not_owner', error: null }) : that(ham, t));
    fireEvent.click(await screen.findByRole('button', { name: /^Sóng Êm/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mời Sóng Êm ra khỏi phòng' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mời ra' }));
    await waitFor(() => expect(JSON.stringify(useStore.getState().toast)).toContain('Chưa mời Sóng Êm ra được'));
    expect(useMo.getState().phong?.members).toHaveLength(2);
  });

  it('đổi đồ ở phòng công khai: bộ mới không nháy về bộ cũ', async () => {
    may(3);
    const [cu, moi] = ['vit,vang,hoa,do,khong,trang,yem,cham', 'gau,nau,la,reu,khong,khan,khong,mo'].map((x) => docNhanVat(x)!);
    await vaoMo();
    const loai: string[] = [];
    const bo = [useDo, useMo].map((k) => k.subscribe(() => { const t = useMo.getState().phong?.members.find((x) => x.me); if (t) loai.push(nhanVatToi(t, useDo.getState().cho).loai); }));
    doiDo(cu!);
    await waitFor(() => expect(useDo.getState().cho).toBeNull(), { timeout: 3000 });
    loai.length = 0;
    doiDo(moi!);
    await waitFor(() => expect(useDo.getState().cho).toBeNull(), { timeout: 3000 });
    bo.forEach((f) => f());
    expect(new Set(loai)).toEqual(new Set(['gau']));
    await roiMo();
  });

  it('chưa đăng nhập: đăng nhập xong vào thẳng phòng mở', async () => {
    mo('/phong/mo');
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng nhập' }));
    expect(layLinkCho()).toBe('mo');
  });
});
