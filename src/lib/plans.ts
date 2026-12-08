/** Cấu hình gói Trợ lý. Chủ dự án chỉnh giá và liên hệ tại đây; không nơi nào khác ghi cứng các con số này. */

export interface Plan {
  id: 'nhe' | 'pro';
  name: string;
  priceVnd: number;
  credits: number;
  note: string;
}

export const PLANS: readonly Plan[] = [
  // 09/12/2026 (chủ dự án duyệt): 40 → 30 và 100 → 75 lượt, giữ giá; lượt thường tốn ~0,012 USD, lượt có ảnh ~0,025 USD.
  // Đổi số lượt ở đây thì đổi cả lệnh tạo mã trong docs/DEPLOY.md.
  { id: 'nhe', name: 'Nhẹ', priceVnd: 29000, credits: 30, note: 'khoảng 1 lần/ngày trong 1 tháng' },
  { id: 'pro', name: 'Pro', priceVnd: 59000, credits: 75, note: 'khoảng 2–3 lần/ngày trong 1 tháng' },
];


/** Liên kết Threads để người dùng nhắn mua gói và báo lỗi. Để trống thì mở hộp góp ý trong app thay thế. */
export const CONTACT_THREADS_URL: string = 'https://www.threads.com/@a.fee_1011';

/** Lượt mua không hết hạn. */
export const PLAN_KEEP_NOTE = 'Lượt mua không hết hạn.';
/**
 * Chính sách hoàn tiền (chủ dự án duyệt 07/12/2026); để trống thì trang Gói và lượt không hiện mục này; mỗi phần tử một dòng.
 * Cách tính và thao tác trong DB: docs/DEPLOY.md mục Hoàn tiền.
 */
export const REFUND_NOTE: readonly string[] = [
  'Chưa dùng lượt nào, trong 7 ngày kể từ khi nạp: hoàn đủ tiền.',
  'Đã dùng một phần, trong 30 ngày: hoàn theo số lượt còn lại.',
  'Lượt hỏng do lỗi phía Nhịp được tự trả lại, không cần báo.',
  'Nếu Nhịp ngừng Trợ lý, lượt chưa dùng luôn được hoàn.',
  'Nhắn Threads kèm mã tài khoản, tiền về trong 3 ngày làm việc.',
];
/** Dòng trên mỗi thẻ gói. */
export const PLAN_NO_EXPIRY = 'Không hết hạn';
/** Dòng giải thích lượt dưới hai thẻ gói. */
export const PLAN_UNIT_NOTE = 'Mỗi lượt là một lần nhờ Trợ lý, gửi kèm ảnh tính 2 lượt. Duyệt đề xuất không tốn lượt.';
/** Số lượt trừ cho một lần hỏi có ảnh gửi kèm; khớp IMAGE_TURN_CREDITS ở agent/app/main.py. */
export const IMAGE_TURN_CREDITS = 2;
export const PLAN_FREE_NOTE = 'Duyệt đề xuất không tốn lượt.';
export const SUPPORT_PLEDGE = 'Nhịp do một bạn sinh viên làm. Mình thường trả lời trong 24 giờ.';

/** Giá mỗi lượt, làm tròn đến chục đồng (59000 / 75 -> 790). */
export function perCreditVnd(p: Plan): number {
  return Math.round(p.priceVnd / Math.max(1, p.credits) / 10) * 10;
}

/** Phần trăm tiết kiệm mỗi lượt của gói so với gói đắt nhất mỗi lượt (làm tròn nguyên); 0 nếu không rẻ hơn gói nào. */
export function savingsPct(p: Plan, plans: readonly Plan[] = PLANS): number {
  const unit = (x: Plan) => x.priceVnd / Math.max(1, x.credits);
  const worst = Math.max(...plans.map(unit));
  return worst > 0 ? Math.max(0, Math.round((1 - unit(p) / worst) * 100)) : 0;
}

/** Gói rẻ nhất tính theo mỗi lượt (nhãn "Lợi hơn"); hai gói bằng nhau thì không gói nào được gắn nhãn. */
export function bestValuePlanId(plans: readonly Plan[] = PLANS): Plan['id'] | null {
  const sorted = [...plans].sort((x, y) => x.priceVnd / x.credits - y.priceVnd / y.credits);
  if (sorted.length < 2 || sorted[0]!.priceVnd / sorted[0]!.credits === sorted[1]!.priceVnd / sorted[1]!.credits) return null;
  return sorted[0]!.id;
}

/** 29000 -> "29.000đ" */
export function fmtVnd(n: number): string {
  return `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`;
}

/** "29.000đ · 30 lượt · khoảng 1 lần/ngày" */
export function planLine(p: Plan): string {
  return `${fmtVnd(p.priceVnd)} · ${p.credits} lượt · ${p.note}`;
}

/** "XXXX-XXXX": 8 ký tự đầu của mã người dùng, để người dùng gửi kèm khi liên hệ. */
export function accountCode(userId: string | null | undefined): string {
  const raw = (userId ?? '').replace(/[^0-9a-zA-Z]/g, '').slice(0, 8).toUpperCase();
  return raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}
