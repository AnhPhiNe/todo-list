import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { docNhanVat, ghiNhanVat, type NhanVat } from '../lib/nhanVat';
import { buPhong, dangHoc, docPhong, gioCuaToi, hangGui, trangThaiPhien, type GuiPhong, type HenPhong, type Phong, type ThanhVien } from '../lib/phong';
import { nhacHen } from '../lib/henPhong';
import { computeReminders, notifyOf, type Reminder } from '../lib/reminders';
import { today } from '../lib/time';
import { useAuth } from './auth';
import { loadRun } from './focus';
import { useStore } from './store';
import { workspaceAccount, workspaceKey } from './workspace';

/** Đường tới máy chủ phòng: gọi hàm, và nghe tín hiệu "có thay đổi". Bản thử (phongGia.ts) thay được cả hai. */
export interface MayPhong {
  goi(ham: string, thamSo?: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  nghe(phongId: string, coDoi: () => void): () => void;
}

const that: MayPhong | null = supabase && {
  goi: async (ham, thamSo) => await supabase!.rpc(ham, thamSo),
  nghe: (id, coDoi) => {
    const kenh = supabase!.channel(`phong:${id}`, { config: { private: true } });
    let bo = false;
    // kênh riêng cần thẻ đăng nhập trước khi mở
    void supabase!.realtime.setAuth().then(() => {
      if (bo) return;
      // vừa nối (hoặc nối lại) thì hỏi lại một lần, vì có thể đã lỡ tín hiệu
      kenh.on('broadcast', { event: 'doi' }, coDoi).subscribe((s) => s === 'SUBSCRIBED' && coDoi());
    });
    return () => {
      bo = true;
      void supabase!.removeChannel(kenh);
    };
  },
};

let may: MayPhong | null = that;
/** Bản chạy thử và test: dùng máy chủ giả, không cần đăng nhập. */
export function datMayPhong(m: MayPhong | null): void {
  may = m ?? that;
  usePhong.setState({ gia: m !== null });
}

/**
 * chua: chưa hỏi máy chủ; xong: đã biết (phong null là chưa ở phòng nào);
 * loi: không hỏi được (mất mạng), phong là bản nhớ lần trước; chuaMo: máy chủ chưa có phòng học.
 */
export type TaiPhong = 'chua' | 'xong' | 'loi' | 'chuaMo';

interface PhongState {
  tai: TaiPhong;
  phong: Phong | null;
  /** tăng một mỗi khi có người vừa cổ vũ mình */
  sang: number;
  /** bạn vừa vào phòng, mỗi lần một vật mới */
  vua: { ten: string[] } | null;
  gia: boolean;
}
export const usePhong = create<PhongState>(() => ({ tai: 'chua', phong: null, sang: 0, vua: null, gia: false }));

const NHO_KEY = 'nhip-phong';
const GUI_KEY = 'nhip-phong-phien';
const doc = <T,>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(workspaceKey(k)) ?? 'null') as T | null;
  } catch {
    return null;
  }
};
const ghi = (k: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(workspaceKey(k));
    else localStorage.setItem(workspaceKey(k), JSON.stringify(v));
  } catch {
    /* không nhớ được thì lần sau hỏi lại máy chủ */
  }
};

/** Đổi tài khoản hoặc đăng xuất: quên phòng của người trước. */
export function quenPhong(): void {
  guiCuoi = '';
  daDay = false;
  window.clearTimeout(henDo);
  henDo = 0;
  useDo.setState({ cho: null });
  usePhong.setState({ tai: 'chua', phong: null, sang: 0, vua: null });
}

export const dungDuocPhong = (): boolean => !!may && (usePhong.getState().gia || !!useAuth.getState().user);

export type KetQua = 'ok' | 'loi' | 'chuaMo' | (string & {});

