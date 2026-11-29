/** Cấu hình gói Trợ lý. Chủ dự án chỉnh giá và liên hệ tại đây; không nơi nào khác ghi cứng các con số này. */

export interface Plan {
  id: 'nhe' | 'pro';
  name: string;
  priceVnd: number;
  credits: number;
  note: string;
}

export const PLANS: readonly Plan[] = [
  { id: 'nhe', name: 'Nhẹ', priceVnd: 29000, credits: 60, note: 'khoảng 2 lần/ngày' },
  { id: 'pro', name: 'Pro', priceVnd: 59000, credits: 150, note: 'khoảng 5 lần/ngày' },
];

export const PLAN_PERIOD = 'tháng';

/** Liên kết Threads để người dùng nhắn mua gói và báo lỗi. Để trống thì mở hộp góp ý trong app thay thế. */
export const CONTACT_THREADS_URL: string = '';

export const PLAN_RULE = 'Lượt không cộng dồn sang tháng sau.';
export const PLAN_FREE_NOTE = 'Duyệt đề xuất không tốn lượt.';
export const SUPPORT_PLEDGE = 'Nhịp do một bạn sinh viên làm. Mình thường trả lời trong 24 giờ.';

/** 29000 -> "29.000đ" */
export function fmtVnd(n: number): string {
  return `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
}

/** "29.000đ/tháng · 60 lượt · khoảng 2 lần/ngày" */
export function planLine(p: Plan): string {
  return `${fmtVnd(p.priceVnd)}/${PLAN_PERIOD} · ${p.credits} lượt · ${p.note}`;
}

/** "XXXX-XXXX": 8 ký tự đầu của mã người dùng, để người dùng gửi kèm khi liên hệ. */
export function accountCode(userId: string | null | undefined): string {
  const raw = (userId ?? '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 8).toUpperCase();
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}
