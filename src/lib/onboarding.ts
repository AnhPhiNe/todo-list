import { useSyncExternalStore } from 'react';
import type { AppData } from '../store/types';

/**
 * "Bắt đầu": 4 bước làm thật cho người mới (dải mảnh ở đầu Hôm nay, xem BatDauStrip). Mỗi bước tự đánh dấu khi dữ liệu cho thấy đã làm
 * (không cần người dùng tự tick). Bật khi xong màn chào hoặc khi tài khoản mới đăng nhập còn trống;
 * tắt khi người dùng đóng; mở lại được từ Phím tắt và trợ giúp (máy tính) hoặc Menu (điện thoại).
 */
export type GuideStepId = 'add' | 'schedule' | 'done' | 'habit';

export interface GuideStep {
  id: GuideStepId;
  title: string;
  /** câu chỉ dẫn hiện cạnh chỗ được làm sáng */
  tip: { desktop: string; mobile: string };
  /** câu chỉ dẫn khi chưa có chỗ để làm sáng */
  tipMissing?: string;
  path: { desktop: string; mobile: string };
  /** chỗ cần bấm (CSS selector); không tìm thấy thì chỉ hiện câu chỉ dẫn */
  target: { desktop: string; mobile: string };
}

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'add',
    title: 'Thêm việc',
    tip: { desktop: 'Gõ một việc vào đây rồi nhấn Enter. Ví dụ: Ôn đề 30p', mobile: 'Bấm + để ghi nhanh một việc.' },
    path: { desktop: '/hop-viec', mobile: '/hop-viec' },
    target: { desktop: '[data-tour="add"]', mobile: '[data-tour="add"]' },
  },
  {
    id: 'schedule',
    title: 'Xếp giờ',
    tip: { desktop: 'Mở khay Chưa xếp giờ rồi kéo một việc vào ô giờ trên lịch.', mobile: 'Mở Chưa xếp giờ, bấm Xếp rồi chọn một giờ trống.' },
    path: { desktop: '/lich', mobile: '/lich' },
    target: { desktop: '[data-tour="tray"]', mobile: '[data-tour="tray"]' },
  },
  {
    id: 'done',
    title: 'Làm xong',
    tip: {
      desktop: 'Làm xong thì bấm dấu tích để hoa nở trên đồi.',
      mobile: 'Làm xong thì chạm dấu tích để hoa nở trên đồi.',
    },
    tipMissing: 'Hôm nay chưa có việc nào. Xếp giờ một việc vào hôm nay trước, làm xong thì bấm dấu tích ở đây.',
    path: { desktop: '/hom-nay', mobile: '/hom-nay' },
    target: { desktop: '[data-tour="done"]', mobile: '[data-tour="done"]' },
  },
  {
    id: 'habit',
    title: 'Tạo thói quen',
    tip: { desktop: 'Thêm một thói quen nhỏ muốn giữ mỗi tuần.', mobile: 'Thêm một thói quen nhỏ muốn giữ mỗi tuần.' },
    path: { desktop: '/thoi-quen', mobile: '/thoi-quen' },
    // máy tính: nút ở đầu trang đã ẩn, chỉ vào dòng "+ Thêm thói quen" trong danh sách (hoặc nút của trang trống)
    target: { desktop: '[data-tour="habit-add-d"]', mobile: '[data-tour="habit-add"]' },
  },
];

export const GUIDE_KEY = 'nhip-start';
export const GUIDE_ASKED_KEY = 'nhip-start-asked';
/** Lúc (mili giây) cả 4 bước xong; sau 24 giờ dải tự ẩn. Khóa riêng, không nằm trong dữ liệu. */
export const GUIDE_DONE_KEY = 'nhip-start-xong';
export const GUIDE_AUTOHIDE_MS = 24 * 60 * 60 * 1000;
const EVT = 'nhip:start-guide';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* bộ nhớ bị chặn: hướng dẫn chỉ sống trong phiên này */
  }
  window.dispatchEvent(new Event(EVT));
}

