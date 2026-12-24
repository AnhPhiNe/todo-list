import { datMayPhong, type MayPhong } from '../store/phong';
import { PHONG_TOI_DA } from './phong';

/**
 * Máy chủ phòng giả, chỉ có ở bản chạy thử và test: mở app với ?phongthu=1 (hoặc =8 cho đủ người, =0 để tắt).
 * Bốn người bạn giả, cùng luật và cùng dạng dữ liệu với study_rooms.sql.
 */
interface Nguoi { id: string; name: string; owner?: boolean; state: string; ends_at: string | null; session_at: string | null; today: number; week: number; rank: number | null; stars: number | null; cheered: boolean; photo?: string }

const phut = (n: number) => new Date(Date.now() + n * 60000).toISOString();
const BAN: Array<[string, number, number, number, number, number]> = [
  // tên, còn bao nhiêu phút, hôm nay, tuần này, hạng, sao
  ['Minh Anh', 18, 95, 255, 3, 1],
  ['Khoa', 0, 40, 130, 2, 1],
  ['Thảo', 41, 60, 210, 4, 1],
  ['Bảo Trân', 7, 25, 95, 0, 3],
  ['Đức', 0, 0, 80, 0, 1],
  ['Hà My', 33, 50, 190, 5, 2],
  ['Tuấn', 12, 30, 60, 1, 1],
];
const banGia = (n: number): Nguoi[] =>
  BAN.slice(0, n).map(([name, con, today, week, rank, stars], i) => ({ id: `ban-${i}`, name, state: con ? 'study' : 'idle', ends_at: con ? phut(con) : null, session_at: con ? phut(con - 50) : null, today, week, rank, stars, cheered: false }));

/** Người ở phòng mở: tên máy chủ đặt, không có số phút hôm nay hay tuần này. */
const LA: Array<[string, number, number, number]> = [['Trăng Nhỏ', 18, 3, 1], ['Sóng Êm', 41, 1, 3], ['Mây Trôi', 0, 1, 1], ['Đèn Nhỏ', 7, 4, 1], ['Gió Sớm', 33, 0, 2], ['Sao Khuya', 12, 5, 1], ['Lá Xa', 22, 2, 1]];
const laGia = (n: number): Nguoi[] =>
  LA.slice(0, n).map(([name, con, rank, stars], i) => ({ id: `la-${i}`, name, state: con ? 'study' : 'idle', ends_at: con ? phut(con) : null, session_at: con ? phut(con - 50) : null, today: 0, week: 0, rank, stars, cheered: false }));

