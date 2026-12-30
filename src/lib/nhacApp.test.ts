import { beforeEach, describe, expect, it, vi } from 'vitest';

const may = vi.hoisted(() => ({ lich: [] as unknown[], lai: [] as Array<{ ma: string; taskId?: string }>, bo: [] as string[], hien: null as unknown, kin: null as unknown }));
vi.mock('@capacitor/core', async (goc) => ({
  ...(await goc<object>()),
  // như Capacitor thật: tên hàm nào cũng có, hàm máy không có thì báo lỗi
  registerPlugin: () => new Proxy({
    datLich: async ({ ds }: { ds: unknown[] }) => ((may.lich = ds), { henLai: may.lai }),
    hienNgay: async ({ tin }: { tin: unknown }) => void (may.hien = tin),
    henLai: async ({ tin }: { tin: { ma: string } }) => void may.lai.push(tin),
    quyenKin: async () => ({ duoc: true }),
    datKin: async (o: unknown) => void (may.kin = o),
    boHenLai: async ({ ma }: { ma: string[] }) => void (may.bo = ma),
  }, { get: (o, k) => (o as Record<PropertyKey, unknown>)[k] ?? (async () => { throw new Error(`${String(k)} is not implemented`); }) }),
}));
import { seedData } from '../store/seed';
import { enterGrace, enterOvertime, ketRaw, loadRun, RUN_KEY, saveRun, sauPhien } from '../store/focus';
import { useStore } from '../store/store';
import type { Task, TaskSeries } from '../store/types';
import { bangMay, SO_NGAY } from './bangMay';
import { startRun } from './focus';
import { duongTrongApp } from './linkApp';
import { henLai, henNhac, hienNgay } from './nhacApp';
import { datKinChung, datKinViec, khoiDongKin, useKin } from './nhacKin';
import { noticePayloadForReminder, type Reminder } from './reminders';
import { addDays, today } from './time';
import { apDung, khoNay, nhan, type ViecNgoai } from './viecNgoai';

const nhac = (key: string, phut: number, title = 'Ôn thi'): Reminder => ({ key, title, body: '', url: '/hom-nay', fire_at: new Date(Date.now() + phut * 60000).toISOString(), kind: 'task', taskId: key, date: today(), start: 600 });
const viec = (id: string, them: Partial<Task> = {}): Task => ({ id, title: id, labelId: 'canhan', duration: 30, status: 'scheduled', date: today(), start: 600, createdAt: today(), ...them });
const dat = (tasks: Task[], taskSeries: TaskSeries[] = []) => useStore.setState({ data: { ...seedData(today()), tasks, taskSeries, focus: [] }, history: [] });
const task = (id: string) => useStore.getState().data.tasks.find((t) => t.id === id);

beforeEach(() => {
  localStorage.clear();
  may.lich = [];
  may.lai = [];
  may.bo = [];
});

describe('hẹn nhắc với điện thoại', () => {
  it('chỉ gửi nhắc sắp tới, kèm mã việc để bấm Xong ngay trên thông báo', async () => {
    await henNhac([nhac('a', -5), nhac('b', 10)], () => true);
    expect(may.lich).toMatchObject([{ ma: 'b', taskId: 'b', ngay: today(), loai: 'task' }]);
  });

  it('nhắc lại sau: bỏ khi việc đã xong, giữ khi còn', async () => {
    await henLai(nhac('b', 0), 10);
    await henLai(nhac('c', 0), 10);
    await henNhac([], (k) => k.taskId !== 'b');
    expect(may.bo).toEqual(['b']);
  });
});

describe('nhắc kín màn hình', () => {
  it('bật sẵn cho mọi việc, tắt một buổi là tắt cả chuỗi lặp, thói quen không sáng', async () => {
    datKinViec(['chuoi:2026-12-28'], false);
    const quen: Reminder = { ...nhac('q', 8), kind: 'habit', taskId: undefined, habitId: 'q' };
    await henNhac([nhac('a', 5), nhac('chuoi:2026-12-30', 7), quen], () => true);
    expect(may.lich).toMatchObject([{ ma: 'a', kin: true }, { ma: 'chuoi:2026-12-30' }, { ma: 'q' }]);
    expect(may.lich[1]).not.toHaveProperty('kin');
    expect(may.lich[2]).not.toHaveProperty('kin');
    datKinViec(['chuoi:2026-12-29'], true);
    expect(useKin.getState().tru).toEqual([]);
  });

  it('tắt chung thì chỉ việc bật riêng mới sáng', async () => {
    datKinChung({ moi: false });
    datKinViec(['a'], true);
    await henNhac([nhac('a', 5), nhac('b', 6)], () => true);
    expect(may.lich[0]).toMatchObject({ ma: 'a', kin: true });
    expect(may.lich[1]).not.toHaveProperty('kin');
    expect(JSON.parse(localStorage.getItem('nhip-nhac-kin')!)).toMatchObject({ moi: false, het: true });
    datKinChung({ moi: true });
  });

  it('máy đang lưu lựa chọn của bản cũ thì chuyển sang bật sẵn, giữ giấu tên việc', async () => {
    localStorage.setItem('nhip-nhac-kin', JSON.stringify({ viec: ['a'], het: false, an: true }));
    vi.resetModules();
    const moi = await import('./nhacKin');
    expect(moi.useKin.getState()).toMatchObject({ moi: true, het: true, an: true, tru: [] });
    expect(moi.laKin('b')).toBe(true);
  });

  it('gửi lựa chọn chung sang điện thoại', async () => {
    await khoiDongKin();
    expect(useKin.getState().co).toBe(true);
    datKinChung({ an: true });
    await vi.waitFor(() => expect(may.kin).toEqual({ het: true, an: true }));
  });
});

