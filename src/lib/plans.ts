/** Liên hệ, ghi chú về lượt và mã tài khoản, dùng ở trang Lượt Trợ lý, Cài đặt và các trang pháp lý. */

/** Liên kết Threads để người dùng nhắn xin thêm lượt và báo lỗi. */
export const CONTACT_THREADS_URL: string = 'https://www.threads.com/@a.fee_1011';

/**
 * Chính sách hoàn tiền cho lượt đã mua trước 21/12/2026 (chủ dự án duyệt 07/12/2026); mỗi phần tử một dòng.
 * Cách tính và thao tác trong DB: docs/DEPLOY.md mục Hoàn tiền.
 */
export const REFUND_NOTE: readonly string[] = [
  'Chưa dùng lượt nào, trong 7 ngày kể từ khi nạp: hoàn đủ tiền.',
  'Đã dùng một phần, trong 30 ngày: hoàn theo số lượt còn lại.',
  'Lượt hỏng do lỗi phía Nhịp được tự trả lại, không cần báo.',
  'Nếu Nhịp ngừng Trợ lý, lượt chưa dùng luôn được hoàn.',
  'Nhắn Threads kèm mã tài khoản, tiền về trong 3 ngày làm việc.',
];
/** Một lượt là gì. */
export const PLAN_UNIT_NOTE = 'Mỗi lượt là một lần nhờ Trợ lý. Duyệt đề xuất không tốn lượt.';
export const SUPPORT_PLEDGE = 'Nhịp do một bạn sinh viên làm. Mình thường trả lời trong 24 giờ.';

/** "XXXX-XXXX": 8 ký tự đầu của mã người dùng, để người dùng gửi kèm khi liên hệ. */
export function accountCode(userId: string | null | undefined): string {
  const raw = (userId ?? '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 8).toUpperCase();
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}
