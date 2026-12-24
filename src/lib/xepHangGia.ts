import { datMayBang, type GoiBang } from '../store/xepHang';
import { today } from './time';
import { gonTen, loiTen, type LoaiBang } from './xepHang';

/**
 * Máy chủ xếp hạng giả, chỉ có ở bản chạy thử và test. Cùng dạng dữ liệu với leaderboard.sql.
 * kieu: chua | co | top | it (7 người) | mot (chỉ mình bạn) | vang (đầu tuần) | doi (tên bị báo) | cam | admin
 */
interface Nguoi { id: string; name: string; rank: number | null; focus: number; days: number; photo?: string; me?: boolean; reported?: boolean }

const TEN = ['Sao Khuya', 'Gia Hân', 'Đèn Nhỏ', 'Mây Trôi', 'Minh Khôi', 'Trăng Non', 'Thảo Vy', 'Gió Sớm', 'Đá Cuội', 'Hoàng Long', 'Lá Phong', 'Sóng Êm', 'Ngọc Mai', 'Mưa Rào', 'Bảo Trân', 'Hải Đăng', 'Quả Thông', 'Thu Hà', 'Hạt Mưa', 'Đức Anh', 'Cầu Gỗ', 'Tuấn Kiệt', 'Nguyễn Hữu Đức'];
const PHUT = [2520, 2415, 2290, 2105, 1980, 1935, 1850, 1790, 1725, 1680];
const HANG_MAU = [7, 5, 6, 4, 5, 3, 4, 6, 3, 4, 2, null, 1, 3, 2];

function dsGia(soNguoi: number): Nguoi[] {
  return Array.from({ length: soNguoi }, (_, i) => ({
    id: `ng-${i}`,
    name: i < TEN.length ? TEN[i] : `${TEN[(i * 7) % 20]} ${i % 97}`,
    rank: HANG_MAU[i % HANG_MAU.length],
    focus: PHUT[i] ?? Math.max(15, 1660 - (i - 9) * 6),
    days: Math.max(1, 28 - Math.floor(i / 6)),
  }));
}

export function bangGia(kieu: string): { goi: GoiBang; mang: boolean } {
  const ds = dsGia(kieu === 'mot' ? 0 : kieu === 'it' ? 6 : 360);
  let toi: Nguoi | null = kieu === 'chua' ? null : { id: 'toi', name: 'Thuyền Xanh', rank: 2, focus: kieu === 'top' ? 1860 : 400, days: kieu === 'top' ? 28 : 18, me: true };
  let renamed = kieu === 'doi';
  const admin = kieu === 'admin';
  const cho = [
    { id: 'c1', name: 'Tên tục số 1', count: 5, last: new Date(Date.now() - 2 * 3600_000).toISOString(), held: true, xong: false },
    { id: 'c2', name: 'Gọi 0912', count: 3, last: new Date(Date.now() - 5 * 3600_000).toISOString(), held: true, xong: false },
    { id: 'c3', name: 'Mèo Ngủ Ngày', count: 1, last: new Date(Date.now() - 26 * 3600_000).toISOString(), held: false, xong: false },
  ];
  const me = () => ({ joined: !!toi, name: toi?.name ?? null, renamed, banned: kieu === 'cam', admin, waiting: admin ? cho.filter((c) => !c.xong).length : 0 });
  const m = {
    mang: true,
    goi: (async (ham, t = {}) => {
      if (!m.mang || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { data: null, error: { message: 'Failed to fetch' } };
      const ok = (data: unknown) => ({ data: structuredClone(data), error: null });
      switch (ham) {
        case 'leaderboard_me':
          return ok(me());
        case 'leaderboard_state': {
          const loai = t.p_board as LoaiBang;
          const tat = kieu === 'vang' && loai === 'focus' ? [] : [...ds, ...(toi?.focus && kieu !== 'cam' ? [toi] : [])];
          const xep = tat
            .map((x) => ({ ...x, score: loai === 'steady' ? x.days : x.focus, minutes: loai === 'steady' ? x.focus * 3 : x.focus }))
            .sort((a, b) => b.score - a.score || b.minutes - a.minutes)
            .map(({ focus: _f, days: _d, ...x }, i) => ({ ...x, n: i + 1, me: !!x.me, reported: !!x.reported }));
          const v = xep.find((x) => x.me)?.n;
          return ok({ total: xep.length, rows: xep.filter((x) => x.n <= 10 || xep.length < 20 || (v !== undefined && Math.abs(x.n - v) <= 2)), up: v && kieu !== 'chua' ? (kieu === 'top' ? 3 : 18) : 0, today: today(), me: me() });
        }
        case 'leaderboard_join': {
          const loi = loiTen(String(t.p_name));
          if (loi) return ok(loi);
          toi = { ...(toi ?? { id: 'toi', focus: 0, days: 0, me: true }), name: gonTen(String(t.p_name)), rank: t.p_rank as number | null };
          renamed = false;
          return ok('ok');
        }
        case 'leaderboard_leave':
          toi = null;
          return ok('ok');
        case 'leaderboard_sync': {
          if (!toi) return ok(null);
          const p = t.p_sessions as { id: string; minutes: number }[];
          if (kieu === 'chua') toi = { ...toi, focus: toi.focus + p.reduce((a, x) => a + x.minutes, 0), days: toi.days + p.length };
          return ok(Object.fromEntries(p.map((x) => [x.id, 'saved'])));
        }
        case 'leaderboard_report': {
          const x = ds.find((y) => y.id === t.p_member);
          if (!x) return ok('gone');
          x.reported = true;
          return ok('ok');
        }
        case 'leaderboard_review_list':
          return admin ? ok(cho.filter((c) => !c.xong)) : { data: null, error: { code: '42501' } };
        case 'leaderboard_review': {
          const c = cho.find((x) => x.id === t.p_member);
          if (c) c.xong = t.p_decision !== 'undo';
          return ok(c ? 'ok' : 'gone');
        }
        default:
          return { data: null, error: { code: 'PGRST202' } };
      }
    }) as GoiBang,
  };
  return m;
}

export function batBangGia(kieu: string): void {
  datMayBang(bangGia(kieu).goi);
}