describe('việc bấm ngoài app', () => {
  const xong = (id: string, them: Partial<ViecNgoai> = {}) => ({ loai: 'viec', id, ngay: today(), xong: true, luc: Date.now(), kho: khoNay(), ...them }) as ViecNgoai;

  it('đánh dấu xong rồi bỏ dấu, theo đúng thứ tự đã bấm', () => {
    dat([viec('a'), viec('b')]);
    nhan([xong('a'), xong('b'), xong('b', { xong: false } as Partial<ViecNgoai>)]);
    apDung();
    expect(task('a')?.status).toBe('done');
    expect(task('b')?.status).toBe('scheduled');
    apDung();
    expect(task('a')?.status).toBe('done');
  });

  it('việc của tài khoản khác thì để lại, việc đã xóa thì bỏ qua', () => {
    dat([viec('a')]);
    nhan([xong('a', { kho: 'kho:account:x' }), xong('khong-co')]);
    apDung();
    expect(task('a')?.status).toBe('scheduled');
    expect(localStorage.getItem('nhip-viec-ngoai')).toContain('account:x');
  });

  it('thói quen đã đánh dấu sẵn thì không bị lật ngược', () => {
    dat([]);
    const h = useStore.getState().data.habits[0];
    useStore.setState((s) => ({ data: { ...s.data, habits: s.data.habits.map((x) => ({ ...x, log: {} })) } }));
    const q = { loai: 'quen', id: h.id, ngay: today(), xong: true, luc: Date.now(), kho: khoNay() } as ViecNgoai;
    nhan([q, q]);
    apDung();
    expect(useStore.getState().data.habits[0].log[today()]).toBe(true);
  });

  it('tạm dừng lúc app tắt: mở lại muộn vẫn còn đúng số phút, không ghi nhầm cả phiên', () => {
    const bd = Date.now() - 60 * 60000;
    const run = startRun({ phase: 'work', minutes: 25, title: 'Toán', labelId: 'hoc', work: 25, brk: 5 }, bd);
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
    nhan([{ loai: 'phien', viec: 'tam-dung', khoa: RUN_KEY, end: run.end, luc: bd + 10 * 60000, kho: khoNay() }]);
    expect(loadRun()?.left).toBe(15 * 60);
  });

  it('kết thúc lúc app tắt: ghi đúng số phút đã làm lúc bấm', () => {
    dat([]);
    const bd = Date.now() - 60 * 60000;
    const run = startRun({ phase: 'work', minutes: 25, title: 'Toán', labelId: 'hoc', work: 25, brk: 5 }, bd);
    localStorage.setItem(RUN_KEY, JSON.stringify(run));
    nhan([{ loai: 'phien', viec: 'them', khoa: RUN_KEY, end: run.end, luc: bd + 60000, kho: khoNay() }, { loai: 'phien', viec: 'ket-thuc', khoa: RUN_KEY, end: run.end, luc: bd + 12 * 60000, kho: khoNay() }]);
    apDung();
    expect(loadRun()).toBeNull();
    expect(useStore.getState().data.focus.map((f) => f.minutes)).toEqual([12]);
  });
});