export async function goi(ham: string, thamSo?: Record<string, unknown>): Promise<{ data: unknown; loi: 'loi' | 'chuaMo' | null }> {
  if (!may) return { data: null, loi: 'chuaMo' };
  try {
    const { data, error } = await may.goi(ham, thamSo);
    if (!error) return { data, loi: null };
    // PGRST202: máy chủ chưa có hàm này
    return { data: null, loi: error.code === 'PGRST202' ? 'chuaMo' : 'loi' };
  } catch {
    return { data: null, loi: 'loi' };
  }
}

const CHUONG_KEY = 'nhip-phong-chuong';
/** Chuông khi có bạn vào phòng, mặc định bật; nhớ trên máy này. */
export const chuongPhong = (): boolean => doc<boolean>(CHUONG_KEY) !== false;
export const datChuongPhong = (bat: boolean): void => ghi(CHUONG_KEY, bat ? null : false);

let luot = 0;
/** Có khi đang nghe phòng: hẹn tải lại, gộp với các tín hiệu tới cùng lúc. */
let henTai: (() => void) | null = null;
/** đang tự bấm Rời hẳn phòng */
let tuRoi = false;
/** Hỏi lại máy chủ. Nhiều lần gọi chồng nhau thì chỉ lần cuối được ghi. */
export async function taiPhong(): Promise<void> {
  if (!dungDuocPhong()) return;
  const l = ++luot;
  const tk = workspaceAccount();
  const { data, loi } = await goi('study_room_state');
  if (l !== luot || tk !== workspaceAccount()) return;
  if (loi) {
    usePhong.setState((s) => ({ tai: loi, phong: loi === 'loi' ? (s.phong ?? buPhong(doc<Phong>(NHO_KEY))) : null }));
    return;
  }
  const phong = docPhong(data);
  const cu = usePhong.getState().phong ?? buPhong(doc<Phong>(NHO_KEY));
  const toi = phong?.members.find((m) => m.me);
  // chỉ so với phòng vừa thấy trong lần mở này, kẻo mở app ra là chuông reo cho người vào từ hôm qua
  const truoc = usePhong.getState().phong;
  const moi = phong && truoc?.id === phong.id ? phong.members.filter((m) => !m.me && !truoc.members.some((t) => t.id === m.id)).map((m) => m.name) : [];
  const them = !!phong && !!cu && cu.id === phong.id && phong.cheers.length > cu.cheers.length && !!toi && dangHoc(toi, Date.now());
  ghi(NHO_KEY, phong);
  usePhong.setState((s) => ({ tai: 'xong', phong, sang: s.sang + (them ? 1 : 0), vua: moi.length ? { ten: moi } : s.vua }));
  if (phong) dayDo(toi);
  // chủ phòng mời ra (hoặc rời ở máy khác): nói rõ, không để phòng tự dưng biến mất
  if (cu && !phong && !tuRoi) useStore.getState().say(`Bạn không còn ở phòng “${cu.name}”. Muốn vào lại thì nhờ chủ phòng gửi link mới.`);
}

/** Gọi một hàm rồi tải lại phòng. */
async function lam(ham: string, thamSo?: Record<string, unknown>): Promise<KetQua> {
  const { data, loi } = await goi(ham, thamSo);
  if (loi) return loi;
  await taiPhong();
  return typeof data === 'string' ? data : 'loi';
}

export async function taoPhong(ten: string, tenToi: string): Promise<KetQua> {
  const r = await lam('study_room_create', { p_name: ten, p_my_name: tenToi });
  if (r === 'ok') await guiTrangThai(true);
  return r;
}
export async function vaoPhong(code: string, tenToi: string, doiPhong = false): Promise<KetQua> {
  const r = await lam('study_room_join', { p_code: code, p_my_name: tenToi, p_switch: doiPhong });
  if (r === 'ok') await guiTrangThai(true);
  return r;
}
export async function roiPhong(): Promise<KetQua> {
  tuRoi = true;
  try {
    return await lam('study_room_leave');
  } finally {
    tuRoi = false;
  }
}
export const doiLink = (): Promise<KetQua> => lam('study_room_new_link');
export const moiRa = (id: string): Promise<KetQua> => lam('study_room_kick', { p_member: id });
export const coVu = (id: string, cau: number): Promise<KetQua> => lam('study_room_cheer', { p_member: id, p_phrase: cau });

