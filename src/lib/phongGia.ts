import { datMayPhong, type MayPhong } from '../store/phong';
import { PHONG_TOI_DA } from './phong';

/**
 * Máy chủ phòng giả, chỉ có ở bản chạy thử và test: mở app với ?phongthu=1 (hoặc =8 cho đủ người, =0 để tắt).
 * Bốn người bạn giả, cùng luật và cùng dạng dữ liệu với study_rooms.sql.
 */
interface Nguoi { id: string; name: string; owner?: boolean; state: string; ends_at: string | null; session_at: string | null; today: number; week: number; rank: number | null; stars: number | null; cheered: boolean; photo?: string; look?: string }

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
const DO_GIA = ['meo,trang,tai,do,khong,trang,len,reu', 'raica,xam,khong,mo,ram,khong,mua,do', 'vit,hong,noi,tim,tron,nocol,len,kem', 'vit,vang,hoa,do,khong,trang,yem,cham', 'gau,nau,la,reu,khong,khan,khong,mo', 'tho,trang,no,tim,khong,khan,khong,do', 'cao,cam,len,kem,vuong,khan,yem,reu'];
const banGia = (n: number): Nguoi[] =>
  BAN.slice(0, n).map(([name, con, today, week, rank, stars], i) => ({ id: `ban-${i}`, name, state: con ? 'study' : 'idle', ends_at: con ? phut(con) : null, session_at: con ? phut(con - 50) : null, today, week, rank, stars, cheered: false, look: DO_GIA[i] }));

/** Người ở phòng mở: tên máy chủ đặt, không có số phút hôm nay hay tuần này. */
const LA: Array<[string, number, number, number]> = [['Trăng Nhỏ', 18, 3, 1], ['Sóng Êm', 41, 1, 3], ['Mây Trôi', 0, 1, 1], ['Đèn Nhỏ', 7, 4, 1], ['Gió Sớm', 33, 0, 2], ['Sao Khuya', 12, 5, 1], ['Lá Xa', 22, 2, 1]];
const laGia = (n: number): Nguoi[] =>
  LA.slice(0, n).map(([name, con, rank, stars], i) => ({ id: `la-${i}`, name, state: con ? 'study' : 'idle', ends_at: con ? phut(con) : null, session_at: con ? phut(con - 50) : null, today: 0, week: 0, rank, stars, cheered: false, look: DO_GIA[6 - i] }));

/** chủ đề, chủ phòng, ai trong LA đang ngồi */
const CUA_GIA: Array<[number, string, number[]]> = [[1, 'Sao Khuya', [0, 1, 2, 4, 5, 6]], [3, 'Gió Sớm', [2, 4, 6]], [5, 'Lá Xa', [6, 3]]];

