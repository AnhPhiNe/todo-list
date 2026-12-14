import { modKeyLabel } from './keys';

/**
 * Bộ đăng ký phím tắt: MỘT nơi khai báo mọi phím. ShortcutsModal đọc từ đây, bộ xử lý phím chung (Layout) cũng đọc từ đây.
 *
 * Phím cũ người dùng đã quen được giữ nguyên (Hộp việc, Lịch, Thói quen, Mục tiêu tự xử lý trong trang, ghi `owner: 'page'`).
 * Phím chung do Layout xử lý ghi `owner: 'global'`.
 *
 * Ghi chú lệch với chuẩn ở spec S0 mục 5 (giữ nguyên, không tự đổi):
 * - `Space` đánh dấu xong và `Delete` xóa ở mọi hàng việc chưa có: Hộp việc dùng `X` để bỏ việc, Lịch dùng `Delete`.
 * - `X` ở Hộp việc là "Bỏ việc", chưa phải "chọn nhiều" như chuẩn mới.
 */
export type ShortcutOwner = 'global' | 'page';

export interface ShortcutDef {
  id: string;
  /** nhóm hiện trong bảng phím tắt; trùng nhóm = cùng trang */
  group: string;
  /** nhãn hiển thị, ví dụ "G H" hoặc "Ctrl K" */
  keys: string;
  desc: string;
  owner: ShortcutOwner;
  /** dạng chuẩn hóa để dò xung đột: "mod+k", "n", "g h"; để trống nếu là thao tác chuột/chạm */
  combo?: string;
}

/** G rồi một chữ cái để chuyển trang. */
export const GO_KEYS: ReadonlyArray<{ key: string; path: string; label: string }> = [
  { key: 'h', path: '/hom-nay', label: 'Hôm nay' },
  { key: 'i', path: '/hop-viec', label: 'Hộp việc' },
  { key: 'l', path: '/lich', label: 'Lịch' },
  { key: 't', path: '/tap-trung', label: 'Tập trung' },
  { key: 'm', path: '/muc-tieu', label: 'Mục tiêu' },
  { key: 'q', path: '/thoi-quen', label: 'Thói quen' },
  { key: 'n', path: '/nhin-lai', label: 'Nhìn lại' },
  { key: 'k', path: '/nhat-ky', label: 'Nhật ký' },
  { key: 'a', path: '/tro-ly', label: 'Trợ lý Nhịp' },
  { key: 'd', path: '/hop-viec?xem=de-sau', label: 'Để sau và Đã xong' },
];

/** Các trang tự xử lý phím N (giữ cách cũ); ở các trang khác, N chung mở ô thêm việc. */
export const PAGES_HANDLING_N = ['/hop-viec', '/lich', '/muc-tieu', '/thoi-quen'];

