import { beforeEach, describe, expect, it, vi } from 'vitest';

const may = vi.hoisted(() => ({ tra: { tt: 'moi-nhat' } as unknown, goi: [] as string[] }));
vi.mock('./nhacApp', () => ({
  Nhip: {
    timBan: async () => (may.goi.push('tim'), may.tra),
    dungBanMoi: async () => void may.goi.push('dung'),
  },
}));
import { startRun } from './focus';
import { boQuaApk, dangDo, quayLai, timBan, useBan, VANG_LAU_MS } from './banMoi';
import { RUN_KEY } from '../store/focus';

const nay = { ma: 2, ten: '1.1', so: 1, cho: false };
const apk = { ma: 3, ten: '1.2', tai: 'https://nhip.io.vn/x.apk' };

beforeEach(async () => {
  localStorage.clear();
  document.body.innerHTML = '';
  may.tra = { tt: 'moi-nhat' };
  useBan.setState({ nay, dangTim: false, kq: null, apk: null, boQua: false });
  await timBan(true);
  may.goi = [];
});

describe('app tự cập nhật giao diện', () => {
  it('không hỏi liên tục, nhưng bấm Kiểm tra thì hỏi ngay; mất mạng thì lần sau thử lại', async () => {
    await timBan();
    expect(may.goi).toEqual([]);
    may.tra = { tt: 'loi' };
    await timBan(true);
    await timBan();
    expect(may.goi).toEqual(['tim', 'tim']);
  });

  it('đi vắng lâu mà không dở gì thì đổi bản; đang học, đang gõ hay đang mở bảng thì thôi', async () => {
    useBan.setState({ nay: { ...nay, cho: true } });
    await quayLai(VANG_LAU_MS - 1);
    expect(may.goi).not.toContain('dung');
    document.body.innerHTML = '<textarea>viết dở</textarea>';
    expect(dangDo()).toBe(true);
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(dangDo()).toBe(true);
    document.body.innerHTML = '<input value="">';
    localStorage.setItem(RUN_KEY, JSON.stringify(startRun({ phase: 'work', minutes: 25, title: '', labelId: 'hoc', work: 25, brk: 5 }, Date.now())));
    await quayLai(VANG_LAU_MS);
    expect(may.goi).not.toContain('dung');
    localStorage.removeItem(RUN_KEY);
    await quayLai(VANG_LAU_MS);
    expect(may.goi).toContain('dung');
  });

  it('bấm Để sau thì không báo lại APK đó, có APK mới hơn thì báo', async () => {
    may.tra = { tt: 'can-app', apk };
    await timBan(true);
    expect(useBan.getState()).toMatchObject({ boQua: false, apk });
    boQuaApk();
    await timBan(true);
    expect(useBan.getState().boQua).toBe(true);
    may.tra = { tt: 'can-app', apk: { ...apk, ma: 4 } };
    await timBan(true);
    expect(useBan.getState().boQua).toBe(false);
  });
});