/** Bật danh sách (sau màn chào, tài khoản mới, hoặc người dùng bấm Xem lại). */
export function startGuide(): void {
  try {
    localStorage.removeItem(GUIDE_DONE_KEY); // mở lại thì đếm 24 giờ từ đầu nếu đã xong cả 4 bước
  } catch {
    /* bỏ qua */
  }
  write(GUIDE_KEY, 'on');
}
export function closeGuide(): void {
  write(GUIDE_KEY, 'off');
}

/** Điện thoại: bật hướng dẫn rồi mở bảng các bước, hoặc đi thẳng tới một bước ("Chỉ cho tôi"). */
export const GUIDE_OPEN_EVT = 'nhip:start-guide-open';
export function openGuide(step?: GuideStepId): void {
  if (!step || read(GUIDE_KEY) !== 'on') startGuide();
  window.dispatchEvent(new CustomEvent<GuideStepId | undefined>(GUIDE_OPEN_EVT, { detail: step }));
}
/** Đã từng bật hay tắt chưa: chưa thì mới tự bật cho tài khoản mới. */
export function guideDecided(): boolean {
  return read(GUIDE_KEY) !== null;
}
/** Gọi khi người dùng gửi câu đầu tiên cho Trợ lý (không còn tính vào 4 bước, giữ để các màn Trợ lý gọi). */
export function markAskedAssistant(): void {
  if (read(GUIDE_ASKED_KEY) !== '1') write(GUIDE_ASKED_KEY, '1');
}

/** Bước nào đã làm, suy ra từ dữ liệu. Cờ đã hỏi Trợ lý không còn được tính (tham số thứ hai chỉ để các chỗ gọi cũ còn chạy). */
export function guideProgress(data: Pick<AppData, 'tasks' | 'habits'>, _asked?: boolean): Record<GuideStepId, boolean> {
  return {
    add: data.tasks.length > 0,
    schedule: data.tasks.some((t) => t.start !== undefined && !t.habitId),
    done: data.tasks.some((t) => t.status === 'done'),
    habit: data.habits.length > 0,
  };
}

/** Dữ liệu còn trống: tài khoản mới, chưa có gì để xem. */
export function isEmptyData(data: Pick<AppData, 'tasks' | 'habits' | 'goals'>): boolean {
  return data.tasks.length === 0 && data.habits.length === 0 && data.goals.length === 0;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
  };
}
const snapshot = () => `${read(GUIDE_KEY) ?? ''}|${read(GUIDE_ASKED_KEY) ?? ''}|${read(GUIDE_DONE_KEY) ?? ''}`;

/** Trạng thái bật/tắt và cờ đã hỏi Trợ lý, cập nhật ngay khi đổi (kể cả từ tab khác). */
export function useGuideFlags(): { on: boolean; asked: boolean; finishedAt: number | null } {
  const s = useSyncExternalStore(subscribe, snapshot, () => '||');
  const [on, asked, fin] = s.split('|');
  const n = Number(fin);
  return { on: on === 'on', asked: asked === '1', finishedAt: Number.isFinite(n) && n > 0 ? n : null };
}

/** Lúc ghi nhận xong cả 4 bước, hoặc null. */
export function guideFinishedAt(): number | null {
  const v = Number(read(GUIDE_DONE_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}
/** Ghi lúc xong cả 4 bước (chỉ ghi lần đầu). */
export function markGuideFinished(now: number = Date.now()): void {
  if (guideFinishedAt() === null) write(GUIDE_DONE_KEY, String(now));
}
/** Dải còn hiện không: đang bật, và nếu đã xong cả 4 bước thì chưa quá 24 giờ kể từ lúc xong. */
export function guideVisible(on: boolean, all: boolean, finishedAt: number | null, now: number = Date.now()): boolean {
  if (!on) return false;
  return !(all && finishedAt !== null && now - finishedAt > GUIDE_AUTOHIDE_MS);
}
