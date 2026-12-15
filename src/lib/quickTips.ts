/**
 * Cách gõ nhanh: MỘT thứ tự duy nhất cho placeholder, thẻ mẹo và dòng xem trước:
 * tên việc → thời lượng → #nhãn → ngày → gấp. Mọi ví dụ ở đây phải được parseQuickAdd hiểu đúng (có test).
 */
export const QUICK_EXAMPLES = [
  'Ôn từ vựng 30 phút #học thứ sáu',
  'Gọi khách 15 phút #việc mai gấp',
  'Chạy bộ 45 phút #sức-khỏe thứ bảy',
] as const;

/** Bản ngắn cho màn hẹp (giữ nguyên thứ tự). */
export const QUICK_EXAMPLES_SHORT = ['Ôn từ vựng 30 phút #học', 'Gọi khách 15 phút #việc mai', 'Chạy bộ 45 phút #sức-khỏe'] as const;
/** Bản rất ngắn cho màn 320px. */
export const QUICK_EXAMPLES_TINY = ['Ôn bài 30 phút #học', 'Gọi khách 15 phút', 'Chạy bộ 45 phút'] as const;

/** Bốn dòng mẹo theo đúng thứ tự: thời lượng, nhãn, ngày, gấp. `show` là chữ hiện, `insert` là chữ chèn vào câu. */
export const QUICK_TIPS = [
  { show: '30 phút', insert: '30 phút', note: 'thời lượng' },
  { show: '#học', insert: '#học', note: 'nhãn' },
  { show: 'thứ sáu / mai', insert: 'thứ sáu', note: 'ngày' },
  { show: 'gấp', insert: 'gấp', note: 'đánh dấu gấp' },
] as const;

/** Chèn một mẹo vào cuối câu đang gõ (dòng cuối nếu nhiều dòng), cách một dấu cách, kết thúc bằng dấu cách để gõ tiếp. */
export function insertTip(text: string, tip: string): string {
  const head = text.replace(/[ \t]+$/, '');
  return head && !head.endsWith('\n') ? `${head} ${tip} ` : `${head}${tip} `;
}