/** soMo: mấy người lạ đang ở phòng mở, null là máy chủ chưa bật phòng mở. */
export function phongGia(soBan = 4, soMo: number | null = 4): MayPhong & { coVuMo: () => void; vaoMo: () => void; dongCua: () => void; banRu: (phutHoc?: number) => void; matCho: () => void; doiPhong: (f: (p: { ban: Nguoi[]; cheers: string[] }) => void) => void; mang: boolean } {
  let phong: { name: string; code: string; owner: boolean; ban: Nguoi[]; cheers: string[] } | null = null;
  let toi: Nguoi | null = null;
  const la = laGia(soMo ?? 0);
  let ghe: Nguoi | null = null;
  let soCoVu = 0;
  /** phòng theo chủ đề của người lạ, và phòng đang ngồi (null là phòng chung) */
  const cua = (soMo ?? 0) >= 3 ? CUA_GIA.map(([topic, host, ds], i) => ({ id: `cua-${i}`, topic, host, mine: false, ban: laGia(7).filter((_, k) => ds.includes(k)).map((x) => ({ ...x, id: `${x.id}-${i}`, name: x.name })) })) : [];
  let phongMo: (typeof cua)[number] | null = null;
  const trongMo = () => (phongMo ? phongMo.ban : la);
  const nghe = new Set<() => void>();
  const bao = () => nghe.forEach((f) => f());
  const nguoiMoi = (name: string): Nguoi => ({ id: 'toi', name, state: 'idle', ends_at: null, session_at: null, today: 0, week: 0, rank: null, stars: null, cheered: false });
  const ma = () => Array.from({ length: 12 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join('');
  const pin = () => String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  let maSo = '482915';
  let hienAnh = true;
  let maNhap = '';
  let look: string | null = null;
  let hen: unknown = null;
  let ru: { id: string; by: string; minutes: number; starts_at: string; joined: string[] } | null = null;
  let soRu = 0;
  /** bạn đang rảnh lần lượt vào cùng, rồi cả nhóm bắt đầu */
  const banVao = (r: NonNullable<typeof ru>) => {
    phong?.ban
      .filter((x) => x.state !== 'study' && x.id !== r.by)
      .forEach((x, i) =>
        setTimeout(() => {
          if (ru !== r || Date.parse(r.starts_at) <= Date.now()) return;
          r.joined.push(x.id);
          bao();
        }, 1800 + i * 1700),
      );
    const chay = () => {
      if (ru !== r) return;
      if (Date.parse(r.starts_at) > Date.now()) return void setTimeout(chay, 300);
      phong?.ban.forEach((x) => {
        if (x.id === r.by || r.joined.includes(x.id)) Object.assign(x, { state: 'study', session_at: r.starts_at, ends_at: new Date(Date.parse(r.starts_at) + r.minutes * 60000).toISOString() });
      });
      bao();
    };
    setTimeout(chay, 300);
  };
  const m = {
    mang: true,
    /** một người lạ vừa cổ vũ mình */
    coVuMo: () => {
      soCoVu += 1;
      bao();
    },
    /** một người bạn rủ cả phòng */
    banRu: (phutHoc = 25) => {
      const x = phong?.ban[0];
      if (!x) return;
      ru = { id: `ru-${++soRu}`, by: x.id, minutes: phutHoc, starts_at: phut(0.2), joined: [] };
      banVao(ru);
      bao();
    },
    /** một người lạ vào phòng theo chủ đề mình đang ngồi */
    vaoMo: () => {
      phongMo?.ban.push({ ...laGia(7)[1]!, id: `khach-${phongMo.ban.length}` });
      bao();
    },
    /** chủ phòng đóng phòng đang ngồi */
    dongCua: () => {
      if (phongMo) cua.splice(cua.indexOf(phongMo), 1);
      ghe = null;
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
      const l = trongMo().find((x) => x.id === t.p_member);
      const mat = (ds: Nguoi[]) => ds.map((x) => ({ id: x.id, study: x.state === 'study', look: x.look }));
      switch (ham) {
        case 'open_room_count':
          return ok([...la, ...cua.flatMap((x) => x.ban)].filter((x) => x.state === 'study').length);
        case 'open_room_list':
          return ok({ studying: [...la, ...cua.flatMap((x) => x.ban)].filter((x) => x.state === 'study').length, common: mat(la), rooms: cua.filter((c) => c.ban.some((x) => x.state === 'study')).map((c) => ({ id: c.id, topic: c.topic, mine: c.mine, host: c.mine ? null : c.host, faces: mat(c.ban) })) });
        case 'open_room_create':
          phongMo = { id: `cua-${cua.length}`, topic: Number(t.p_topic), host: '', mine: true, ban: [] };
          cua.push(phongMo);
          ghe = nguoiMoi('Thuyền Xanh');
          return ok(phongMo.id);
        case 'open_room_sit': {
          const c = cua.find((x) => x.id === t.p_room);
          if (!c) return ok('gone');
          if (c.ban.length >= PHONG_TOI_DA) return ok('full');
          if (phongMo !== c || !ghe) ghe = nguoiMoi('Thuyền Xanh');
          phongMo = c;
          return ok('ok');
        }
        case 'open_room_kick':
          if (!phongMo?.mine) return ok('not_owner');
          if (!l) return ok('gone');
          phongMo.ban = phongMo.ban.filter((x) => x !== l);
          return ok('ok');
        case 'open_room_join':
          phongMo = null;
          if (!ghe) soCoVu = 0;
          ghe ??= nguoiMoi('Thuyền Xanh');
          return ok('ok');
        case 'open_room_state':
          return ok(ghe && { id: phongMo?.id ?? 'mo-thu', topic: phongMo?.topic ?? null, pin: '615208', owner: phongMo?.mine ?? false, now: phut(0), cheer_count: soCoVu, members: [...trongMo().map((x) => ({ ...x, me: false })), { ...ghe, look, me: true }].map(({ today: _t, week: _w, ...x }) => x) });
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
        case 'set_room_look':
          look = String(t.p_look);
          bao();
          return ok('ok');
        case 'study_room_call':
          if (!phong) return ok('no_room');
          if (ru && Date.parse(ru.starts_at) > Date.now()) return ok('busy');
          ru = { id: `ru-${++soRu}`, by: 'toi', minutes: Number(t.p_minutes), starts_at: phut(0.2), joined: [] };
          banVao(ru);
          return ok('ok');
        case 'study_room_call_join':
          if (!ru || ru.id !== t.p_call) return ok('gone');
          if (!ru.joined.includes('toi')) ru.joined.push('toi');
          return ok('ok');
        case 'study_room_call_end':
          if (!ru || ru.id !== t.p_call) return ok('gone');
          if (t.p_go) ru.starts_at = phut(0);
          else ru = null;
          return ok('ok');
        case 'study_room_plan':
          hen = t.p_time === null ? null : { time: t.p_time, days: t.p_days, minutes: t.p_minutes };
          return ok('ok');
        case 'study_room_state':
          return ok(phong && toi && { plan: hen, call: ru && Date.parse(ru.starts_at) > Date.now() - 120_000 ? ru : null, id: 'phong-thu', name: phong.name, code: phong.code, pin: maSo, owner: phong.owner, now: phut(0), cheers: phong.cheers, members: [{ ...toi, look, me: true, owner: phong.owner }, ...phong.ban.map((x, i) => ({ ...x, me: false, owner: !phong!.owner && i === 0 }))] });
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
