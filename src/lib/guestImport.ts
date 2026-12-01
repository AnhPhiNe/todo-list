import { CORE_LABELS, seedData } from '../store/seed';
import type { AppData } from '../store/types';
import { today } from './time';

/** Dữ liệu khách tóm lại để hỏi người dùng có muốn nhập vào tài khoản không. Chỉ đếm, không lấy tên hay nội dung. */
export interface GuestSummary {
  tasks: number;
  habits: number;
  goals: number;
  journal: number;
  /** trong dữ liệu khách còn cả phần mẫu đã xem thử, nhập là nhập luôn phần này */
  includesSample: boolean;
}

/** Phiên tập trung của dữ liệu mẫu: 'f1'..'f3' và lịch sử 'fh<ngày>-<phiên>'. Phiên người dùng tạo có mã dạng khác. */
const SAMPLE_FOCUS_ID = /^f(\d|h\d+-\d+)$/;

/**
 * null khi dữ liệu khách không có gì do chính người dùng tạo (trống, hoặc chỉ là dữ liệu mẫu để xem thử):
 * lúc đó không nên mời nhập, kẻo đưa dữ liệu mẫu vào tài khoản thật. Nút nhập trong Cài đặt vẫn còn.
 * Sửa hay đánh dấu trên mục mẫu không tính là tạo mới.
 */
export function guestSummary(guest: AppData, day = today()): GuestSummary | null {
  // mã mục mẫu và câu trả lời Nhật ký mẫu không phụ thuộc ngày dựng
  const sample = seedData(day);
  const ids = new Set([...sample.tasks, ...sample.habits, ...sample.goals].map((x) => x.id));
  const pages = new Set(sample.journal.map((j) => JSON.stringify(j.answers)));
  const core = new Set(CORE_LABELS.map((l) => l.id));

  const items: boolean[] = [
    ...[...guest.tasks, ...guest.habits, ...guest.goals].map((x) => ids.has(x.id)),
    ...guest.journal.map((j) => pages.has(JSON.stringify(j.answers))),
    ...guest.focus.map((f) => SAMPLE_FOCUS_ID.test(f.id)),
  ];
  const own =
    items.some((isSample) => !isSample) ||
    guest.memories.length > 0 ||
    Boolean(guest.taskSeries?.length) ||
    guest.labels.some((l) => !core.has(l.id));
  if (!own) return null;

  return {
    tasks: guest.tasks.length,
    habits: guest.habits.length,
    goals: guest.goals.length,
    journal: guest.journal.length,
    includesSample: items.some(Boolean),
  };
}

/** "3 việc, 1 thói quen, 2 trang Nhật ký"; không có mục nào trong bốn loại thì nói chung chung. */
export function describeGuest(s: GuestSummary): string {
  const parts = [
    s.tasks && `${s.tasks} việc`,
    s.habits && `${s.habits} thói quen`,
    s.goals && `${s.goals} mục tiêu`,
    s.journal && `${s.journal} trang Nhật ký`,
  ].filter(Boolean);
  return parts.join(', ') || 'một số dữ liệu khác';
}