/* Bộ đồ: máy chủ giữ bản chính để đổi máy vẫn còn; máy này nhớ thêm một bản cho lúc chưa có máy chủ. */
const DO_KEY = 'nhip-nhan-vat';
/** Màn phòng học đã phủ kín trang: lúc đó hồ phía sau mới được nghỉ, kẻo trong lúc chờ người dùng thấy nền trống. */
export const useManPhong = create<{ kin: boolean }>(() => ({ kin: false }));
/** bộ trên máy này còn chờ gửi (mất mạng, hoặc đóng app ngay sau khi đổi) */
const CHUA_KEY = 'nhip-nhan-vat-cho';
const conCho = () => doc<boolean>(CHUA_KEY) === true;
/** vừa đổi mà máy chủ chưa nhận xong; hiện ngay cho người đổi thấy */
export const useDo = create<{ cho: NhanVat | null }>(() => ({ cho: null }));
/** Bộ đang hiện của mình: vừa chọn, rồi máy chủ, rồi máy này, rồi con phát sẵn. */
export const nhanVatToi = (m: Pick<ThanhVien, 'nv' | 'daChon'>, cho: NhanVat | null): NhanVat => cho ?? (m.daChon && !conCho() ? m.nv : (docNhanVat(doc<string>(DO_KEY)) ?? m.nv));
let henDo = 0;
let lanDo = 0;
export function doiDo(nv: NhanVat): void {
  useDo.setState({ cho: nv });
  ghi(DO_KEY, ghiNhanVat(nv));
  ghi(CHUA_KEY, true);
  // bấm thử nhiều món liền nhau thì chỉ gửi bộ cuối
  window.clearTimeout(henDo);
  henDo = window.setTimeout(() => {
    henDo = 0;
    void guiDo(nv);
  }, 900);
}
/** Tải lại phòng mở đang ngồi, trả về mình trong đó (phongMo.ts đăng ký, vì nó dùng lại tệp này). */
let taiMo: () => Promise<ThanhVien | undefined> = async () => undefined;
export const datTaiMo = (f: typeof taiMo): void => {
  taiMo = f;
};
let dangGui = 0;
async function guiDo(nv: NhanVat): Promise<void> {
  const l = ++lanDo;
  const tk = workspaceAccount();
  const ma = ghiNhanVat(nv);
  dangGui++;
  const { data, loi } = await goi('set_room_look', { p_look: ma }).finally(() => dangGui--);
  // mất mạng thì vẫn ghi là chưa gửi, lần tải phòng sau dayDo gửi lại
  if (loi === 'loi' || tk !== workspaceAccount()) return;
  if (doc<string>(DO_KEY) === ma) ghi(CHUA_KEY, null);
  if (data !== 'ok') return;
  // máy chủ đã nhận: để phòng đang xem mang bộ này về rồi mới thôi giữ, kẻo nháy về bộ cũ
  const moi = await taiMo();
  if (usePhong.getState().phong) await taiPhong();
  if (moi && ghiNhanVat(moi.nv) !== ma) return;
  if (l === lanDo && useDo.getState().cho === nv) useDo.setState({ cho: null });
}
let daDay = false;
/** Bộ trên máy này máy chủ chưa có: chọn từ trước khi máy chủ biết nhớ (gửi một lần), hoặc lần gửi trước bị hỏng (gửi tới khi được). */
export function dayDo(toi: ThanhVien | undefined): void {
  const nho = docNhanVat(doc<string>(DO_KEY));
  if (!toi || !nho || henDo || dangGui) return;
  if (conCho()) {
    const nv = useDo.getState().cho ?? nho;
    useDo.setState({ cho: nv });
    return void guiDo(nv);
  }
  if (toi.daChon || daDay || useDo.getState().cho) return;
  daDay = true;
  void guiDo(nho);
}

