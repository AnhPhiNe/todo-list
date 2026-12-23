import { create } from 'zustand';
import { dangHoc, docPhong, hangGui, type Phong } from '../lib/phong';
import { goi, trangThaiMay, type KetQua, type TaiPhong } from './phong';
import { useStore } from './store';

/** Phòng mở "Vào học ngay": máy chủ tự xếp chỗ. Có chỗ khi đang mở trang, rời trang là trả chỗ. */
interface MoState {
  tai: TaiPhong;
  phong: Phong | null;
  /** tăng một mỗi khi có người vừa cổ vũ mình */
  sang: number;
}
const DAU: MoState = { tai: 'chua', phong: null, sang: 0 };
export const useMo = create<MoState>(() => DAU);

export const TEN_MO = 'Học cùng mọi người';
/** đang ngồi (hoặc đang xin chỗ); rời rồi thì kết quả về trễ bị bỏ */
let o = false;
let guiCuoi = '';
/** Vào, rời, vào lại liền nhau thì chạy lần lượt, để lần rời không gỡ nhầm chỗ mới. */
let hang: Promise<unknown> = Promise.resolve();
const lanLuot = <T,>(f: () => Promise<T>): Promise<T> => {
  const p = hang.then(f, f);
  hang = p.catch(() => undefined);
  return p;
};

/** Mấy người khác đang học ở phòng mở; null là máy chủ chưa bật hoặc không hỏi được. */
export async function demMo(): Promise<number | null> {
  const { data, loi } = await goi('open_room_count');
  return loi || typeof data !== 'number' ? null : data;
}

export function vaoMo(): Promise<void> {
  o = true;
  return lanLuot(async () => {
    if (!o) return;
    const { data, loi } = await goi('open_room_join');
    if (!o) return;
    if (loi || data !== 'ok') return useMo.setState({ tai: loi ?? 'loi' });
    guiCuoi = '';
    if (await tai()) await gui();
  });
}

export function roiMo(): Promise<void> {
  o = false;
  guiCuoi = '';
  useMo.setState(DAU);
  return lanLuot(async () => {
    if (!o) await goi('open_room_leave');
  });
}

/** Đọc phòng. false khi mất mạng hoặc máy chủ báo không còn chỗ. */
async function tai(): Promise<boolean> {
  const { data, loi } = await goi('open_room_state');
  if (!o) return false;
  if (loi) {
    useMo.setState({ tai: loi });
    return false;
  }
  const p = docPhong(data && { ...(data as object), name: TEN_MO, code: '' });
  if (!p) return false;
  const phong: Phong = { ...p, soCoVu: Number((data as { cheer_count?: unknown }).cheer_count) || 0 };
  const cu = useMo.getState().phong;
  const toi = phong.members.find((m) => m.me);
  const them = cu?.id === phong.id && phong.soCoVu! > (cu.soCoVu ?? 0) && !!toi && dangHoc(toi, Date.now());
  useMo.setState((s) => ({ tai: 'xong', phong, sang: s.sang + (them ? 1 : 0) }));
  return true;
}

/** Gửi trạng thái phiên trên máy này. Chỉ có giờ và hạng. */
async function gui(): Promise<'ok' | 'mat' | 'loi'> {
  const { phong } = useMo.getState();
  if (!phong) return 'mat';
  const now = Date.now();
  const { cuaMay, ...m } = trangThaiMay(now);
  const toi = phong.members.find((x) => x.me);
  // vừa mở trang, máy này không chạy phiên nào mà ghế đang ghi mình học: phiên đó ở máy khác, giữ nguyên
  if (m.state === 'idle' && !cuaMay && guiCuoi === '' && toi && toi.state !== 'idle' && (toi.het === null || toi.het > now)) return 'ok';
  const v = { ...m, ...hangGui(useStore.getState().data) };
  const khoa = JSON.stringify([phong.id, v]);
  if (khoa === guiCuoi) return 'ok';
  const iso = (t: number | null) => (t === null ? null : new Date(t + phong.lech).toISOString());
  const { data, loi } = await goi('open_room_status', { p_state: v.state, p_session_at: iso(v.phien), p_ends_at: iso(v.het), p_rank: v.rank, p_stars: v.stars });
  if (!o) return 'ok';
  if (loi) return 'loi';
  if (data === 'no_room') return 'mat';
  guiCuoi = khoa;
  await tai();
  return 'ok';
}

/** Cập nhật cả hai chiều. Mất chỗ vì đóng app lâu (hoặc chưa vào được) thì tự vào lại. */
export function capNhatMo(): Promise<void> {
  return lanLuot(async () => {
    if (!o) return;
    const co = await tai();
    if (co && (await gui()) !== 'mat') return;
    if (!o || (!co && useMo.getState().tai === 'chuaMo')) return;
    const { data, loi } = await goi('open_room_join');
    if (!o) return;
    if (loi || data !== 'ok') return useMo.setState({ tai: loi ?? 'loi' });
    guiCuoi = '';
    if (await tai()) await gui();
  });
}

/** Phiên hoặc hạng vừa đổi: báo cho phòng, không đổi gì thì không gửi. */
export const guiMo = (): Promise<void> =>
  lanLuot(async () => {
    if (o && useMo.getState().phong) await gui();
  });

export async function coVuMo(id: string, cau: number): Promise<KetQua> {
  const { data, loi } = await goi('open_room_cheer', { p_member: id, p_phrase: cau });
  if (loi) return loi;
  await capNhatMo();
  return typeof data === 'string' ? data : 'loi';
}
