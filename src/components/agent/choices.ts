/** Câu trả lời dạng "chọn một trong các mục này": phần chữ và các lựa chọn để người dùng chạm thay vì gõ lại. */
export interface Choices {
  body: string;
  options: string[];
}

const BULLET = /^(?:[-•*]|\d+[.)])\s+(.+)$/;
/** Hỏi chọn giữa các mục vừa liệt kê, chứ không phải câu hỏi chung ở cuối bài. */
const PICK_ONE = /(việc|cái|mục|buổi|chuỗi|giờ|ngày|khung|cách|lịch|lựa chọn|phương án|nhãn|ý) nào|chọn (một|cái|mục)|hay là/i;

export function parseChoices(text: string): Choices | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let end = lines.length;
  while (end > 0 && !BULLET.test(lines[end - 1])) end--;
  let start = end;
  while (start > 0 && BULLET.test(lines[start - 1])) start--;
  const options = lines.slice(start, end).map((l) => BULLET.exec(l)![1].replace(/\*\*/g, '').trim());
  if (options.length < 2 || options.length > 6 || options.some((o) => o.length > 90)) return null;
  const before = lines.slice(0, start);
  const after = lines.slice(end);
  // câu hỏi đứng ngay trước danh sách ở cuối bài, hoặc câu "… nào?" ngay sau danh sách
  const asksBefore = !after.length && /\?$/.test(before.at(-1) ?? '');
  const asksAfter = after.length === 1 && /\?$/.test(after[0]) && PICK_ONE.test(after[0]);
  if (!asksBefore && !asksAfter) return null;
  return { body: [...before, ...after].join('\n\n'), options };
}