export function buildShortcuts(): ShortcutDef[] {
  return [
    { id: 'ask', group: 'Mọi trang', keys: modKeyLabel('K'), desc: 'Tìm trang và việc, thêm việc nhanh hoặc hỏi Trợ lý', owner: 'global', combo: 'mod+k' },
    { id: 'undo', group: 'Mọi trang', keys: modKeyLabel('Z'), desc: 'Hoàn tác thay đổi gần nhất', owner: 'global', combo: 'mod+z' },
    { id: 'add', group: 'Mọi trang', keys: 'N', desc: 'Thêm việc mới', owner: 'global', combo: 'n' },
    ...GO_KEYS.map((g): ShortcutDef => ({ id: `go-${g.key}`, group: 'Mọi trang', keys: `G ${g.key.toUpperCase()}`, desc: `Chuyển tới ${g.label}`, owner: 'global', combo: `g ${g.key}` })),
    { id: 'help', group: 'Mọi trang', keys: '?', desc: 'Mở bảng này', owner: 'global', combo: '?' },
    { id: 'esc', group: 'Mọi trang', keys: 'Esc', desc: 'Đóng cửa sổ', owner: 'global', combo: 'esc' },

    { id: 'today-f', group: 'Hôm nay', keys: 'F', desc: 'Tập trung vào việc đang chọn', owner: 'page', combo: 'f' },
    { id: 'today-d', group: 'Hôm nay', keys: 'D', desc: 'Hoàn thành việc đang chọn (Hoàn tác được)', owner: 'page', combo: 'd' },
    { id: 'today-v', group: 'Hôm nay', keys: 'V', desc: 'Ngắm cảnh (Esc hoặc chạm tranh để thoát)', owner: 'page', combo: 'v' },
    { id: 'today-water', group: 'Hôm nay', keys: '1 đến 4', desc: 'Tưới thói quen thứ 1 đến 4', owner: 'page', combo: '1' },

    { id: 'inbox-j', group: 'Hộp việc', keys: 'J  K', desc: 'Chọn việc kế, việc trước', owner: 'page', combo: 'j' },
    { id: 'inbox-n', group: 'Hộp việc', keys: 'N', desc: 'Gõ việc mới', owner: 'page', combo: 'n' },
    { id: 'inbox-t', group: 'Hộp việc', keys: 'T', desc: 'Đưa việc vào Hôm nay', owner: 'page', combo: 't' },
    { id: 'inbox-l', group: 'Hộp việc', keys: 'L', desc: 'Mở giờ gợi ý, rồi bấm 1 đến 4', owner: 'page', combo: 'l' },
    { id: 'inbox-e', group: 'Hộp việc', keys: 'E', desc: 'Sửa việc đang chọn', owner: 'page', combo: 'e' },
    { id: 'inbox-s', group: 'Hộp việc', keys: 'S', desc: 'Để sau', owner: 'page', combo: 's' },
    { id: 'inbox-x', group: 'Hộp việc', keys: 'X', desc: 'Bỏ việc', owner: 'page', combo: 'x' },
    { id: 'inbox-arrows', group: 'Hộp việc', keys: '← → ↑ ↓', desc: 'Ở chế độ Từng việc: Để sau, Hôm nay, Lên lịch, Bỏ', owner: 'page' },

    { id: 'habit-n', group: 'Thói quen', keys: 'N', desc: 'Thêm thói quen mới', owner: 'page', combo: 'n' },
    { id: 'habit-ud', group: 'Thói quen', keys: '↑ ↓', desc: 'Chọn thói quen kế, trước', owner: 'page' },
    { id: 'habit-del', group: 'Thói quen', keys: 'Delete', desc: 'Xóa thói quen đang chọn (Hoàn tác được)', owner: 'page', combo: 'delete' },

    { id: 'goal-n', group: 'Mục tiêu', keys: 'N', desc: 'Tạo mục tiêu mới', owner: 'page', combo: 'n' },

    { id: 'focus-esc', group: 'Tập trung', keys: 'Esc', desc: 'Thoát chế độ yên tĩnh', owner: 'page', combo: 'esc' },

    { id: 'journal-1', group: 'Nhật ký', keys: '1 đến 5', desc: 'Chọn cảm xúc', owner: 'page', combo: '1' },
    { id: 'journal-enter', group: 'Nhật ký', keys: 'Enter', desc: 'Sang câu kế tiếp, câu cuối thì lưu', owner: 'page', combo: 'enter' },
    { id: 'journal-shift', group: 'Nhật ký', keys: 'Shift Enter', desc: 'Xuống dòng', owner: 'page', combo: 'shift+enter' },
    { id: 'journal-ctrl', group: 'Nhật ký', keys: 'Ctrl Enter', desc: 'Lưu khi viết tự do', owner: 'page', combo: 'mod+enter' },

    { id: 'cal-dbl', group: 'Lịch', keys: 'Bấm đúp', desc: 'Tạo việc ở chỗ trống (bấm một lần chỉ chọn)', owner: 'page' },
    { id: 'cal-drag', group: 'Lịch', keys: 'Kéo', desc: 'Dời việc, hoặc kéo mép dưới để đổi thời lượng', owner: 'page' },
    { id: 'cal-n', group: 'Lịch', keys: 'N', desc: 'Tạo việc ở giờ trống kế tiếp', owner: 'page', combo: 'n' },
    { id: 'cal-enter', group: 'Lịch', keys: 'Enter', desc: 'Mở chi tiết việc đang chọn bằng Tab', owner: 'page', combo: 'enter' },
    { id: 'cal-e', group: 'Lịch', keys: 'E', desc: 'Sửa việc đang chọn (hoặc bấm đúp vào việc)', owner: 'page', combo: 'e' },
    { id: 'cal-del', group: 'Lịch', keys: 'Delete', desc: 'Xóa việc đang chọn', owner: 'page', combo: 'delete' },
  ];
}