describe('nút trên thông báo hết phiên', () => {
  const phien = (truoc: number) => {
    dat([]);
    const run = startRun({ phase: 'work', minutes: 25, title: 'Toán', labelId: 'hoc', work: 25, brk: 5 }, Date.now() - truoc * 60000);
    saveRun(run);
    return run;
  };
  const phut = () => useStore.getState().data.focus.map((f) => f.minutes);

  it('Nghỉ: app chưa kịp ghi thì ghi đúng số phút rồi vào giờ nghỉ tính từ lúc bấm', () => {
    phien(40);
    expect(sauPhien('nghi')).toBe(true);
    expect(phut()).toEqual([25]);
    expect(loadRun()).toMatchObject({ phase: 'break', total: 300 });
    expect(ketRaw()).toBeNull();
    const nghi = loadRun();
    sauPhien('nghi', Date.now() + 5000);
    expect(loadRun()).toEqual(nghi);
  });

  it('Làm tiếp: chỉ ghi một lần dù app đang chờ, đang đếm thêm hay đã tự nghỉ', () => {
    for (const chuan of [(): void => undefined, () => void enterGrace(loadRun()!), () => void enterOvertime(loadRun()!), () => void sauPhien('nghi')]) {
      phien(25);
      chuan();
      expect(sauPhien('tiep')).toBe(true);
      expect(phut()).toEqual([25]);
      expect(loadRun()).toMatchObject({ phase: 'work', title: 'Toán', total: 1500 });
      expect(ketRaw()).toBeNull();
    }
  });

  it('phiên còn đang chạy hoặc không có phiên thì không đụng vào', () => {
    const run = phien(5);
    expect(sauPhien('tiep')).toBe(false);
    expect(loadRun()).toEqual(run);
    saveRun(null);
    expect(sauPhien('nghi')).toBe(false);
  });
});

describe('báo ngay khi app đang mở', () => {
  it('gửi đủ thói quen và ngày để máy vẽ thẻ có chuỗi ngày', async () => {
    vi.stubGlobal('Notification', { permission: 'granted' });
    const r = { key: 'habit:q:2026-12-28:690', fire_at: '2026-12-28T04:30:00.000Z', title: 'Đọc sách', body: '', url: '/hom-nay', kind: 'habit' as const, habitId: 'q', date: '2026-12-28', start: 690 };
    await hienNgay({ ...noticePayloadForReminder(r), nhac: r });
    vi.unstubAllGlobals();
    expect(may.hien).toMatchObject({ ma: r.key, loai: 'habit', habitId: 'q', ngay: '2026-12-28' });
  });
});

describe('bảng cho widget', () => {
  it('đủ 7 ngày, có buổi lặp, theo thứ tự giờ; việc chưa có giờ ở cuối', () => {
    dat([viec('muon', { start: 900 }), viec('sang', { start: 480, status: 'done' }), viec('khong-gio', { start: undefined }), viec('hop', { status: 'inbox', date: undefined, start: undefined })]);
    const b = bangMay(useStore.getState().data, today(), 'kho', 'an');
    expect(Object.keys(b.ngay)).toHaveLength(SO_NGAY);
    expect(b.ngay[today()].viec.map((v) => [v.id, v.g, v.xong])).toEqual([['sang', 480, true], ['muon', 900, false], ['khong-gio', -1, false]]);
    expect(b.ngay[addDays(today(), 1)].viec).toEqual([]);
    expect(b.chu).toBe('A');
  });

  it('thói quen kèm chuỗi tới hôm trước và sáu ngày trước đó; số phút tập trung hôm nay', () => {
    const t = today();
    const d = useStore.getState().data;
    const quen = { ...d.habits[0], id: 'q', name: 'Đọc sách', perWeek: 7, log: { [addDays(t, -4)]: true, [addDays(t, -2)]: true, [addDays(t, -1)]: true, [t]: true } } as (typeof d.habits)[number];
    const b = bangMay({ ...d, habits: [quen], focus: [{ id: 'f', date: t, start: 480, minutes: 45, title: 'Toán', labelId: '' }] }, t, 'kho', 'an');
    expect(b.ngay[t].quen).toEqual([{ id: 'q', ten: 'Đọc sách', xong: true, chuoi: 2, tuan: '001011' }]);
    expect(b.ngay[addDays(t, 1)].quen[0]).toMatchObject({ xong: false, chuoi: 3, tuan: '010111' });
    expect(b.ngay[t].phut).toBe(45);
    expect(b.muc).toBe(d.settings.focusGoalMinutes);
  });
});

describe('link mở app', () => {
  it('nhận mã đăng nhập, link phòng, lối tắt của Nhịp; bỏ link lạ', () => {
    expect(duongTrongApp('vn.io.nhip.app://dang-nhap?code=abc')).toEqual({ code: 'abc' });
    expect(duongTrongApp('vn.io.nhip.app://dang-nhap?error=access_denied')).toEqual({ code: null });
    expect(duongTrongApp('vn.io.nhip.app://mo/tap-trung?min=25&go=1')).toEqual({ di: '/tap-trung?min=25&go=1' });
    expect(duongTrongApp('https://nhip.io.vn/phong/ab12?x=1')).toEqual({ di: '/phong/ab12?x=1' });
    expect(duongTrongApp('https://nhip.io.vn.evil.com/phong/a')).toBeNull();
    expect(duongTrongApp('vn.io.nhip.app://mox/a')).toBeNull();
  });
});
