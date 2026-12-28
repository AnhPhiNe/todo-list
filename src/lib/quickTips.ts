/**
 * Cách gõ nhanh: MỘT thứ tự duy nhất cho placeholder, thẻ mẹo và dòng xem trước:
 * tên việc → thời lượng → #nhãn → ngày → giờ → gấp. Mọi ví dụ ở đây phải được parseQuickAdd hiểu đúng (có test).
 */
export const QUICK_EXAMPLES = [
  'Ôn từ vựng 30 phút #học thứ sáu',
  'Gọi khách 15 phút #việc mai 9h gấp',
  'Chạy bộ 45 phút #sức-khỏe thứ bảy',
] as const;

/** Bản ngắn cho màn hẹp (giữ nguyên thứ tự). */
export const QUICK_EXAMPLES_SHORT = ['Ôn từ vựng 30 phút #học', 'Gọi khách 15 phút #việc', 'Chạy bộ 45 phút #sức-khỏe'] as const;
/** Bản rất ngắn cho màn 320px. */
export const QUICK_EXAMPLES_TINY = ['Ôn bài 30 phút #học', 'Gọi khách 15 phút', 'Chạy bộ 45 phút'] as const;

/** Năm dòng mẹo theo đúng thứ tự: thời lượng, nhãn, ngày, giờ, gấp. `show` là chữ hiện, `insert` là chữ chèn vào câu. */
export const QUICK_TIPS = [
  { show: '15 phút', insert: '15 phút', note: 'thời lượng' },
  { show: '#việc', insert: '#việc', note: 'nhãn' },
  { show: 'mai · thứ sáu', insert: 'mai', note: 'ngày' },
  { show: '9h · 8h tối', insert: '9h', note: 'giờ làm' },
  { show: 'gấp', insert: 'gấp', note: 'đánh dấu gấp' },
] as const;

export type TipKind = 'dur' | 'label' | 'day' | 'time' | 'urgent';
export interface ExamplePart {
  text: string;
  /** có thì đây là phần Nhịp nhận ra (tô màu nhấn); không có là tên việc */
  kind?: TipKind;
}

/** Tách một ví dụ thành các phần theo thứ tự: tên việc, thời lượng, #nhãn, ngày, giờ, gấp. Chỉ tách phần có trong câu. */
export function splitExample(s: string): ExamplePart[] {
  const re = /(\d+\s*(?:phút|giờ|p)(?!\p{L}))|(#[\p{L}\d_-]+)|(hôm nay|ngày mai|mai|thứ\s+(?:hai|ba|tư|năm|sáu|bảy)|chủ nhật)|(\d{1,2}h(?:\d{2})?(?:\s+(?:sáng|trưa|chiều|tối))?)|(gấp)/giu;
  const kinds: TipKind[] = ['dur', 'label', 'day', 'time', 'urgent'];
  const out: ExamplePart[] = [];
  let last = 0;
  for (const m of s.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: s.slice(last, i) });
    out.push({ text: m[0], kind: kinds[m.slice(1).findIndex(Boolean)] });
    last = i + m[0].length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

/** Chèn một mẹo vào cuối câu đang gõ (dòng cuối nếu nhiều dòng), cách một dấu cách, kết thúc bằng dấu cách để gõ tiếp. */
export function insertTip(text: string, tip: string): string {
  const head = text.replace(/[ \t]+$/, '');
  return head && !head.endsWith('\n') ? `${head} ${tip} ` : `${head}${tip} `;
}
