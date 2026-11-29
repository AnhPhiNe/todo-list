import type { Settings } from '../store/types';

export const NAME_MAX = 20;

const FALLBACK = 'bạn';

/** Có dấu tiếng Việt (hoặc đ/Đ) thì coi là tên Việt: tên gọi nằm ở chữ cuối. */
function hasVietnameseMarks(s: string): boolean {
  return /[đĐ]/.test(s) || /[̀-ͯ]/.test(s.normalize('NFD'));
}

const VN_SURNAMES = new Set([
  'nguyen', 'tran', 'le', 'pham', 'hoang', 'huynh', 'phan', 'vu', 'vo', 'dang', 'bui', 'do', 'ho', 'ngo', 'duong', 'ly', 'dinh', 'truong', 'lam', 'mai', 'trinh', 'cao', 'luong', 'ha', 'ta', 'doan', 'quach', 'luu', 'chau', 'tang', 'thai', 'ton', 'la', 'kieu', 'trieu', 'vuong',
]);

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

function cut(s: string): string {
  return Array.from(s).slice(0, NAME_MAX).join('').trim();
}

/** Suy tên gọi từ tên đầy đủ trên tài khoản Google. */
function nameFromProfile(full: string | null | undefined): string {
  const words = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0];
  // Tên Việt (có dấu, từ 3 chữ, hoặc bắt đầu bằng họ phổ biến) đặt tên gọi ở chữ cuối; còn lại kiểu Tây: chữ đầu.
  const vietOrder = hasVietnameseMarks(words.join(' ')) || words.length >= 3 || VN_SURNAMES.has(fold(words[0]));
  return vietOrder ? words[words.length - 1] : words[0];
}

/** Tên dùng trong lời chào: tên tự đặt, rồi tên suy từ Google, cuối cùng là "bạn". */
export function greetingName(
  settings: Pick<Settings, 'displayName'> | undefined,
  profile: { displayName?: string | null } | null | undefined,
): string {
  const own = (settings?.displayName ?? '').trim();
  if (own) return cut(own) || FALLBACK;
  return cut(nameFromProfile(profile?.displayName)) || FALLBACK;
}
