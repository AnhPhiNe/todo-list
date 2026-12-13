/** Chữ "đang làm" cho bước công cụ của Trợ lý, dùng ở cả desktop và mobile. */
export const RUNNING_LABEL: Record<string, string> = {
  get_tasks: 'Đang xem danh sách việc…',
  get_calendar: 'Đang xem lịch tuần…',
  get_day_brief: 'Đang xem tổng quan ngày…',
  find_free_slots: 'Đang tìm giờ trống…',
  get_focus_stats: 'Đang xem số liệu tập trung…',
  get_habits: 'Đang xem thói quen…',
  get_goals: 'Đang xem mục tiêu…',
  resolve_when: 'Đang tính ngày giờ…',
  get_week_load: 'Đang xem tải các ngày…',
  get_missed: 'Đang tìm việc bị lỡ…',
  propose_schedule: 'Đang soạn đề xuất xếp lịch…',
  propose_move: 'Đang soạn đề xuất dời việc…',
  propose_add_task: 'Đang soạn đề xuất thêm việc…',
  propose_complete: 'Đang soạn đề xuất đánh dấu xong…',
  propose_update_task: 'Đang soạn đề xuất sửa việc…',
  propose_week_plan: 'Đang lập kế hoạch nhiều ngày…',
  propose_remember: 'Đang soạn đề xuất ghi nhớ…',
  propose_forget: 'Đang soạn đề xuất quên điều đã nhớ…',
  propose_add_series: 'Đang soạn đề xuất lịch lặp…',
  propose_move_series: 'Đang soạn đề xuất dời lịch lặp…',
  propose_reschedule_series: 'Đang soạn đề xuất đổi lịch lặp…',
  propose_update_series: 'Đang soạn đề xuất sửa cả chuỗi lặp…',
  withdraw_pending: 'Đang rút lại đề xuất chưa duyệt…',
  declare_requests: 'Đang xác định các yêu cầu…',
  finalize_plan: 'Đang chốt các mục chờ duyệt…',
  guard: 'Đang kiểm tra đề xuất…',
};

export const UNKNOWN_RUNNING = 'Đang suy nghĩ…';

/** Tên công cụ lạ (máy chủ thêm công cụ mới) thì nói chung chung, không lộ tên kỹ thuật. */
export function runningLabel(tool: string): string {
  return Object.prototype.hasOwnProperty.call(RUNNING_LABEL, tool) ? RUNNING_LABEL[tool]! : UNKNOWN_RUNNING;
}