/** soMo: mấy người lạ đang ở phòng mở, null là máy chủ chưa bật phòng mở. */
export function phongGia(soBan = 4, soMo: number | null = 4): MayPhong & { coVuMo: () => void; matCho: () => void; doiPhong: (f: (p: { ban: Nguoi[]; cheers: string[] }) => void) => void; mang: boolean } {
  let phong: { name: string; code: string; owner: boolean; ban: Nguoi[]; cheers: string[] } | null = null;
  let toi: Nguoi | null = null;
  const la = laGia(soMo ?? 0);
  let ghe: Nguoi | null = null;
  let soCoVu = 0;
  const nghe = new Set<() => void>();
  const bao = () => nghe.forEach((f) => f());
  const nguoiMoi = (name: string): Nguoi => ({ id: 'toi', name, state: 'idle', ends_at: null, session_at: null, today: 0, week: 0, rank: null, stars: null, cheered: false });
  const ma = () => Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const pin = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  let maSo = '482915';
  let hienAnh = true;
  let maNhap = '';
  const m = {
    mang: true,
    /** một người lạ vừa cổ vũ mình */
    coVuMo: () => {
      soCoVu += 1;
      bao();
    },
    /** đóng app lâu nên máy chủ bỏ chỗ */
    matCho: () => {
      ghe = null;
    },
    doiPhong: (f: (p: { ban: Nguoi[]; cheers: string[] }) => void) => {
      if (phong) f(phong);
      bao();
    },
    nghe: (_id: string, coDoi: () => void) => {
      nghe.add(coDoi);
      return () => void nghe.delete(coDoi);
    },
    goi: async (ham: string, t: Record<string, unknown> = {}) => {
      if (!m.mang) return { data: null, error: { message: 'Failed to fetch' } };
      const ok = (data: unknown) => ({ data: structuredClone(data), error: null });
      const b = phong?.ban.find((x) => x.id === t.p_member);
      if (ham.startsWith('open_room') && soMo === null) return { data: null, error: { code: 'PGRST202' } };
      const l = la.find((x) => x.id === t.p_member);
      switch (ham) {
        case 'open_room_count':
          return ok(la.filter((x) => x.state === 'study').length);
        case 'open_room_join':
          if (!ghe) soCoVu = 0;
          ghe ??= nguoiMoi('Thuyền Xanh');
          return ok('ok');
        case 'open_room_state':
          return ok(ghe && { id: 'mo-thu', now: phut(0), cheer_count: soCoVu, members: [...la.map((x) => ({ ...x, me: false })), { ...ghe, me: true }].map(({ today: _t, week: _w, ...x }) => x) });
        case 'open_room_status':
          if (!ghe) return ok('no_room');
          if (t.p_state === 'study' && t.p_session_at !== ghe.session_at) soCoVu = 0;
          ghe = { ...ghe, state: String(t.p_state), session_at: t.p_state === 'study' ? String(t.p_session_at) : ghe.session_at, ends_at: t.p_state === 'idle' ? null : (t.p_ends_at as string | null), rank: t.p_rank as number | null, stars: t.p_stars as number | null };
          return ok('ok');
        case 'open_room_leave':
          ghe = null;
          return ok('ok');
        case 'open_room_cheer':
          if (!l) return ok('gone');
          if (l.state !== 'study') return ok('not_studying');
          l.cheered = true;
          return ok('ok');
        case 'study_room_state':
          return ok(phong && toi && { id: 'phong-thu', name: phong.name, code: phong.code, pin: maSo, owner: phong.owner, now: phut(0), cheers: phong.cheers, members: [{ ...toi, me: true, owner: phong.owner }, ...phong.ban.map((x, i) => ({ ...x, me: false, owner: !phong!.owner && i === 0 }))] });
        case 'study_room_create':
          phong = { name: String(t.p_name), code: ma(), owner: true, ban: [], cheers: [] };
          toi = nguoiMoi(String(t.p_my_name));
          return ok('ok');
        case 'photo_shown':
          return ok(hienAnh);
        case 'set_photo_shown':
          hienAnh = t.p_shown === true;
          return ok('ok');
        case 'study_room_pin_try':
          maNhap = String(t.p_pin);
          return ok(null);
        case 'study_room_pin_found':
          return ok(maNhap === '000000' ? { status: 'wait' } : maNhap === '111111' ? { status: 'broken' } : { status: 'ok', code: 'abcdef123456' });
        case 'study_room_peek': {
          const c = String(t.p_code);
          if (phong?.code === c) return ok({ status: 'member', name: phong.name });
          if (c.startsWith('dead')) return ok({ status: 'broken' });
          const ban = banGia(soBan);
          return ok({ status: c.startsWith('full') || ban.length >= PHONG_TOI_DA || c.startsWith('fff') ? 'full' : 'ok', name: 'Ôn thi cuối kỳ', inviter: 'Minh Anh', count: ban.length, studying: ban.filter((x) => x.state === 'study').length, my_room: phong?.name ?? null });
        }
        case 'study_room_join':
          if (phong && !t.p_switch) return ok('other_room');
          phong = { name: 'Ôn thi cuối kỳ', code: String(t.p_code), owner: false, ban: banGia(soBan), cheers: [] };
          toi = nguoiMoi(String(t.p_my_name));
          return ok('ok');
        case 'study_room_leave':
          phong = toi = null;
          return ok('ok');
        case 'study_room_status':
          if (!phong || !toi) return ok('no_room');
          if (t.p_state === 'study' && t.p_session_at !== toi.session_at) phong.cheers = [];
          toi = { ...toi, state: String(t.p_state), session_at: t.p_state === 'study' ? String(t.p_session_at) : toi.session_at, ends_at: t.p_state === 'idle' ? null : (t.p_ends_at as string | null), today: Number(t.p_today), week: Number(t.p_week), rank: t.p_rank as number | null, stars: t.p_stars as number | null };
          return ok('ok');
        case 'study_room_new_link':
          if (!phong?.owner) return ok('not_owner');
          phong.code = ma();
          maSo = pin();
          return ok('ok');
        case 'study_room_kick':
          if (!phong?.owner) return ok('not_owner');
          if (!b) return ok('gone');
          phong.ban = phong.ban.filter((x) => x !== b);
          phong.code = ma();
          maSo = pin();
          return ok('ok');
        case 'study_room_cheer':
          if (!b) return ok('gone');
          if (b.state !== 'study') return ok('not_studying');
          b.cheered = true;
          return ok('ok');
        default:
          return { data: null, error: { code: 'PGRST202' } };
      }
    },
  };
  return m;
}

/** Bật máy chủ giả trong bản chạy thử; để ở window cho kịch bản chụp ảnh điều khiển. */
export function batPhongGia(soBan: number, soMo: number | null = 4): void {
  const m = phongGia(soBan, soMo);
  (window as unknown as { __phong: unknown }).__phong = m;
  datMayPhong(m);
}
