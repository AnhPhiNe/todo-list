import { create } from 'zustand';
import { hangBat, hangCua } from '../lib/hang';
import { supabase } from '../lib/supabase';
import { today } from '../lib/time';
import { docBang, docToi, phienCanGui, type Bang, type LoaiBang, type TenToi } from '../lib/xepHang';
import { useAuth } from './auth';
import { useStore } from './store';
import { workspaceAccount, workspaceKey } from './workspace';

export type GoiBang = (ham: string, thamSo?: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
const that: GoiBang | null = supabase && (async (ham, thamSo) => await supabase!.rpc(ham, thamSo));
let may: GoiBang | null = that;

interface BangState {
  /** chuaMo: máy chủ chưa có bảng xếp hạng, app ẩn lối vào */
  tai: 'chua' | 'xong' | 'loi' | 'chuaMo';
  toi: TenToi | null;
  bang: Partial<Record<LoaiBang, Bang>>;
  gia: boolean;
}
const TRONG = { tai: 'chua', toi: null, bang: {} } as const;
export const useXepHang = create<BangState>(() => ({ ...TRONG, gia: false }));

/** Bản chạy thử và test: dùng máy chủ giả, không cần đăng nhập. */
export function datMayBang(m: GoiBang | null): void {
  may = m ?? that;
  useXepHang.setState({ ...TRONG, gia: m !== null });
}

const NHO_KEY = 'nhip-bang';
const GUI_KEY = 'nhip-bang-gui';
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

export const quenBang = (): void => useXepHang.setState({ ...TRONG });
/** Có người đăng nhập và kho dữ liệu đang mở đúng là của người đó. */
export const dungDuocBang = (): boolean => {
  if (!may) return false;
  if (useXepHang.getState().gia) return true;
  const id = useAuth.getState().user?.id;
  return !!id && workspaceAccount() === id;
};

async function goi(ham: string, thamSo?: Record<string, unknown>): Promise<{ data: unknown; loi: 'loi' | 'chuaMo' | null }> {
  if (!may) return { data: null, loi: 'chuaMo' };
  const tk = workspaceAccount();
  try {
    const { data, error } = await may(ham, thamSo);
    // đổi tài khoản giữa chừng: kết quả là của người trước
    if (tk !== workspaceAccount()) return { data: null, loi: 'loi' };
    // PGRST202: máy chủ chưa có hàm này
    return error ? { data: null, loi: error.code === 'PGRST202' ? 'chuaMo' : 'loi' } : { data, loi: null };
  } catch {
    return { data: null, loi: 'loi' };
  }
}

/** Mở app: hỏi mình có trên bảng không, để biết có cần gửi phiên học không. */
export async function taiToi(): Promise<void> {
  if (!dungDuocBang()) return;
  const { data, loi } = await goi('leaderboard_me');
  if (loi) useXepHang.setState((s) => ({ tai: loi === 'chuaMo' || !s.toi ? loi : s.tai }));
  else useXepHang.setState({ tai: 'xong', toi: docToi(data) });
}

let luot = 0;
export async function taiBang(loai: LoaiBang): Promise<void> {
  if (!dungDuocBang()) return;
  const l = ++luot;
  // có bản nhớ lần trước thì hiện ngay trong lúc chờ
  if (!useXepHang.getState().bang[loai]) {
    const nho = doc<Pick<BangState, 'bang' | 'toi'>>(NHO_KEY);
    if (nho?.bang?.[loai]) useXepHang.setState((s) => ({ bang: { ...nho.bang, ...s.bang }, toi: s.toi ?? nho.toi }));
  }
  const { data, loi } = await goi('leaderboard_state', { p_board: loai });
  const b = docBang(data);
  if (loi || !b) {
    if (l === luot) useXepHang.setState({ tai: loi ?? 'loi' });
    return;
  }
  useXepHang.setState((s) => ({ tai: l === luot ? 'xong' : s.tai, toi: docToi((data as Record<string, unknown>).me), bang: { ...s.bang, [loai]: b } }));
  const { toi, bang } = useXepHang.getState();
  ghi(NHO_KEY, { toi, bang });
}

let dangGui: Promise<boolean> | null = null;
let hangGui: number | null | undefined;
/** Gửi các phiên còn thiếu và hạng hiện tại. Chưa tham gia hoặc bị cấm thì không gửi gì. Trả về có gì đổi không. */
export function guiPhien(): Promise<boolean> {
  return (dangGui ??= gui().finally(() => (dangGui = null)));
}
async function gui(): Promise<boolean> {
  const { toi } = useXepHang.getState();
  if (!toi?.joined || toi.banned || !dungDuocBang()) return false;
  let coDoi = false;
  // tối đa 5 lượt, mỗi lượt 200 phiên
  for (let i = 0; i < 5; i++) {
    const data = useStore.getState().data;
    const daGui = doc<Record<string, number>>(GUI_KEY) ?? {};
    const { gui: ds, bo } = phienCanGui(data.focus, daGui, today());
    const hang = hangBat(data) ? hangCua(data).b : null;
    if (!ds.length && !bo.length && hang === hangGui) break;
    const { data: r, loi } = await goi('leaderboard_sync', { p_sessions: ds, p_remove: bo, p_rank: hang });
    if (loi || !r) break; // có mạng lại thì gửi lại
    hangGui = hang;
    for (const id of bo) delete daGui[id];
    // kể cả phiên máy chủ từ chối (trùng giờ, quá cũ): gửi lại cũng vậy thôi
    for (const p of ds) daGui[p.id] = data.focus.find((f) => f.id === p.id)?.minutes ?? p.minutes;
    ghi(GUI_KEY, daGui);
    coDoi = true;
    if (!ds.length) break;
  }
  return coDoi;
}

const chuKetQua = (r: { data: unknown; loi: string | null }): string => r.loi ?? (typeof r.data === 'string' ? r.data : 'loi');

/** Tham gia hoặc đổi tên. 'ok' hoặc mã lỗi (xem cauLoiTen). */
export async function thamGia(ten: string): Promise<string> {
  const data = useStore.getState().data;
  const moi = !useXepHang.getState().toi?.joined;
  const r = chuKetQua(await goi('leaderboard_join', { p_name: ten, p_rank: hangBat(data) ? hangCua(data).b : null }));
  if (r !== 'ok') return r;
  if (moi) {
    ghi(GUI_KEY, null);
    hangGui = undefined;
  }
  await taiToi();
  if (moi) await guiPhien();
  return r;
}

export async function roiBang(): Promise<string> {
  const r = chuKetQua(await goi('leaderboard_leave'));
  if (r !== 'ok') return r;
  ghi(GUI_KEY, null);
  ghi(NHO_KEY, null);
  hangGui = undefined;
  await taiToi();
  return r;
}

export const baoTen = async (id: string, ten: string): Promise<string> => chuKetQua(await goi('leaderboard_report', { p_member: id, p_name: ten }));

export interface TenChoDuyet {
  id: string;
  name: string;
  count: number;
  last: string;
  held: boolean;
}
export async function dsDuyet(): Promise<TenChoDuyet[] | null> {
  const { data, loi } = await goi('leaderboard_review_list');
  return loi || !Array.isArray(data) ? null : (data as TenChoDuyet[]);
}
export const duyetTen = async (id: string, y: 'ok' | 'ban' | 'undo'): Promise<string> => chuKetQua(await goi('leaderboard_review', { p_member: id, p_decision: y }));
