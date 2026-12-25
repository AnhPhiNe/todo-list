import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { banDangHoc, tenGon, chuDau, chuTrangThai, dangHoc, docPhong, gioCuaToi, keTen, trangThaiPhien, type ThanhVien } from '../lib/phong';
import { pauseRun, startRun } from '../lib/focus';
import { phongGia } from '../lib/phongGia';
import { saveRun } from './focus';
import { docNhanVat, ghiNhanVat } from '../lib/nhanVat';
import { coVu, datMayPhong, doiDo, guiTrangThai, layLinkCho, moiRa, nghePhong, nhanVatToi, nhoLinkCho, quenPhong, roiPhong, taiPhong, taoPhong, timMa, useDo, usePhong, vaoPhong, xemLink } from './phong';

const MA = '0123456789ab';
const phien = (minutes = 25, title = 'Ôn chương 3 bí mật') => startRun({ phase: 'work', minutes, title, labelId: 'canhan', work: minutes, brk: 5 }, Date.now());
const toi = () => usePhong.getState().phong!.members.find((m) => m.me)!;

let may: ReturnType<typeof phongGia>;
let goi: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  quenPhong();
  may = phongGia(4);
  goi = vi.spyOn(may, 'goi');
  datMayPhong(may);
});
afterEach(() => {
  vi.useRealTimers();
  datMayPhong(null);
});

describe('đọc phòng', () => {
  it('đổi giờ máy chủ sang giờ máy này nên máy lệch đồng hồ vẫn đếm đúng', () => {
    const now = 1_800_000_000_000;
    const iso = (t: number) => new Date(t).toISOString();
    // máy chủ chạy trước máy này 10 phút
    const p = docPhong({ id: 'a', name: 'P', code: MA, now: iso(now + 600_000), members: [{ id: 'x', name: 'An', state: 'study', session_at: iso(now), ends_at: iso(now + 600_000 + 5 * 60_000) }] }, now)!;
    expect(chuTrangThai(p.members[0], now)).toBe('còn 5 phút');
    expect(docPhong(null)).toBeNull();
  });
  it('hết giờ hoặc học thêm quá lâu thì thôi tính là đang học', () => {
    const m = { state: 'study', het: 1000, phien: 0 } as ThanhVien;
    expect(dangHoc(m, 999)).toBe(true);
    expect(dangHoc(m, 1001)).toBe(false);
    expect(chuTrangThai({ ...m, het: null }, 1000)).toBe('đang học thêm');
    expect(dangHoc({ ...m, het: null }, 7 * 3600_000)).toBe(false);
  });
  it('chữ cái và cách kể tên', () => {
    expect(chuDau('Nguyễn Minh Ánh')).toBe('Á');
    expect(tenGon('Nguyễn Hoàng Bảo Trân', ['Nguyễn Hoàng Bảo Trân', 'Khoa'])).toBe('Bảo Trân');
    expect(tenGon('Nguyễn Hoàng Bảo Trân', ['Nguyễn Hoàng Bảo Trân', 'Lê Thị Bảo Trân'])).toBe('Nguyễn Hoàng Bảo Trân');
    expect(tenGon('Minh Anh', ['Minh Anh'])).toBe('Minh Anh');
    expect(keTen(['An'])).toBe('An');
    expect(keTen(['An', 'Khoa'])).toBe('An và Khoa');
    expect(keTen(['An', 'Khoa', 'Thảo'])).toBe('An và 2 người nữa');
  });
  it('tạm dừng thì bạn bè thấy đang nghỉ; giờ không tính phiên mẫu', () => {
    const r = phien();
    expect(trangThaiPhien(r, Date.now()).state).toBe('study');
    expect(trangThaiPhien(pauseRun(r, Date.now()), Date.now()).state).toBe('break');
    const f = (id: string, date: string, minutes: number) => ({ id, date, minutes, start: 0, title: '', labelId: '' });
    expect(gioCuaToi({ focus: [f('fabcdef1', '2026-12-23', 25), f('fabcdef2', '2026-12-21', 30), f('fabcdef3', '2026-12-20', 99), f('f1', '2026-12-23', 50)] }, '2026-12-23')).toEqual({ today: 25, week: 55 });
  });
});

