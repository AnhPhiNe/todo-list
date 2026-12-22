import { create } from 'zustand';

/** Một việc của hôm nay, đủ để vẽ một bông sen. */
export interface HoTask {
  id: string;
  /** giờ bắt đầu (7.5 = 7 giờ 30); thiếu = chưa có giờ */
  t?: number;
  done: boolean;
  late: boolean;
  /** đang trong giờ: phần đã qua, 0..1 */
  live?: number;
}

export interface HoFeed {
  tasks: HoTask[];
  /** việc nổi ở khối chính: bông to nhất, gần bờ nhất */
  sel: string | null;
  /** đang có phiên tập trung */
  session: boolean;
}

/** Vị trí một bông trên màn hình (px), để đặt nút bấm trong suốt lên đúng chỗ. */
export interface HoHit {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  show: boolean;
}

/** Trang Hôm nay ghi việc vào đây, lớp cảnh của khung ứng dụng (LakeScene) đọc và vẽ. Không lưu. */
export const useHoFeed = create<{ feed: HoFeed | null; setFeed: (f: HoFeed | null) => void }>((set) => ({
  feed: null,
  setFeed: (feed) => set({ feed }),
}));

/** Nối hai chiều theo từng khung hình, không qua React để không dựng lại trang 60 lần mỗi giây. */
export const hoBus: {
  onFrame: ((hits: HoHit[], more: { n: number; x: number; y: number } | null) => void) | null;
  /** chạm mặt nước hoặc cành hoa tại điểm màn hình */
  poke: ((x: number, y: number, move: boolean) => void) | null;
} = { onFrame: null, poke: null };
