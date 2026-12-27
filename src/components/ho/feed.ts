import { create } from 'zustand';

/** Một việc của hôm nay, đủ để vẽ một chiếc thuyền hay cánh hạc. */
export interface HoTask {
  id: string;
  /** giờ bắt đầu (7.5 = 7 giờ 30); thiếu = chưa có giờ */
  t?: number;
  done: boolean;
  late: boolean;
  /** đang trong giờ: phần đã qua, 0..1 */
  live?: number;
}

/** Trang Tập trung: một chiếc thuyền (tối là đèn) lớn giữa hồ. */
export interface HoTapTrung {
  /** phần đã làm 0..1: đèn sáng tới đâu (thuyền luôn căng buồm) */
  qua: number;
  /** tên bố cục đang hiện: đổi thì hàng nút đổi chỗ, vật giữa hồ dời theo */
  bo?: string;
  /** đang chạy (cảnh tiến lại gần một chút) */
  chay: boolean;
  /** vừa trọn phiên: thuyền ra khơi, hạc bay lên */
  xong: boolean;
}

export interface HoFeed {
  tasks: HoTask[];
  /** việc nổi ở khối chính: chiếc to nhất, gần bờ nhất */
  sel: string | null;
  /** đang có phiên tập trung */
  session: boolean;
  tt?: HoTapTrung;
  /** đang khép ngày: 'xem' là đèn của các việc đã xong nằm phía trước, 'bay' là thả lên trời */
  khep?: 'xem' | 'bay';
}

/** Vị trí một chiếc trên màn hình (px), để đặt nút bấm trong suốt lên đúng chỗ. */
export interface HoHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  show: boolean;
  /** đang đổi chỗ: tạm cất giờ và tên để không lướt đè lên nhau */
  di?: boolean;
}

/** Trang Hôm nay và Tập trung ghi vào đây, lớp cảnh của khung ứng dụng (LakeScene) đọc và vẽ. Không lưu. */
export const useHoFeed = create<{ feed: HoFeed | null; setFeed: (f: HoFeed | null) => void }>((set) => ({
  feed: null,
  setFeed: (feed) => set({ feed }),
}));

/** Nối hai chiều theo từng khung hình, không qua React để không dựng lại trang 60 lần mỗi giây. */
export const hoBus: {
  onFrame: ((hits: HoHit[], more: { n: number; x: number; y: number } | null, xong?: { n: number; x: number; y: number } | null) => void) | null;
  /** chạm mặt nước hoặc cành hoa tại điểm màn hình */
  poke: ((x: number, y: number, move: boolean) => void) | null;
  /** bộ vẽ đang chạy, cho màn mở app (lib/moCanh.ts) ra hiệu thuyền vào và tạm dừng hồ khi đang bị che */
  ho: Pick<import('./engine').Ho, 'moDau' | 'pause' | 'veLai' | 'hacBay'> | null;
} = { onFrame: null, poke: null, ho: null };