/** Hai phím xung đột khi cùng tổ hợp mà phạm vi chồng nhau: phím chung chồng với mọi trang, hai trang khác nhau thì không. */
export function findConflicts(defs: ReadonlyArray<ShortcutDef>): Array<[ShortcutDef, ShortcutDef]> {
  const out: Array<[ShortcutDef, ShortcutDef]> = [];
  for (let i = 0; i < defs.length; i++) {
    for (let j = i + 1; j < defs.length; j++) {
      const a = defs[i];
      const b = defs[j];
      if (!a.combo || a.combo !== b.combo) continue;
      const overlap = a.group === b.group || a.owner === 'global' || b.owner === 'global';
      if (!overlap) continue;
      // trang tự xử lý phím mà phím chung cũng đặt (vd N ở Hộp việc): chấp nhận, vì Layout nhường trang (PAGES_HANDLING_N)
      if (a.owner !== b.owner && a.combo === 'n') continue;
      // Esc chung chỉ đóng cửa sổ, Esc của Tập trung chỉ chạy khi không có cửa sổ nào
      if (a.combo === 'esc') continue;
      out.push([a, b]);
    }
  }
  return out;
}

/** Phím riêng của Hôm nay: F, D, V và 1 đến 4 (không phím bổ trợ, không đang gõ, không có hộp thoại mở). */
export const TODAY_KEYS = ['f', 'd', 'v', '1', '2', '3', '4'] as const;
export function isTodayKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean; repeat?: boolean; target: EventTarget | null }, dialogOpen = false): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || e.repeat || dialogOpen || isTypingTarget(e.target)) return false;
  if (typeof document !== 'undefined' && document.querySelector('[aria-modal="true"]')) return false;
  return (TODAY_KEYS as readonly string[]).includes(e.key.toLowerCase());
}

/** Đang gõ chữ: các phím một chữ cái không có tác dụng. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

export type ChordResult = { type: 'go'; path: string } | { type: 'add' } | { type: 'pending' } | null;

/**
 * Bộ xử lý phím một chữ cái: `G` rồi chữ cái (trong 1,2 giây) chuyển trang, `N` thêm việc.
 * Bỏ qua khi đang gõ, khi có phím bổ trợ (Ctrl, Alt, Meta), khi đang soạn chữ bằng bộ gõ, hoặc khi có hộp thoại mở.
 */
export function createChordHandler(opts: { now?: () => number; timeoutMs?: number } = {}) {
  const now = opts.now ?? (() => Date.now());
  const timeout = opts.timeoutMs ?? 1200;
  let gAt = -Infinity;
  return function handle(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; isComposing?: boolean; target: EventTarget | null }, ctx: { path: string; dialogOpen: boolean }): ChordResult {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || isTypingTarget(e.target) || ctx.dialogOpen) {
      gAt = -Infinity;
      return null;
    }
    const k = e.key.toLowerCase();
    if (now() - gAt <= timeout) {
      gAt = -Infinity;
      const hit = GO_KEYS.find((g) => g.key === k);
      if (hit) return { type: 'go', path: hit.path };
    }
    if (k === 'g') {
      gAt = now();
      return { type: 'pending' };
    }
    if (k === 'n' && !PAGES_HANDLING_N.some((p) => ctx.path.startsWith(p))) return { type: 'add' };
    return null;
  };
}
