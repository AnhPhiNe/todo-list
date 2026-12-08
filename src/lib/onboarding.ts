import { useSyncExternalStore } from 'react';
import type { AppData } from '../store/types';

/**
 * "Bắt đầu với Nhịp": 5 bước làm thật cho người mới. Mỗi bước tự đánh dấu khi dữ liệu cho thấy đã làm
 * (không cần người dùng tự tick). Bật khi xong màn chào hoặc khi tài khoản mới đăng nhập còn trống;
 * tắt khi người dùng đóng; mở lại được từ Phím tắt và trợ giúp (máy tính) hoặc Menu (điện thoại).
 */
export type GuideStepId = 'add' | 'schedule' | 'done' | 'habit' | 'ask';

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
    title: 'Thêm việc đầu tiên',
    tip: { desktop: 'Gõ một việc vào đây rồi nhấn Enter. Ví dụ: Ôn đề 30p', mobile: 'Bấm + để ghi nhanh một việc.' },
    path: { desktop: '/hop-viec', mobile: '/hop-viec' },
    target: { desktop: '[data-tour="add"]', mobile: '[data-tour="add"]' },
  },
  {
    id: 'schedule',
    title: 'Xếp giờ cho một việc',
    tip: { desktop: 'Mở khay Chưa xếp giờ rồi kéo một việc vào ô giờ trên lịch.', mobile: 'Mở Chưa xếp giờ, bấm Xếp rồi chọn một giờ trống.' },
    path: { desktop: '/lich', mobile: '/lich' },
    target: { desktop: '[data-tour="tray"]', mobile: '[data-tour="tray"]' },
  },
  {
    id: 'done',
    title: 'Hoàn thành một việc',
    tip: {
      desktop: 'Làm xong thì bấm dấu tích để hoa nở trên đồi.',
      mobile: 'Làm xong thì chạm dấu tích để hoa nở trên đồi.',
    },
    tipMissing: 'Hôm nay chưa có việc nào. Xếp giờ một việc vào hôm nay trước, làm xong thì bấm dấu tích ở đây.',
    path: { desktop: '/hom-nay', mobile: '/hom-nay' },
    target: { desktop: '#fdone, .pg-today [aria-label^="Đánh dấu xong"]', mobile: '.m-focus-dock [aria-label="Đánh dấu xong việc này"], .m-today-chk' },
  },
  {
    id: 'habit',
    title: 'Tạo một thói quen',
    tip: { desktop: 'Thêm một thói quen nhỏ muốn giữ mỗi tuần.', mobile: 'Thêm một thói quen nhỏ muốn giữ mỗi tuần.' },
    path: { desktop: '/thoi-quen', mobile: '/thoi-quen' },
    target: { desktop: '[data-tour="habit-add"]', mobile: '[data-tour="habit-add"]' },
  },
  {
    id: 'ask',
    title: 'Hỏi Trợ lý một câu',
    tip: {
      desktop: 'Hỏi thử: “Hôm nay mình nên làm gì trước?” Lần đầu thì bật Trợ lý (hoặc đăng nhập) trước.',
      mobile: 'Hỏi thử: “Hôm nay mình nên làm gì trước?” Lần đầu thì bật Trợ lý (hoặc đăng nhập) trước.',
    },
    path: { desktop: '/tro-ly', mobile: '/tro-ly' },
    target: { desktop: '[data-tour="ask"]', mobile: '[data-tour="ask"]' },
  },
];

export const GUIDE_KEY = 'nhip-start';
export const GUIDE_ASKED_KEY = 'nhip-start-asked';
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
  write(GUIDE_KEY, 'on');
}
export function closeGuide(): void {
  write(GUIDE_KEY, 'off');
}

/** Điện thoại: bật hướng dẫn rồi mở bảng các bước, hoặc đi thẳng tới một bước ("Chỉ cho tôi"). */
export const GUIDE_OPEN_EVT = 'nhip:start-guide-open';
export function openGuide(step?: GuideStepId): void {
  if (read(GUIDE_KEY) !== 'on') startGuide();
  window.dispatchEvent(new CustomEvent<GuideStepId | undefined>(GUIDE_OPEN_EVT, { detail: step }));
}
/** Đã từng bật hay tắt chưa: chưa thì mới tự bật cho tài khoản mới. */
export function guideDecided(): boolean {
  return read(GUIDE_KEY) !== null;
}
/** Gọi khi người dùng gửi câu đầu tiên cho Trợ lý. */
export function markAskedAssistant(): void {
  if (read(GUIDE_ASKED_KEY) !== '1') write(GUIDE_ASKED_KEY, '1');
}

/** Bước nào đã làm, suy ra từ dữ liệu (riêng bước hỏi Trợ lý thì nhớ bằng cờ). */
export function guideProgress(data: Pick<AppData, 'tasks' | 'habits'>, asked: boolean): Record<GuideStepId, boolean> {
  return {
    add: data.tasks.length > 0,
    schedule: data.tasks.some((t) => t.start !== undefined && !t.habitId),
    done: data.tasks.some((t) => t.status === 'done'),
    habit: data.habits.length > 0,
    ask: asked,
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
const snapshot = () => `${read(GUIDE_KEY) ?? ''}|${read(GUIDE_ASKED_KEY) ?? ''}`;

/** Trạng thái bật/tắt và cờ đã hỏi Trợ lý, cập nhật ngay khi đổi (kể cả từ tab khác). */
export function useGuideFlags(): { on: boolean; asked: boolean } {
  const s = useSyncExternalStore(subscribe, snapshot, () => '|');
  const [on, asked] = s.split('|');
  return { on: on === 'on', asked: asked === '1' };
}