describe('phòng học', () => {
  it('tạo, vào bằng link, chuyển phòng phải đồng ý, rời phòng', async () => {
    expect(await taoPhong('Ôn thi', 'Linh')).toBe('ok');
    expect(usePhong.getState().phong).toMatchObject({ name: 'Ôn thi', owner: true });
    expect((await xemLink(MA)).myRoom).toBe('Ôn thi');
    expect(await vaoPhong(MA, 'Linh')).toBe('other_room');
    expect(await vaoPhong(MA, 'Linh', true)).toBe('ok');
    expect(usePhong.getState().phong!.members).toHaveLength(5);
    expect(banDangHoc(usePhong.getState().phong, Date.now())).toBe(3);
    await roiPhong();
    expect(usePhong.getState().phong).toBeNull();
  });

  it('phiên đang chạy theo vào phòng, tên việc không bao giờ rời máy', async () => {
    saveRun(phien());
    await vaoPhong(MA, 'Linh');
    expect(toi().state).toBe('study');
    expect(JSON.stringify(goi.mock.calls)).not.toContain('bí mật');
  });

  it('không đổi gì thì không gửi lại; tạm dừng rồi tiếp tục vẫn là một phiên', async () => {
    await vaoPhong(MA, 'Linh');
    const r = phien();
    saveRun(r);
    await guiTrangThai();
    const dau = toi().phien;
    const n = goi.mock.calls.length;
    await guiTrangThai();
    expect(goi.mock.calls.length).toBe(n);
    saveRun(pauseRun(r, Date.now() + 60_000));
    await guiTrangThai();
    expect(toi().state).toBe('break');
    saveRun({ ...r, end: r.end + 300_000 });
    await guiTrangThai();
    expect(toi().state).toBe('study');
    expect(Math.abs(toi().phien! - dau!)).toBeLessThan(50);
  });

  it('mở lại app mà phòng đã ghi đúng thì không gửi, để cả phòng khỏi tải lại; máy khác vừa đổi thì gửi', async () => {
    const soLan = () => goi.mock.calls.filter((c: unknown[]) => c[0] === 'study_room_status').length;
    saveRun(phien());
    await vaoPhong(MA, 'Linh');
    const n = soLan();
    await taiPhong();
    await guiTrangThai(true);
    expect(soLan()).toBe(n);
    await may.goi('study_room_status', { p_state: 'idle', p_today: 0, p_week: 0, p_rank: null, p_stars: null });
    await taiPhong();
    await guiTrangThai(true);
    expect(toi().state).toBe('study');
  });

  it('đang nghe phòng: gửi trạng thái và tín hiệu của chính nó chỉ tải lại một lần', async () => {
    await vaoPhong(MA, 'Linh');
    vi.useFakeTimers();
    let tin = () => {};
    vi.spyOn(may, 'nghe').mockImplementation((_id, coDoi) => ((tin = coDoi), () => {}));
    const bo = nghePhong(usePhong.getState().phong!.id);
    const dem = () => goi.mock.calls.filter((c: unknown[]) => c[0] === 'study_room_state').length;
    const n = dem();
    saveRun(phien());
    await guiTrangThai();
    tin();
    await vi.advanceTimersByTimeAsync(300);
    expect(dem()).toBe(n + 1);
    expect(toi().state).toBe('study');
    bo();
  });

  it('phiên đang chạy ở máy khác thì máy này không ghi đè thành chưa học', async () => {
    saveRun(phien());
    await vaoPhong(MA, 'Linh');
    // máy thứ hai: cùng phòng, không có phiên nào
    localStorage.clear();
    quenPhong();
    await taiPhong();
    await guiTrangThai();
    expect(toi().state).toBe('study');
  });

  it('mất mạng: vẫn thấy phòng cũ, có mạng lại thì gửi bù', async () => {
    await vaoPhong(MA, 'Linh');
    may.mang = false;
    saveRun(phien());
    await guiTrangThai();
    await taiPhong();
    expect(usePhong.getState()).toMatchObject({ tai: 'loi' });
    expect(usePhong.getState().phong!.name).toBe('Ôn thi cuối kỳ');
    may.mang = true;
    await guiTrangThai();
    expect(usePhong.getState().tai).toBe('xong');
    expect(toi().state).toBe('study');
  });

  it('đổi đồ lúc mất mạng: mở lại app vẫn thấy bộ vừa chọn, có mạng thì gửi bù một lần', async () => {
    const [cu, moi] = ['vit,vang,hoa,do,khong,trang,yem,cham', 'gau,nau,la,reu,khong,khan,khong,mo'];
    const lan = () => goi.mock.calls.filter((c: unknown[]) => c[0] === 'set_room_look').length;
    await may.goi('set_room_look', { p_look: cu });
    await vaoPhong(MA, 'Linh');
    may.mang = false;
    doiDo(docNhanVat(moi)!);
    await vi.waitFor(() => expect(lan()).toBe(2), 3000);
    // tải lại app: bộ nhớ tạm mất, máy chủ vẫn giữ bộ cũ
    quenPhong();
    await taiPhong();
    expect(ghiNhanVat(nhanVatToi(toi(), useDo.getState().cho))).toBe(moi);
    may.mang = true;
    await taiPhong();
    expect(ghiNhanVat(nhanVatToi(toi(), useDo.getState().cho))).toBe(moi);
    await vi.waitFor(() => expect(useDo.getState().cho).toBeNull());
    expect(ghiNhanVat(toi().nv)).toBe(moi);
    expect(lan()).toBe(3);
    await taiPhong();
    expect(lan()).toBe(3);
  });

  it('cổ vũ một lần; được cổ vũ khi đang học thì đèn sáng thêm', async () => {
    await vaoPhong(MA, 'Linh');
    expect(await coVu('ban-0', 1)).toBe('ok');
    expect(usePhong.getState().phong!.members.find((m) => m.id === 'ban-0')!.cheered).toBe(true);
    expect(await coVu('ban-1', 1)).toBe('not_studying');
    saveRun(phien());
    await guiTrangThai();
    may.doiPhong((p) => p.cheers.push('Khoa'));
    await taiPhong();
    expect(usePhong.getState().sang).toBe(1);
    await taiPhong();
    expect(usePhong.getState().sang).toBe(1);
  });

  it('không phải chủ phòng thì không mời ai ra được', async () => {
    await vaoPhong(MA, 'Linh');
    expect(await moiRa('ban-0')).toBe('not_owner');
  });

  it('máy chủ chưa có phòng học thì báo chưa mở', async () => {
    datMayPhong({ goi: async () => ({ data: null, error: { code: 'PGRST202' } }), nghe: () => () => undefined });
    await taiPhong();
    expect(usePhong.getState().tai).toBe('chuaMo');
  });

  it('link mời nhớ một giờ và chỉ dùng một lần', () => {
    nhoLinkCho(MA);
    expect(layLinkCho()).toBe(MA);
    expect(layLinkCho()).toBeNull();
    nhoLinkCho(MA);
    expect(layLinkCho(Date.now() + 2 * 3600_000)).toBeNull();
  });
});

it('nhập mã phòng: máy chủ đếm xong mới hỏi kết quả, không đếm được thì không hỏi', async () => {
  const goi: string[] = [];
  let loi: { code?: string } | null = null;
  const m = phongGia(2);
  vi.spyOn(m, 'goi').mockImplementation(async (ham) => {
    goi.push(ham);
    return ham === 'study_room_pin_try' ? { data: null, error: loi } : { data: { status: 'ok', code: 'abc' }, error: null };
  });
  datMayPhong(m);
  expect(await timMa('123456')).toEqual({ status: 'ok', code: 'abc' });
  loi = {};
  expect((await timMa('123456')).status).toBe('loi');
  expect(goi).toEqual(['study_room_pin_try', 'study_room_pin_found', 'study_room_pin_try']);
  datMayPhong(null);
});
