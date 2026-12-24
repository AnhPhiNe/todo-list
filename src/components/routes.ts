import type { IconName } from './icons';

export interface RouteDef {
  key: string;
  path: string;
  label: string;
  icon: IconName;
  group: 'Hằng ngày' | 'Phát triển' | 'Nhìn lại' | 'Trợ lý';
  hint: string;
}

/** Danh sách trang, dùng cho thanh bên và Hỏi Nhịp (Ctrl K). */
export const ROUTES: RouteDef[] = [
  { key: 'today', path: '/hom-nay', label: 'Hôm nay', icon: 'horizon', group: 'Hằng ngày', hint: 'Bầu trời và việc hôm nay' },
  { key: 'inbox', path: '/hop-viec', label: 'Hộp việc', icon: 'inbox', group: 'Hằng ngày', hint: 'Thêm nhanh và phân loại' },
  { key: 'cal', path: '/lich', label: 'Lịch', icon: 'cal', group: 'Hằng ngày', hint: 'Xếp việc vào giờ' },
  { key: 'ai', path: '/tro-ly', label: 'Trợ lý Nhịp', icon: 'spark', group: 'Trợ lý', hint: 'Hỏi và nhờ Nhịp xếp giúp' },
  { key: 'goal', path: '/muc-tieu', label: 'Mục tiêu', icon: 'target', group: 'Phát triển', hint: 'Mục tiêu và các chặng' },
  { key: 'habit', path: '/thoi-quen', label: 'Thói quen', icon: 'sprig', group: 'Phát triển', hint: 'Chuỗi ngày và 12 tuần' },
  { key: 'focus', path: '/tap-trung', label: 'Tập trung', icon: 'timer', group: 'Hằng ngày', hint: 'Đồng hồ và âm thanh nền' },
  { key: 'room', path: '/phong', label: 'Học cùng bạn', icon: 'lodge', group: 'Hằng ngày', hint: 'Phòng học chung với bạn bè' },
  { key: 'rank', path: '/xep-hang', label: 'Xếp hạng', icon: 'sail', group: 'Hằng ngày', hint: 'Ai học chăm nhất tuần này' },
  { key: 'stats', path: '/nhin-lai', label: 'Nhìn lại', icon: 'review', group: 'Nhìn lại', hint: 'Giờ tập trung và giờ vàng' },
  { key: 'journal', path: '/nhat-ky', label: 'Nhật ký', icon: 'journal', group: 'Nhìn lại', hint: 'Khép lại ngày trong 1 phút' },
];

/** Các nhóm trên thanh bên. Nhóm đầu là việc trong ngày nên không cần tên. */
export const RAIL_GROUPS: { ten?: string; keys: string[] }[] = [
  { keys: ['today', 'inbox', 'cal', 'ai'] },
  { ten: 'Học tập', keys: ['focus', 'room', 'rank'] },
  { ten: 'Tiến bộ', keys: ['goal', 'habit', 'stats', 'journal'] },
];
