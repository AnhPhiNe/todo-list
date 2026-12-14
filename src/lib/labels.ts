/**
 * Chữ dùng chung cho các hành động hay lặp lại, để mọi nút, menu, Ctrl K và hai bản (máy tính, điện thoại) gọi cùng một tên.
 */

/** Tên duy nhất của tính năng nhờ Nhịp xếp việc vào lịch. */
export const SCHEDULE_LABEL = 'Nhịp xếp giúp';
/** Bản gọn cho chỗ chật (nút tròn trên điện thoại). */
export const SCHEDULE_LABEL_SHORT = 'Xếp giúp';
/** Việc chưa có giờ: một cách gọi duy nhất. */
export const UNSCHEDULED = 'chưa xếp giờ';
export const UNSCHEDULED_TITLE = 'Chưa xếp giờ';
/** Nút đưa một việc vào hôm nay (động từ, không phải nhãn trạng thái). */
export const TODAY_ACTION = 'Làm hôm nay';
/** Nút xếp nhanh bằng thuật toán khi Trợ lý không trả lời. */
export const QUICK_PLAN_LABEL = 'Xếp nhanh (không cần Trợ lý)';

/**
 * Trang tự hiện số việc chưa xếp giờ (tiêu đề Hộp việc, nhịp trong ngày ở Trợ lý).
 * Ở các trang này huy hiệu Hộp việc trên thanh bên / thanh dưới ẩn đi, để một con số không hiện hai lần trên cùng màn.
 */
const SHOWS_UNSCHEDULED_COUNT = ['/hop-viec', '/tro-ly'];
export const pageShowsUnscheduledCount = (pathname: string) => SHOWS_UNSCHEDULED_COUNT.some((p) => pathname.startsWith(p));

/* Chữ thao tác dùng chung cho máy tính và điện thoại (Hộp việc, Để sau, Đã xong, Lịch). */
export const ACT_PLAN = 'Xếp lịch';
export const ACT_LATER = 'Để sau';
export const ACT_DELETE = 'Xóa';
export const ACT_TOMORROW = 'Dời sang mai';
export const ACT_BACK_INBOX = 'Về Hộp việc';
export const ACT_REOPEN = 'Mở lại';
export const ACT_FOCUS = 'Tập trung';