/** Lịch nhắc của app cộng giờ hẹn học của phòng, theo thứ tự thời gian. */
export function moiNhac(tu = Date.now()): Reminder[] {
  const { data } = useStore.getState();
  const hen = nhacHen(usePhong.getState().phong, tu);
  const ds = computeReminders(data, new Date(), notifyOf(data), tu);
  return hen.length ? [...ds, ...hen].sort((a, b) => (a.fire_at < b.fire_at ? -1 : 1)) : ds;
}
/** Đổi khi giờ hẹn đổi: để nơi hẹn nhắc biết mà hẹn lại. */
export const khoaHen = (s: PhongState): string => (s.phong?.hen ? JSON.stringify([s.phong.id, s.phong.name, s.phong.hen]) : '');

/* Rủ cả phòng và hẹn giờ */
export const ruCaPhong = (phut: number): Promise<KetQua> => lam('study_room_call', { p_minutes: phut });
export const vaoCung = (id: string): Promise<KetQua> => lam('study_room_call_join', { p_call: id });
export const ketRu = (id: string, batDau: boolean): Promise<KetQua> => lam('study_room_call_end', { p_call: id, p_go: batDau });
export const datHen = (h: HenPhong | null): Promise<KetQua> => lam('study_room_plan', { p_time: h?.time ?? null, p_days: h?.days ?? null, p_minutes: h?.minutes ?? null });

/** Mã 6 số thành mã trong link. `broken`: không có phòng này; `wait`: nhập sai nhiều quá, phải đợi. */
export async function timMa(pin: string): Promise<{ status: 'ok' | 'broken' | 'wait' | 'loi' | 'chuaMo'; code: string }> {
  // hai lần gọi: lần đầu máy chủ chỉ đếm, lần sau mới trả lời, để không ai dò mã mà tránh được bộ đếm
  const nhap = await goi('study_room_pin_try', { p_pin: pin });
  if (nhap.loi) return { status: nhap.loi, code: '' };
  const { data, loi } = await goi('study_room_pin_found');
  const o = (data ?? {}) as Record<string, unknown>;
  return { status: loi ?? (o.status === 'ok' || o.status === 'wait' ? o.status : 'broken'), code: String(o.code ?? '') };
}

export interface XemPhong {
  status: 'ok' | 'full' | 'broken' | 'member' | 'loi' | 'chuaMo';
  name: string;
  inviter: string;
  count: number;
  studying: number;
  /** phòng đang ở, nếu vào phòng này thì phải rời */
  myRoom: string;
}
export async function xemLink(code: string): Promise<XemPhong> {
  const { data, loi } = await goi('study_room_peek', { p_code: code });
  const o = (data ?? {}) as Record<string, unknown>;
  const st = o.status;
  return {
    status: loi ?? (st === 'ok' || st === 'full' || st === 'member' ? st : 'broken'),
    name: String(o.name ?? ''),
    inviter: String(o.inviter ?? ''),
    count: Number(o.count ?? 0),
    studying: Number(o.studying ?? 0),
    myRoom: String(o.my_room ?? ''),
  };
}

/** Phiên trên máy này: mốc bắt đầu giữ nguyên khi tạm dừng, thêm giờ hay sang nghỉ. */
export function trangThaiMay(now: number): Pick<GuiPhong, 'state' | 'het' | 'phien'> & { cuaMay: boolean } {
  const run = loadRun();
  const { state, het } = trangThaiPhien(run, now);
  const nho = doc<{ at: number }>(GUI_KEY);
  if (run && !run.ended && run.phase === 'work') {
    const at = nho?.at ?? Math.min(now, run.end - run.total * 1000);
    if (!nho) ghi(GUI_KEY, { at });
    return { state, het, phien: at, cuaMay: true };
  }
  if (nho) ghi(GUI_KEY, null);
  return { state, het, phien: null, cuaMay: state !== 'idle' || nho !== null };
}

