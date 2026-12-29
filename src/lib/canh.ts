import type { Settings } from '../store/types';

/** Sáu cảnh nền của app. `rain` và `snow` không bao giờ tự chọn theo giờ, chỉ có khi người dùng chọn tay. */
export type Canh = 'dawn' | 'day' | 'sunset' | 'rain' | 'night' | 'snow';
export type CanhChon = 'auto' | Canh;
export type HieuUng = 'full' | 'light' | 'off';

export const CANH_LIST: ReadonlyArray<{ key: Canh; ten: string }> = [
  { key: 'dawn', ten: 'Bình minh' },
  { key: 'day', ten: 'Nắng sớm' },
  { key: 'sunset', ten: 'Hoàng hôn' },
  { key: 'rain', ten: 'Chiều mưa' },
  { key: 'night', ten: 'Đêm trăng' },
  { key: 'snow', ten: 'Mùa đông' },
];

const CANH_KEYS = CANH_LIST.map((c) => c.key) as string[];
export const isCanh = (v: unknown): v is Canh => typeof v === 'string' && CANH_KEYS.includes(v);

type CaiCanh = Pick<Settings, 'canh' | 'canhDong'>;
/** Cảnh của người chưa từng chọn cảnh nào. Hết mùa thì đổi lại thành 'auto' (theo giờ), và đổi cả chữ 'snow' ở dòng đọc nhip-canh trong public/boot-sky.js. */
export const CANH_MAC_DINH: CanhChon = 'snow';
/** Cảnh người dùng đã chọn. Mùa đông được lưu là Chiều mưa cộng một cờ, để bản app cũ vẫn đọc được dữ liệu. */
export const canhDaChon = (s: CaiCanh | undefined): CanhChon => (s?.canh === 'rain' && s.canhDong ? 'snow' : (s?.canh ?? CANH_MAC_DINH));
/** Phần cài đặt cần ghi khi chọn cảnh `v`. */
export const ghiCanh = (v: CanhChon): CaiCanh => (v === 'snow' ? { canh: 'rain', canhDong: true } : { canh: v, canhDong: false });

/** Cảnh theo giờ: 5:00–7:59 bình minh, 8:00–15:59 nắng sớm, 16:00–18:59 hoàng hôn, còn lại đêm trăng. `phut` là số phút từ 0h. */
export function canhTheoGio(phut: number): Canh {
  const m = ((Math.floor(phut) % 1440) + 1440) % 1440;
  if (m >= 5 * 60 && m < 8 * 60) return 'dawn';
  if (m >= 8 * 60 && m < 16 * 60) return 'day';
  if (m >= 16 * 60 && m < 19 * 60) return 'sunset';
  return 'night';
}

/** Cảnh đang dùng: `canh` là 'auto' thì theo giờ, chưa có thì theo CANH_MAC_DINH, ngược lại giữ cảnh người dùng đã chọn. */
export function canhHienTai(settings: CaiCanh | undefined, phut: number): Canh {
  const chon = canhDaChon(settings);
  return isCanh(chon) ? chon : canhTheoGio(phut);
}

/** Mức hiệu ứng cảnh, mặc định 'full' như mockup (dữ liệu cũ không có trường này). */
export function hieuUngCuaSettings(settings: Pick<Settings, 'hieuUng'> | undefined): HieuUng {
  const v = settings?.hieuUng;
  return v === 'full' || v === 'off' || v === 'light' ? v : 'full';
}

/** Chỉ ở bản chạy thử: ?canh=rain ghi đè cảnh để chụp ảnh, giống ?t= và ?d=. */
export function canhGhiDe(search: string = typeof location === 'undefined' ? '' : location.search): Canh | null {
  if (!import.meta.env.DEV) return null;
  const v = new URLSearchParams(search).get('canh');
  return isCanh(v) ? v : null;
}

export const TRANH_RONG = [900, 1600] as const;
export const duongTranh = (canh: Canh, rong: (typeof TRANH_RONG)[number]) => `/canh/${canh}-${rong}.webp`;