let guiCuoi = '';
/** Phòng trên máy chủ đã ghi đúng trạng thái này chưa. Giờ lệch dưới 5 giây là do đổi đồng hồ. */
const daGhi = (t: ThanhVien, v: GuiPhong): boolean => {
  const gan = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 5000);
  return t.state === v.state && t.today === v.today && t.week === v.week && t.rank === v.rank && t.stars === v.stars && gan(t.het, v.het) && (v.state !== 'study' || gan(t.phien, v.phien));
};
/** Báo cho phòng: đang học hay nghỉ, còn bao lâu, số phút hôm nay và tuần này. Không đổi gì thì không gửi. */
export async function guiTrangThai(ep = false): Promise<void> {
  const { phong, tai } = usePhong.getState();
  if (!phong || !dungDuocPhong()) return;
  const now = Date.now();
  const data = useStore.getState().data;
  const { cuaMay, ...m } = trangThaiMay(now);
  const toi = phong.members.find((x) => x.me);
  // máy này không chạy phiên nào mà phòng đang ghi mình học: phiên đó ở máy khác, giữ nguyên
  const khac = m.state === 'idle' && !cuaMay && guiCuoi === '' && toi && toi.state !== 'idle' && (toi.het === null || toi.het > now);
  const v = { ...(khac ? { state: toi.state, het: toi.het, phien: toi.phien } : m), ...gioCuaToi(data, today()), ...hangGui(data) };
  const khoa = JSON.stringify([phong.id, v]);
  if (!ep && khoa === guiCuoi) return;
  // vừa hỏi phòng xong mà máy chủ đã ghi đúng: không gửi, để cả phòng khỏi tải lại
  if ((ep || guiCuoi === '') && tai === 'xong' && toi && daGhi(toi, v)) {
    if (!khac) guiCuoi = khoa;
    return;
  }
  const iso = (t: number | null) => (t === null ? null : new Date(t + phong.lech).toISOString());
  const { data: r, loi } = await goi('study_room_status', {
    p_state: v.state,
    p_session_at: iso(v.phien),
    p_ends_at: iso(v.het),
    p_today: v.today,
    p_week: v.week,
    p_rank: v.rank,
    p_stars: v.stars,
  });
  if (loi) return; // có mạng lại thì PhongDongBo gửi lại
  if (!khac) guiCuoi = khoa;
  if (r === 'no_room') guiCuoi = '';
  // đang nghe phòng thì tín hiệu của chính lần gửi này cũng gọi tải lại: gộp làm một
  if (henTai) henTai();
  else await taiPhong();
}

/** Nghe thay đổi của phòng đang xem; gộp các tín hiệu dồn dập thành một lần hỏi. */
export function nghePhong(id: string, taiLai: () => Promise<void> = taiPhong): () => void {
  let hen = 0;
  const gop = () => {
    window.clearTimeout(hen);
    hen = window.setTimeout(() => void taiLai(), 250);
  };
  const bo = may?.nghe(id, gop);
  if (taiLai === taiPhong) henTai = gop;
  return () => {
    window.clearTimeout(hen);
    if (henTai === gop) henTai = null;
    bo?.();
  };
}

/* Bấm link mời khi chưa đăng nhập: nhớ mã để đăng nhập xong vào thẳng phòng đó. */
const CHO_KEY = 'nhip-phong-cho';
const CHO_HAN = 3600_000;
export function nhoLinkCho(code: string): void {
  try {
    localStorage.setItem(CHO_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* người dùng bấm lại link là được */
  }
}
export function layLinkCho(now = Date.now()): string | null {
  try {
    const o = JSON.parse(localStorage.getItem(CHO_KEY) ?? 'null') as { code?: unknown; at?: unknown } | null;
    localStorage.removeItem(CHO_KEY);
    return o && typeof o.code === 'string' && typeof o.at === 'number' && now - o.at < CHO_HAN ? o.code : null;
  } catch {
    return null;
  }
}
